import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  BlobReader,
  BlobWriter,
  TextWriter,
  Uint8ArrayWriter,
  ZipReader,
} from '@zip.js/zip.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyze, type AnalysisInput } from '../src/providers/openrouter';
import { FindingSchema, type Finding, type Session } from '../src/core/schema';
import { exportData, report, writeBundle } from '../src/core/export';
import { selectAnalysisContext } from '../src/core/context';
import { mergeFindings, processSession } from '../src/core/pipeline';
import { resolveFrameAssociations } from '../src/core/frame-associations';
import * as store from '../src/core/store';
import { fixtureSession } from './fixtures';
import {
  qualityCorpus,
  finding,
  quote,
  event,
  promptCandidates,
  type QualityCase,
} from './fixtures/quality/corpus';
import { compactHandoff } from './fixtures/quality/compact-handoff';

const key = 'synthetic-evaluation-credential';
const image = new Uint8Array(
  await readFile(new URL('./fixtures/quality/absence.jpg', import.meta.url)),
);
const dataUrl = `data:image/jpeg;base64,${Buffer.from(image).toString('base64')}`;
const RequestSchema = z.object({
  messages: z.array(z.object({ role: z.string(), content: z.unknown() })),
});
const ContextSchema = z.object({
  transcript: z.array(
    z.object({ id: z.string(), start: z.number(), text: z.string() }),
  ),
  ownedQuoteIds: z.array(z.string()).optional(),
  analysisWindow: z
    .object({ start: z.number(), end: z.number(), narrationEnd: z.number() })
    .optional(),
});
function mockReply(response: Finding[]) {
  const requests: z.infer<typeof RequestSchema>[] = [];
  const fetcher = vi.fn(
    async (url: string | URL | Request, init?: RequestInit) => {
      if (
        url !== 'https://openrouter.ai/api/v1/chat/completions' ||
        init?.method !== 'POST'
      )
        throw new Error('Unexpected network access is blocked.');
      requests.push(RequestSchema.parse(JSON.parse(String(init.body))));
      return new Response(
        JSON.stringify({
          choices: [
            { message: { content: JSON.stringify({ findings: response }) } },
          ],
        }),
      );
    },
  );
  vi.stubGlobal('fetch', fetcher);
  return { requests, fetcher };
}
function supplied(input: AnalysisInput): AnalysisInput {
  return {
    ...input,
    frames: input.frames.map((frame) => ({ ...frame, dataUrl })),
  };
}
function caseById(id: string): QualityCase {
  const value = qualityCorpus.find((item) => item.id === id);
  if (!value) throw new Error(`Missing synthetic case: ${id}`);
  return value;
}
function sessionFor(sample: QualityCase, findings: Finding[]): Session {
  const session = fixtureSession();
  session.id = 'quality-session';
  session.recordingPath = `${session.id}/recording.webm`;
  session.url = 'https://example.test/update';
  session.duration = sample.input.duration;
  session.status = 'complete';
  session.audio = [
    {
      id: 'audio-1',
      path: `${session.id}/audio/audio-1.webm`,
      start: 0,
      end: session.duration,
    },
  ];
  session.completedSegments = ['audio-1'];
  session.completedBatches = ['batch-0'];
  session.transcript = sample.input.transcript;
  session.findings = findings;
  session.frames = sample.input.frames.map(({ id, time, path, eventIds }) => ({
    id,
    time,
    path,
    eventIds,
  }));
  // The recorded session can retain a frame that was not supplied to analysis.
  if (!session.frames.length)
    session.frames = [
      {
        id: 'unsupplied-frame',
        time: 9000,
        path: 'screenshots/unsupplied-frame.jpg',
        eventIds: [],
      },
    ];
  return session;
}
function annotationViolations(
  sample: QualityCase,
  response: Finding[],
): string[] {
  const text = JSON.stringify(response).toLowerCase();
  return [
    ...(response.length === sample.annotation.expectedFindingCount
      ? []
      : ['finding count']),
    ...response.flatMap((item) => [
      ...(item.expectedBehavior === sample.annotation.expectedBehavior
        ? []
        : ['unsupported expectation']),
      ...(JSON.stringify(item.reproduction) ===
      JSON.stringify(sample.annotation.reproduction)
        ? []
        : ['unsupported reproduction']),
    ]),
    ...sample.annotation.forbiddenClaims.filter((claim) =>
      text.includes(claim.toLowerCase()),
    ),
    ...sample.annotation.requiredQuoteIds.filter(
      (id) => !response.some((item) => item.quoteIds.includes(id)),
    ),
  ];
}
afterEach(() => vi.unstubAllGlobals());

