import { describe, expect, test } from 'vitest';
import type { Frame, SessionEvent } from '../src/core/schema';
import {
  makeReviewModel,
  missingTranscriptNote,
  videoSeekTarget,
} from '../src/review/model';
import { fixtureSession } from './fixtures';

const page = 'https://example.test/playback?view=left';
const sessionId = '00000000-0000-4000-8000-000000000010';
const pageGap =
  'Page context is unavailable. An origin change may require renewed site permission; video and microphone capture continue.';

function event(
  id: string,
  time: number,
  type: SessionEvent['type'],
  data: SessionEvent['data'] = {},
  url = page,
): SessionEvent {
  return { sessionId, id, time, type, data, url };
}

function frame(id: string, time: number, eventIds: string[] = []): Frame {
  return { id, time, path: `screenshots/${id}.jpg`, eventIds };
}

function ranges(...values: [start: number, end: number][]): TimeRanges {
  return {
    length: values.length,
    start: (index) => values[index]?.[0] ?? NaN,
    end: (index) => values[index]?.[1] ?? NaN,
  };
}

describe('recording review sources', () => {
  test('honors overlapping speech, stored mark instants and distinct page gaps', () => {
    const session = fixtureSession(sessionId);
    session.transcript = [
      {
        id: 'audio-1-quote-1',
        start: 500,
        end: 3000,
        text: 'Earlier statement',
      },
      {
        id: 'audio-1-quote-2',
        start: 1200,
        end: 2400,
        text: 'Later overlapping statement',
      },
    ];
    const model = makeReviewModel(session, [
      event('context', 100, 'context', { reason: 'page context initialized' }),
      event('point', 1500, 'point', { x: 10, y: 10 }),
      event('area', 1500, 'rectangle', { x: 1, y: 2, width: 20, height: 20 }),
      event(
        'diagnostics',
        1600,
        'gap',
        { reason: 'Optional diagnostics detached.' },
        '',
      ),
      event('navigation', 2200, 'navigation'),
      event('page-missing', 2500, 'gap', { reason: pageGap }, ''),
      event('restored', 3700, 'context', {
        reason: 'page context initialized',
      }),
    ]);

    expect(model.pageAt(0).kind).toBe('unknown');
    expect(model.statementAt(499)).toBeUndefined();
    expect(model.statementAt(1200)?.id).toBe('audio-1-quote-2');
    expect(model.sourceAt(1500)?.kind).toBe('marker');
    expect(
      model.sources
        .filter((source) => source.time === 1500)
        .map((source) => source.id),
    ).toEqual(['area', 'point']);
    expect(model.statementAt(1501)?.id).toBe('audio-1-quote-2');
    expect(model.pageAt(1700).kind).toBe('known');
    expect(model.pageAt(2400).kind).toBe('unknown');
    expect(model.statementAt(2400)?.id).toBe('audio-1-quote-1');
    expect(model.pageAt(2500).kind).toBe('gap');
    expect(model.statementAt(3000)).toBeUndefined();
    expect(model.sourceAt(3000)?.kind).toBe('marker');
    expect(model.sourceAt(3500)?.key).toBe('gap:page-missing');
    expect(model.pageAt(3700)).toEqual({
      kind: 'known',
      url: 'https://example.test/playback?view=%5BREDACTED%5D',
    });
  });

  test('follows each stored mark instant for a fixed two-second display window', () => {
    const session = fixtureSession(sessionId);
    session.transcript = [
      { id: 'audio-1-quote-1', start: 0, end: 5000, text: 'Long statement' },
      {
        id: 'audio-1-quote-2',
        start: 2500,
        end: 2800,
        text: 'Short statement inside a mark window',
      },
    ];
    const model = makeReviewModel(session, [
      event('context', 0, 'context', { reason: 'page context initialized' }),
      event('first-mark', 1000, 'point'),
      event('second-mark', 2200, 'rectangle'),
      event('page-missing', 5500, 'gap', { reason: pageGap }, ''),
      // A mark without page evidence keeps the page gap open.
      event('late-mark', 6000, 'point', {}, ''),
    ]);
    const followed = (time: number) => model.sourceAt(time)?.id;

    expect(followed(999)).toBe('audio-1-quote-1');
    // A mark inside a running statement starts later and takes over.
    expect(followed(1000)).toBe('first-mark');
    expect(followed(2199)).toBe('first-mark');
    // The latest-starting mark wins over an earlier overlapping mark.
    expect(followed(2200)).toBe('second-mark');
    expect(followed(2499.9)).toBe('second-mark');
    // A statement starting inside a mark window takes over and ends its display.
    expect(followed(2500)).toBe('audio-1-quote-2');
    expect(model.markAt(2600)?.id).toBe('second-mark');
    expect(model.currentAt(2600)?.id).toBe('audio-1-quote-2');
    expect(followed(3000)).toBe('audio-1-quote-1');
    expect(model.markAt(4200)).toBeUndefined();
    // A mark also takes precedence over a page gap, which resumes afterwards.
    expect(followed(5800)).toBe('page-missing');
    expect(followed(7999.9)).toBe('late-mark');
    expect(followed(8000)).toBe('page-missing');
    // Marks stay stored instants; the display window is not a source range.
    const mark = model.sources.find((source) => source.id === 'second-mark');
    expect(mark).toMatchObject({ kind: 'marker', time: 2200 });
    expect(mark && 'end' in mark).toBe(false);
  });

  test('falls back to the still-active statement when a mark window ends', () => {
    const session = fixtureSession(sessionId);
    session.transcript = [
      { id: 'audio-1-quote-1', start: 0, end: 5000, text: 'Running statement' },
    ];
    const model = makeReviewModel(session, [
      event('context', 0, 'context', { reason: 'page context initialized' }),
      event('mark', 1000, 'point'),
      event('marked-in-sync', 3500, 'rectangle'),
    ]);

    expect(model.sourceAt(2999.9)?.id).toBe('mark');
    // The window is half-open: it ends exactly two seconds after the instant.
    expect(model.sourceAt(3000)?.id).toBe('audio-1-quote-1');
    expect(model.currentAt(3000)?.id).toBe('audio-1-quote-1');
    expect(model.sourceAt(3500)?.id).toBe('marked-in-sync');
  });

  test('keeps saved frames, stored references, model citations and candidates tied to their own sources', () => {
    const session = fixtureSession(sessionId);
    session.transcript = [
      { id: 'audio-1-quote-1', start: 2000, end: 3500, text: 'An observation' },
      { id: 'audio-1-quote-2', start: 2300, end: 2800, text: 'An observation' },
    ];
    session.frames = [
      frame('cited', 1200),
      frame('before', 2400),
      frame('after', 2700),
      frame('stored-reference', 3900, ['other-mark']),
    ];
    session.findings = [
      {
        id: 'issue-1',
        title: 'Observation',
        description: 'Synthetic finding',
        start: 2000,
        end: 3500,
        page,
        evidenceIds: ['mark', 'cited'],
        quoteIds: ['audio-1-quote-1'],
        hypotheses: [],
        expectedBehavior: null,
        reproduction: [],
        association: 'uncertain',
      },
    ];
    const model = makeReviewModel(session, [
      event('context', 100, 'context', { reason: 'page context initialized' }),
      event('mark', 2600, 'point'),
      event('other-mark', 3700, 'rectangle'),
    ]);
    const images = (key: string) => {
      const source = model.sources.find((item) => item.key === key);
      if (!source) throw new Error(`Fixture source ${key} is missing.`);
      return model
        .imagesFor(source)
        .map((image) => [image.frame.id, image.provenance, image.findingId]);
    };

    expect(images('transcript:audio-1-quote-1')).toEqual([
      ['cited', 'model-cited', 'issue-1'],
      ['after', 'temporal-candidate', 'issue-1'],
      ['before', 'temporal-candidate', 'issue-1'],
    ]);
    expect(images('transcript:audio-1-quote-2')).toEqual([]);
    expect(images('marker:mark')).toEqual([
      ['after', 'temporal-candidate', 'issue-1'],
      ['before', 'temporal-candidate', 'issue-1'],
    ]);
    expect(images('marker:other-mark')).toEqual([
      ['stored-reference', 'event-reference', undefined],
    ]);
    expect(images('frame:cited')).toEqual([['cited', 'saved', undefined]]);
  });

  test('keeps a running statement ahead of a page gap outside mark windows', () => {
    const session = fixtureSession(sessionId);
    session.transcript = [
      { id: 'audio-1-quote-1', start: 1000, end: 3000, text: 'Spoken text' },
    ];
    const model = makeReviewModel(session, [
      event('context', 0, 'context', { reason: 'page context initialized' }),
      event('page-missing', 1500, 'gap', { reason: pageGap }, ''),
    ]);

    expect(model.pageAt(2000).kind).toBe('gap');
    expect(model.sourceAt(2000)?.id).toBe('audio-1-quote-1');
    expect(model.sourceAt(3000)?.id).toBe('page-missing');
  });

  test('resolves simultaneous browser and content navigation by source evidence', () => {
    const session = fixtureSession(sessionId);
    const target = 'https://example.test/next';
    const model = makeReviewModel(session, [
      event(
        'a-content',
        1000,
        'navigation',
        { navigation: 'history traversal' },
        target,
      ),
      event('z-browser', 1000, 'navigation', { title: 'Next page' }, target),
      event('a-gap', 2000, 'gap', { reason: pageGap }, ''),
      event('z-pointer', 2000, 'pointer', { x: 10, y: 20 }, target),
      event(
        'restore',
        2100,
        'context',
        { reason: 'page context initialized' },
        target,
      ),
    ]);

    expect(model.pageAt(1000)).toEqual({ kind: 'known', url: target });
    expect(model.pageAt(2000).kind).toBe('gap');
    expect(model.pageAt(2100)).toEqual({ kind: 'known', url: target });
  });
});

