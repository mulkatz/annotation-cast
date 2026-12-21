import { describe, expect, it } from 'vitest';
import { buildReportModel } from '../src/core/report-model';
import type { ExportAnnotation } from '../src/core/export';
import type { Session, SessionEvent } from '../src/core/schema';
import { fixtureSession } from './fixtures';

const page = 'https://example.test/checkout';
function event(
  id: string,
  type: SessionEvent['type'],
  time: number,
  data: SessionEvent['data'],
  url = page,
): SessionEvent {
  return { id, type, time, url, data, sessionId: 's' };
}
const viewport = {
  width: 1280,
  height: 720,
  scrollX: 0,
  scrollY: 0,
  scale: 1,
  devicePixelRatio: 2,
};
const rectangle = event('rect-1', 'rectangle', 12_000, {
  x: 100,
  y: 200,
  width: 300,
  height: 40,
  viewport,
  selection: 'Total: 12,00 €',
  selectionTruncated: false,
  selectionOmittedHiddenContent: true,
  pageTheme: { colorScheme: 'dark', dataTheme: 'night' },
  systemColorPreference: 'dark',
  candidates: [
    {
      tag: 'button',
      selector: 'button#pay',
      role: '',
      label: 'Pay now',
      box: { x: 110, y: 205, width: 120, height: 30 },
      styles: { fontSize: '14px', color: 'rgb(0, 0, 0)' },
      attributes: { id: 'pay', type: 'submit', onclick: 'ignored' },
      hasLabel: false,
      parentBox: { x: 0, y: 200, width: 200, height: 40 },
      scroll: { width: 150, height: 30, clientWidth: 120, clientHeight: 30 },
    },
  ],
  limitations: [],
});
const events: SessionEvent[] = [
  rectangle,
  event('point-2', 'point', 40_000, { x: 5, y: 5, viewport }),
  event('pointer-1', 'pointer', 12_100, { x: 1, y: 1 }),
  event(
    'err-1',
    'console',
    13_000,
    { level: 'error', text: 'TypeError: x is undefined', stack: [] },
    '',
  ),
  event('log-1', 'console', 13_100, { level: 'log', text: 'debug noise' }, ''),
  event(
    'net-1',
    'network',
    11_500,
    { method: 'POST', status: 500, duration: 80, error: '' },
    'https://api.example.test/pay',
  ),
  event(
    'net-ok',
    'network',
    11_600,
    { method: 'GET', status: 200, duration: 10, error: '' },
    'https://api.example.test/ok',
  ),
  event(
    'err-far',
    'console',
    90_000,
    { level: 'error', text: 'unrelated' },
    '',
  ),
  event('gap-1', 'gap', 50_000, { reason: 'Synthetic gap' }, ''),
];
function session(): Session {
  const value = fixtureSession();
  value.status = 'complete';
  value.duration = 95_000;
  value.url = page;
  value.notes.objective = 'Pay for an order';
  value.transcript = [
    {
      id: 'q-1',
      start: 11_000,
      end: 14_500,
      text: 'The pay button is cut off.',
    },
    { id: 'q-2', start: 60_000, end: 61_000, text: 'Unrelated remark.' },
  ];
  value.frames = [
    {
      id: 'frame-12040-m1',
      time: 12_040,
      path: 'screenshots/frame-12040-m1.jpg',
      eventIds: ['rect-1'],
      trigger: 'marker',
    },
    {
      id: 'frame-10000',
      time: 10_000,
      path: 'screenshots/frame-10000.jpg',
      eventIds: [],
    },
  ];
  value.findings = [
    {
      id: 'issue-1',
      title: 'Pay button is clipped',
      description: 'The narrator says the pay button is cut off.',
      start: 11_000,
      end: 14_500,
      page,
      evidenceIds: ['rect-1'],
      quoteIds: ['q-1'],
      hypotheses: ['Container may have a fixed height.'],
      expectedBehavior: null,
      reproduction: [],
      association: 'supported',
    },
  ];
  return value;
}
const annotations = new Map<string, ExportAnnotation[]>([
  [
    'issue-1',
    [
      {
        frameId: 'frame-12040-m1',
        markerId: 'rect-1',
        status: 'drawn',
        path: 'screenshots/annotated/frame-12040-m1-a1.jpg',
        detailPath: 'screenshots/annotated/frame-12040-m1-a1-detail.jpg',
      },
      {
        frameId: 'frame-10000',
        markerId: 'rect-1',
        status: 'skipped',
        reason: 'The page scrolled between the marker and this image.',
      },
    ],
  ],
]);