describe('synthetic output replay (not model interpretation)', () => {
  it.each(qualityCorpus)(
    '$id: preserves authored response contract and annotated references',
    async (sample) => {
      const { fetcher } = mockReply(sample.response);
      const result = await analyze(key, supplied(sample.input));
      expect(result).toEqual(sample.response);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(annotationViolations(sample, result)).toEqual([]);
      expect(sample.annotation.allowedClaims.length).toBeGreaterThan(0);
      expect(sample.annotation.sourceQuoteIds).toEqual(
        sample.input.transcript.map((item) => item.id),
      );
      // Relational export validation uses the same authored findings and sources.
      const data = exportData(
        sessionFor(sample, result),
        sample.input.events,
        key,
      );
      expect(data.session.findings).toEqual(result);
    },
  );
  it('demonstrates a schema/reference-valid invented impact that fixture annotations reject', async () => {
    const sample = caseById('absence');
    const overclaim = finding({
      description: 'The missing button prevents proceeding with the update.',
    });
    mockReply([overclaim]);
    expect(await analyze(key, supplied(sample.input))).toEqual([overclaim]);
    expect(annotationViolations(sample, [overclaim])).toEqual([
      'prevents proceeding',
    ]);
    // This narrow explicit check is a calibrated counterexample, not a general semantic judge.
  });
  it('detects independent negative controls for retracted claims and unsupported expectations or steps', () => {
    for (const id of ['negation', 'correction']) {
      expect(annotationViolations(caseById(id), [finding()])).toContain(
        'finding count',
      );
    }
    expect(
      annotationViolations(caseById('absence'), [
        finding({ expectedBehavior: 'The button should save changes.' }),
      ]),
    ).toContain('unsupported expectation');
    expect(
      annotationViolations(caseById('absence'), [
        finding({ reproduction: ['Click Save.'] }),
      ]),
    ).toContain('unsupported reproduction');
    expect(annotationViolations(caseById('repetition'), [finding()])).toContain(
      'audio-1-quote-2',
    );
  });
  it('records the existing whitespace and paraphrased-repetition limitations without changing production behavior', () => {
    expect(
      FindingSchema.safeParse(finding({ title: ' ', description: '\t' }))
        .success,
    ).toBe(true);
    const first = finding();
    expect(
      mergeFindings([first], [finding({ quoteIds: ['audio-1-quote-2'] })]),
    ).toHaveLength(1);
    expect(
      mergeFindings(
        [first],
        [finding({ description: 'The same blue button is absent.' })],
      ),
    ).toHaveLength(2);
  });
  it.each([
    ['unknown quote', finding({ quoteIds: ['invented'] })],
    ['unknown image', finding({ evidenceIds: ['invented'] })],
    ['unknown page', finding({ page: 'https://invented.test/' })],
    ['late timeline', finding({ end: 10001 })],
    ['reversed timeline', finding({ start: 2000, end: 1000 })],
    ['missing support', finding({ evidenceIds: [], association: 'supported' })],
  ])('rejects replay with %s', async (_name, invalid) => {
    mockReply([invalid]);
    await expect(
      analyze(key, supplied(caseById('absence').input)),
    ).rejects.toThrow('unsupported evidence');
  });
  it('rejects duplicate finding IDs', async () => {
    mockReply([finding(), finding()]);
    await expect(
      analyze(key, supplied(caseById('absence').input)),
    ).rejects.toThrow('duplicate finding IDs');
  });
  it('refuses inferred images across navigation and capture gaps without changing evidence IDs', () => {
    const sample = caseById('delayed-unmarked');
    const item = sample.response[0]!;
    const before = structuredClone(item.evidenceIds);
    const frames = [
      {
        id: 'later-frame',
        time: 2000,
        path: 'screenshots/later-frame.jpg',
        eventIds: [],
      },
    ];
    for (const type of ['navigation', 'gap'] as const) {
      const boundary = event('boundary', 1700, type);
      expect(
        resolveFrameAssociations(item, frames, [
          ...sample.input.events,
          boundary,
        ]),
      ).toEqual([]);
    }
    expect(item.evidenceIds).toEqual(before);
  });
});