describe('missing transcript wording', () => {
  function withAudio(
    status: 'processing' | 'failed' | 'complete' | 'interrupted',
    completed: boolean,
  ) {
    const session = fixtureSession(sessionId);
    session.status = status;
    session.audio = [
      {
        id: 'audio-1',
        path: `${sessionId}/audio/audio-1.webm`,
        start: 0,
        end: 5000,
      },
    ];
    session.completedSegments = completed ? ['audio-1'] : [];
    return session;
  }

  test('does not present pending transcription as final', () => {
    expect(missingTranscriptNote(withAudio('processing', false))).toMatch(
      /^Transcription is not complete yet/,
    );
    expect(missingTranscriptNote(withAudio('failed', false))).toMatch(
      /^Transcription did not complete/,
    );
  });

  test('reports a completed transcription without usable speech as final', () => {
    // Analysis can still be processing after every audio segment is transcribed.
    for (const status of ['processing', 'failed', 'complete'] as const)
      expect(missingTranscriptNote(withAudio(status, true))).toBe(
        'No transcript is available for this session.',
      );
    expect(missingTranscriptNote(fixtureSession(sessionId))).toBe(
      'No audio was saved for transcription in this session.',
    );
  });
});

describe('explicit jumps to saved sources', () => {
  test('uses native ranges without scaling or crossing a hole', () => {
    const playable = ranges([0, 3.4], [4.2, 6.3]);
    expect(videoSeekTarget(2580, 6.3, playable, 20_000)).toBe(2.58);
    expect(videoSeekTarget(3400, 6.3, playable, 20_000)).toBeUndefined();
    expect(videoSeekTarget(4000, 6.3, playable, 20_000)).toBeUndefined();
    expect(videoSeekTarget(6300, 6.3, playable, 20_000)).toBeUndefined();
    expect(videoSeekTarget(5400, 6.3, playable, 4000)).toBe(5.4);
  });

  test('bounds an open-ended native range and rejects missing or invalid metadata', () => {
    expect(videoSeekTarget(500, Infinity, ranges([0, Infinity]), 2500)).toBe(
      0.5,
    );
    expect(videoSeekTarget(500, Infinity, ranges(), 2500)).toBeUndefined();
    expect(
      videoSeekTarget(3500, Infinity, ranges([0, Infinity]), 2500),
    ).toBeUndefined();
    expect(
      videoSeekTarget(500, NaN, ranges([0, Infinity]), 2500),
    ).toBeUndefined();
    expect(videoSeekTarget(-1, 2, ranges([0, 2]), 2500)).toBeUndefined();
  });
});