describe('report model', () => {
  const model = buildReportModel(session(), events, annotations);
  const finding = model.findings[0]!;
  it('is versioned and labeled as unreviewed output', () => {
    expect(model).toMatchObject({
      schemaVersion: 2,
      generated: true,
      reviewed: false,
    });
    expect(model.session).toMatchObject({
      url: page,
      durationMs: 95_000,
      findingCount: 1,
      notes: { objective: 'Pay for an order' },
    });
  });
  it('inlines the verbatim source statements of each finding', () => {
    expect(finding.statements).toEqual([
      {
        id: 'q-1',
        startMs: 11_000,
        endMs: 14_500,
        text: 'The pay button is cut off.',
      },
    ]);
    expect(finding.recording).toEqual({
      path: 'recording.webm',
      startSeconds: 11,
      endSeconds: 14.5,
      link: 'recording.webm#t=11,14.5',
    });
  });
  it('inlines cited markers with region, selection and DOM candidates', () => {
    expect(finding.markers).toEqual([
      expect.objectContaining({
        id: 'rect-1',
        type: 'rectangle',
        timeMs: 12_000,
        url: page,
        region: { x: 100, y: 200, width: 300, height: 40 },
        viewport: {
          width: 1280,
          height: 720,
          scrollX: 0,
          scrollY: 0,
          devicePixelRatio: 2,
          scale: 1,
        },
        selectedText: 'Total: 12,00 €',
        selectedTextOmitted: { formContent: false, hiddenContent: true },
        theme: {
          colorScheme: 'dark',
          dataTheme: 'night',
          systemPreference: 'dark',
        },
        frameIds: ['frame-12040-m1'],
        elements: [
          expect.objectContaining({
            selector: 'button#pay',
            tag: 'button',
            label: 'Pay now',
            box: { x: 110, y: 205, width: 120, height: 30 },
            attributes: { id: 'pay', type: 'submit' },
            hasLabel: false,
            facts: [
              'extends 30 px beyond its parent box on the right',
              'content is wider than its box (scrollWidth 150 exceeds clientWidth 120)',
            ],
          }),
        ],
      }),
    ]);
  });
  it('lists images with provenance and annotated, detail and original paths', () => {
    expect(finding.images[0]).toMatchObject({
      frameId: 'frame-12040-m1',
      provenance: 'marker-frame',
      capture: 'marker',
      original: 'screenshots/frame-12040-m1.jpg',
      capturedForMarkers: ['rect-1'],
      markings: [
        {
          markerId: 'rect-1',
          annotated: 'screenshots/annotated/frame-12040-m1-a1.jpg',
          detail: 'screenshots/annotated/frame-12040-m1-a1-detail.jpg',
        },
      ],
    });
    const other = finding.images.find(
      (image) => image.frameId === 'frame-10000',
    );
    expect(other?.notDrawn).toEqual([
      {
        markerId: 'rect-1',
        reason: 'The page scrolled between the marker and this image.',
      },
    ]);
    expect(other?.markings).toEqual([]);
  });
  it('lists nearby errors and failed requests as uncited context with offsets', () => {
    expect(
      finding.nearbyDiagnostics.map((item) => [item.id, item.offsetMs]),
    ).toEqual([
      ['net-1', 500],
      ['err-1', 2_000],
    ]);
    expect(finding.nearbyDiagnostics[0]).toMatchObject({
      kind: 'network',
      method: 'POST',
      status: 500,
      url: 'https://api.example.test/pay',
    });
    expect(finding.nearbyDiagnostics[1]).toMatchObject({
      kind: 'console',
      level: 'error',
      text: 'TypeError: x is undefined',
    });
  });
  it('keeps uncited markers, gaps and the full transcript separately', () => {
    expect(model.otherMarkers.map((marker) => marker.id)).toEqual(['point-2']);
    expect(model.gaps).toEqual([
      { id: 'gap-1', timeMs: 50_000, reason: 'Synthetic gap', url: '' },
    ]);
    expect(model.transcript).toHaveLength(2);
  });
  it('keeps model output fields without inventing absent ones', () => {
    expect(finding).toMatchObject({
      expectedBehavior: null,
      reproduction: [],
      hypotheses: ['Container may have a fixed height.'],
      association: 'supported',
      citedEvents: [],
      aiSummary: 'The narrator says the pay button is cut off.',
    });
  });
  it('reports no geometry against a parent without a box or for subpixel differences', () => {
    const contents = event('rect-2', 'rectangle', 12_000, {
      x: 1,
      y: 1,
      width: 10,
      height: 10,
      viewport,
      candidates: [
        {
          tag: 'span',
          selector: 'span',
          role: '',
          label: '',
          box: { x: 100, y: 100, width: 300, height: 40 },
          styles: {},
          parentBox: { x: 0, y: 0, width: 0, height: 0 },
          scroll: {
            width: 300.6,
            height: 40,
            clientWidth: 300,
            clientHeight: 40,
          },
        },
      ],
    });
    const value = session();
    value.findings[0]!.evidenceIds = ['rect-2'];
    const element = buildReportModel(value, [contents], new Map()).findings[0]!
      .markers[0]!.elements[0]!;
    expect(element.facts).toEqual([]);
  });
  it('rounds measured coordinates and trims edge whitespace of captured text', () => {
    const noisy = event('point-n', 'point', 12_000, {
      x: 310.33001708984375,
      y: 389.7000427246094,
      viewport: { ...viewport, devicePixelRatio: 1.0000000298023224 },
      selection: '\n          The blue button is missing.\n        ',
      candidates: [
        {
          tag: 'button',
          selector: 'button',
          role: '',
          label: '',
          box: { x: 259.0999, y: 365.123456, width: 103.5, height: 51 },
          styles: {},
        },
      ],
    });
    const value = session();
    value.findings[0]!.evidenceIds = ['point-n'];
    value.transcript[0]!.text = ' The pay button is cut off. ';
    const result = buildReportModel(value, [noisy], new Map()).findings[0]!;
    const point = result.markers[0]!;
    expect(point.region).toEqual({ x: 310.3, y: 389.7, width: 0, height: 0 });
    expect(point.viewport?.devicePixelRatio).toBe(1);
    expect(point.selectedText).toBe('The blue button is missing.');
    expect(point.elements[0]!.box).toEqual({
      x: 259.1,
      y: 365.1,
      width: 103.5,
      height: 51,
    });
    expect(result.statements[0]!.text).toBe('The pay button is cut off.');
  });
  it('keeps every drawn marking of a frame', () => {
    const many = new Map(annotations);
    many.set('issue-1', [
      ...annotations.get('issue-1')!,
      {
        frameId: 'frame-12040-m1',
        markerId: 'point-9',
        status: 'drawn',
        path: 'screenshots/annotated/frame-12040-m1-a2.jpg',
      },
    ]);
    const image = buildReportModel(session(), events, many).findings[0]!
      .images[0]!;
    expect(image.markings.map((item) => item.markerId)).toEqual([
      'rect-1',
      'point-9',
    ]);
  });
  it('lists all problem diagnostics once at session level', () => {
    expect(model.diagnostics.items.map((item) => item.id)).toEqual([
      'net-1',
      'err-1',
      'err-far',
    ]);
    expect(model.diagnostics.omitted).toBe(0);
  });
  it('keeps diagnostics inside the finding first when capping and reports omissions', () => {
    const noisy = [
      ...events,
      ...Array.from({ length: 30 }, (_, index) =>
        event(`warn-${index}`, 'console', 6_500 + index, {
          level: 'warning',
          text: 'early warning',
        }),
      ),
    ];
    const capped = buildReportModel(session(), noisy, annotations).findings[0]!;
    expect(capped.nearbyDiagnostics).toHaveLength(20);
    expect(capped.nearbyDiagnosticsOmitted).toBe(12);
    expect(capped.nearbyDiagnostics.map((item) => item.id)).toEqual(
      expect.arrayContaining(['net-1', 'err-1']),
    );
    const times = capped.nearbyDiagnostics.map((item) => item.timeMs);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });
});