it('measures actual pipeline input omission, ownership and distant correction visibility with predetermined empty replies', async () => {
  const session = fixtureSession();
  session.duration = 240000;
  session.audio = [
    {
      id: 'audio-1',
      path: `${session.id}/audio/audio-1.webm`,
      start: 0,
      end: session.duration,
    },
  ];
  session.completedSegments = ['audio-1'];
  session.frames = [
    {
      id: 'frame-1',
      time: 110000,
      path: 'screenshots/frame-1.jpg',
      eventIds: [],
    },
  ];
  session.transcript = [
    quote('1', 'The blue button is missing.', 110000),
    quote('2', 'Correction: it exists; I overlooked it.', 151000),
  ];
  await store.saveSession(session);
  vi.spyOn(store, 'getMedia').mockResolvedValue(
    new File(['synthetic placeholder'], 'media.webm'),
  );
  vi.stubGlobal(
    'FileReader',
    class {
      result = dataUrl;
      onload?: () => void;
      readAsDataURL() {
        this.onload?.();
      }
    },
  );
  const { requests, fetcher } = mockReply([]);
  const processed = await processSession(
    session.id,
    key,
    new AbortController().signal,
    () => undefined,
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
  const contexts = requests.map((request) => {
    const user = request.messages.find((message) => message.role === 'user');
    const blocks = z
      .array(z.object({ type: z.string(), text: z.string().optional() }))
      .parse(user?.content);
    return ContextSchema.parse(
      JSON.parse(blocks.find((block) => block.type === 'text')?.text ?? 'null'),
    );
  });
  expect(contexts[0]?.analysisWindow?.narrationEnd).toBe(150000);
  expect(contexts[0]?.transcript.map((item) => item.id)).toEqual([
    'audio-1-quote-1',
  ]);
  expect(contexts[1]?.transcript.map((item) => item.id)).toEqual([
    'audio-1-quote-1',
    'audio-1-quote-2',
  ]);
  expect(contexts[0]?.ownedQuoteIds).toEqual(['audio-1-quote-1']);
  expect(contexts[1]?.ownedQuoteIds).toEqual(['audio-1-quote-2']);
  expect(processed.transcript).toEqual(session.transcript);
  // No model interpretation is asserted: both mocked replies were empty.
});

it('supplies truthful truncation metadata when a complete later correction is omitted', async () => {
  const sample = caseById('context-truncation');
  const statements = [quote('1', 'The blue button is missing.')];
  for (let index = 2; index <= 256; index++)
    statements.push(quote(String(index), 'Neutral observation.', 1000 + index));
  statements.push(quote('correction', 'Correction: the button exists.', 7000));
  const selected = selectAnalysisContext(sample.input.events, statements, key);
  expect(selected.limits.omittedStatements).toBe(1);
  expect(
    selected.transcript.some((item) => item.id === 'audio-1-quote-correction'),
  ).toBe(false);
  mockReply(sample.response);
  const result = await analyze(key, {
    ...supplied(sample.input),
    transcript: selected.transcript,
    contextLimits: selected.limits,
  });
  expect(result[0]?.association).toBe('uncertain');
  expect(statements.at(-1)?.text).toContain('Correction:');
});

it('compares identical findings in illustrated and compact outputs and verifies ZIP bytes, CRCs and relative images', async () => {
  const summaries: string[] = [];
  let baseline = '';
  const root = resolve('.local/quality-evaluation');
  const emit = process.env.QUALITY_ARTIFACTS === '1';
  for (const id of [
    'absence',
    'delayed-unmarked',
    'missing-image',
    'unsupported-cause',
  ]) {
    const sample = caseById(id);
    const { requests } = mockReply(sample.response);
    const results = await analyze(key, supplied(sample.input));
    baseline = z
      .string()
      .parse(
        requests[0]?.messages.find((message) => message.role === 'system')
          ?.content,
      );
    const data = exportData(
      sessionFor(sample, results),
      sample.input.events,
      key,
    );
    const illustrated = report(data.session, data.events);
    const compact = compactHandoff(data.session, data.events);
    const citationsBefore = structuredClone(
      results.map((item) => item.evidenceIds),
    );
    for (const item of results) {
      for (const quoteId of item.quoteIds) {
        const source = sample.input.transcript.find(
          (value) => value.id === quoteId,
        )!;
        expect(illustrated).toContain(source.text);
        expect(compact).toContain(source.text);
        expect(compact).toContain(`${source.start}–${source.end} ms`);
      }
      for (const hypothesis of item.hypotheses) {
        expect(illustrated).toContain(hypothesis);
        expect(compact).toContain(hypothesis);
        expect(compact).toContain('Hypotheses (unverified)');
      }
      const images = resolveFrameAssociations(
        item,
        data.session.frames,
        data.events,
      );
      if (id === 'absence') expect(images[0]?.provenance).toBe('model-cited');
      if (id === 'delayed-unmarked') {
        expect(images[0]?.provenance).toBe('finding-context');
        expect(compact).toContain(
          'Temporal candidate; not confirmed visual support.',
        );
      }
      if (id === 'missing-image') expect(images).toEqual([]);
      expect(compact).toContain(`Association: ${item.association}`);
      for (const { frame, provenance } of images) {
        expect(compact).toContain(frame.path);
        expect(compact).toContain(provenance);
      }
    }
    const video = new Blob(['SYNTHETIC NON-PLAYABLE VIDEO PLACEHOLDER']);
    const output = new BlobWriter('application/zip');
    await writeBundle(
      data,
      output.writable,
      async () => new Blob([image], { type: 'image/jpeg' }),
      video,
      () => undefined,
    );
    const archive = await output.getData();
    const reader = new ZipReader(new BlobReader(archive), {
      useWebWorkers: false,
      checkSignature: true,
    });
    const entries = await reader.getEntries();
    const names = entries.map((entry) => entry.filename);
    expect(names).toEqual([
      'README.md',
      'recording.webm',
      'report.md',
      'issues.json',
      'transcript.json',
      'events.json',
      'session.json',
      ...data.session.frames.map((frame) => frame.path),
    ]);
    for (const entry of entries) {
      expect(entry.filename).not.toContain('..');
      if (!('getData' in entry) || !entry.getData)
        throw new Error('Unexpected directory entry.');
      const bytes = await entry.getData(new Uint8ArrayWriter());
      const hash = (value: Uint8Array) =>
        createHash('sha256').update(value).digest('hex');
      if (entry.filename === 'recording.webm')
        expect(hash(bytes)).toBe(
          hash(new Uint8Array(await video.arrayBuffer())),
        );
      if (entry.filename.startsWith('screenshots/'))
        expect(hash(bytes)).toBe(hash(image));
      if (entry.filename === 'report.md')
        expect(new TextDecoder().decode(bytes)).toBe(illustrated);
      if (entry.filename === 'issues.json') {
        const json = JSON.parse(await entry.getData(new TextWriter()));
        expect(json.issues).toEqual(results);
        if (id === 'delayed-unmarked')
          expect(json.frameAssociations[0].frames[0].provenance).toBe(
            'finding-context',
          );
      }
      if (emit) {
        const path = resolve(root, id, entry.filename);
        await mkdir(resolve(path, '..'), { recursive: true });
        await writeFile(path, bytes);
      }
    }
    await reader.close();
    for (const markdown of [illustrated, compact]) {
      for (const match of markdown.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g))
        expect(names).toContain(match[1]);
    }
    expect(results.map((item) => item.evidenceIds)).toEqual(citationsBefore);
    summaries.push(
      `| ${id} | ${illustrated.split(/\s+/).length} | ${Buffer.byteLength(illustrated)} | ${compact.split(/\s+/).length} | ${Buffer.byteLength(compact)} |`,
    );
    if (emit) {
      await writeFile(resolve(root, id, 'compact-handoff.md'), compact);
      await writeFile(
        resolve(root, id, 'findings.json'),
        JSON.stringify(results, null, 2),
      );
      await writeFile(
        resolve(root, id, 'evidence.zip'),
        new Uint8Array(await archive.arrayBuffer()),
      );
    }
  }
  if (emit) {
    await writeFile(resolve(root, 'baseline-system-prompt.txt'), baseline);
    await writeFile(
      resolve(root, 'prompt-candidates.json'),
      JSON.stringify(
        promptCandidates.map((candidate) => ({
          ...candidate,
          systemPrompt: `${baseline}\n\n${candidate.instruction}`,
        })),
        null,
        2,
      ),
    );
    await writeFile(
      resolve(root, 'corpus.json'),
      JSON.stringify(
        qualityCorpus.map(({ input, ...sample }) => ({
          ...sample,
          input: {
            ...input,
            frames: input.frames.map(({ id, time, path, eventIds }) => ({
              id,
              time,
              path,
              eventIds,
            })),
          },
        })),
        null,
        2,
      ),
    );
    await writeFile(
      resolve(root, 'comparison.md'),
      `# Synthetic output comparison\n\nPredetermined replies, not model measurements. Both renderings consume identical findings. Candidate prompts have not been evaluated. JPEGs are synthetic placeholders, not evidence of model visual accuracy; the absence fixture includes an answer cue. recording.webm is a non-playable placeholder. ZIP checks establish bytes/references/CRC, not media playability.\n\n| Case | Report words | Report bytes | Compact words | Compact bytes |\n| --- | ---: | ---: | ---: | ---: |\n${summaries.join('\n')}\n\nThe illustrated report keeps the full transcript, marker JSON and gaps inline; the compact handoff links those sources and puts observation, uncertainty, quotes and provenance first. Its shorter length does not establish better task performance. Delayed narration retains its 7000 ms source and 1000 ms finding time; temporal candidates remain separate from original evidence IDs. The missing-image example remains incomplete. The cause example retains an explicitly unverified hypothesis. No production format recommendation follows from these fixtures.\n`,
    );
  }
});
