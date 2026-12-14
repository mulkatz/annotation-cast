import { describe, expect, it } from 'vitest';
import { planAnnotation } from '../src/core/annotation';
import { annotationPairs } from '../src/core/annotated-evidence';
import type { Frame, SessionEvent } from '../src/core/schema';

const page = 'https://example.test/app';
const viewport = {
  width: 1280,
  height: 720,
  scrollX: 0,
  scrollY: 300,
  devicePixelRatio: 2,
  scale: 1,
};
function event(
  id: string,
  type: SessionEvent['type'],
  time: number,
  data: SessionEvent['data'],
  url = page,
): SessionEvent {
  return { id, type, time, url, data, sessionId: 'session-1' };
}
const rectangle = event('rect-1', 'rectangle', 5000, {
  x: 320,
  y: 180,
  width: 160,
  height: 90,
  viewport,
});
const point = event('point-1', 'point', 5000, { x: 640, y: 360, viewport });
const linked: Frame = {
  id: 'frame-5040-m1',
  time: 5040,
  path: 'screenshots/frame-5040-m1.jpg',
  eventIds: ['rect-1'],
  trigger: 'marker',
};
const sampled: Frame = {
  id: 'frame-6000',
  time: 6000,
  path: 'screenshots/frame-6000.jpg',
  eventIds: [],
};

describe('marker annotation planning', () => {
  it('maps a rectangle from CSS viewport pixels to image pixels', () => {
    const plan = planAnnotation(rectangle, linked, [rectangle], {
      width: 1920,
      height: 1080,
    });
    expect(plan).toMatchObject({
      status: 'drawn',
      kind: 'rectangle',
      shape: { x: 480, y: 270, width: 240, height: 135 },
    });
    if (plan.status !== 'drawn' || !plan.crop) throw new Error('crop missing');
    const { crop, shape } = plan;
    expect(crop.x).toBeLessThanOrEqual(shape.x);
    expect(crop.y).toBeLessThanOrEqual(shape.y);
    expect(crop.x + crop.width).toBeGreaterThanOrEqual(shape.x + shape.width);
    expect(crop.y + crop.height).toBeGreaterThanOrEqual(shape.y + shape.height);
    expect(crop.x + crop.width).toBeLessThanOrEqual(1920);
  });
  it('accounts for letterboxing with a contain fit', () => {
    const plan = planAnnotation(point, linked, [point], {
      width: 1920,
      height: 1200,
    });
    // 1280x720 fits 1920 wide at scale 1.5; height 1080 is centered in 1200.
    expect(plan).toMatchObject({
      status: 'drawn',
      kind: 'point',
      shape: { x: 960, y: 600 },
    });
  });
  it('keeps the crop inside the image near its edges', () => {
    const corner = event('point-2', 'point', 5000, { x: 2, y: 2, viewport });
    const plan = planAnnotation(corner, sampled, [corner], {
      width: 960,
      height: 540,
    });
    if (plan.status !== 'drawn' || !plan.crop) throw new Error('not drawn');
    expect(plan.crop.x).toBe(0);
    expect(plan.crop.y).toBe(0);
  });
  it('omits the crop when the rectangle covers most of the image', () => {
    const large = event('rect-2', 'rectangle', 5000, {
      x: 10,
      y: 10,
      width: 1260,
      height: 700,
      viewport,
    });
    const plan = planAnnotation(large, sampled, [large], {
      width: 1280,
      height: 720,
    });
    expect(plan).toMatchObject({ status: 'drawn', crop: null });
  });
  it.each([
    ['scroll', event('s', 'scroll', 5500, { ...viewport, scrollY: 900 })],
    ['navigation', event('n', 'navigation', 5500, {})],
    [
      'viewport change',
      event('c', 'context', 5500, { reason: 'viewport changed', viewport }),
    ],
    ['gap', event('g', 'gap', 5500, { reason: 'synthetic gap' })],
    ['other page', event('p', 'pointer', 5500, { x: 1, y: 1 }, `${page}/b`)],
  ])(
    'skips annotation when a %s occurs between marker and image',
    (_, between) => {
      const plan = planAnnotation(rectangle, sampled, [rectangle, between], {
        width: 1280,
        height: 720,
      });
      expect(plan.status).toBe('skipped');
    },
  );
  it('ignores request and console URLs, which do not describe the shown page', () => {
    const request = event(
      'n1',
      'network',
      5500,
      { method: 'POST', status: 500 },
      'https://api.example.test/total',
    );
    const log = event('c1', 'console', 5600, { level: 'error' }, '');
    const plan = planAnnotation(rectangle, sampled, [rectangle, request, log], {
      width: 1280,
      height: 720,
    });
    expect(plan.status).toBe('drawn');
  });
  it('skips annotation when the scroll position at the image differs', () => {
    const earlier = event('s0', 'scroll', 3000, { ...viewport, scrollY: 0 });
    const before: Frame = { ...sampled, id: 'frame-4000', time: 4000 };
    const plan = planAnnotation(rectangle, before, [earlier, rectangle], {
      width: 1280,
      height: 720,
    });
    expect(plan.status).toBe('skipped');
  });
  it('skips unlinked images too far from the marker, but not linked marker frames', () => {
    const distant: Frame = { ...sampled, id: 'frame-12000', time: 12000 };
    expect(
      planAnnotation(rectangle, distant, [rectangle], {
        width: 1280,
        height: 720,
      }).status,
    ).toBe('skipped');
    const linkedIntent: Frame = { ...linked, time: 30000 };
    expect(
      planAnnotation(rectangle, linkedIntent, [rectangle], {
        width: 1280,
        height: 720,
      }).status,
    ).toBe('drawn');
  });
  it('annotates an image before the marker when nothing changed', () => {
    const before: Frame = { ...sampled, id: 'frame-4000', time: 4000 };
    const pointer = event('m', 'pointer', 4500, { x: 5, y: 5, viewport });
    const plan = planAnnotation(rectangle, before, [pointer, rectangle], {
      width: 1280,
      height: 720,
    });
    expect(plan.status).toBe('drawn');
  });
  it.each([
    ['pinch zoom', { ...rectangle.data, viewport: { ...viewport, scale: 2 } }],
    ['missing viewport', { x: 1, y: 1, width: 4, height: 4 }],
    ['missing coordinates', { viewport }],
  ])('skips annotation with %s', (_, data) => {
    const plan = planAnnotation({ ...rectangle, data }, linked, [], {
      width: 1280,
      height: 720,
    });
    expect(plan).toMatchObject({ status: 'skipped' });
    if (plan.status === 'skipped')
      expect(plan.reason.length).toBeGreaterThan(0);
  });
  it('rejects events that are not explicit markers', () => {
    const plan = planAnnotation(
      event('x', 'pointer', 5000, { x: 1, y: 1, viewport }),
      linked,
      [],
      { width: 1280, height: 720 },
    );
    expect(plan.status).toBe('skipped');
  });
});

describe('annotation pairs', () => {
  const finding = {
    id: 'issue-1',
    title: 't',
    description: 'd',
    start: 5000,
    end: 5000,
    page,
    evidenceIds: ['rect-1', 'point-1', 'frame-6000'],
    quoteIds: ['q'],
    hypotheses: [],
    expectedBehavior: null,
    reproduction: [],
    association: 'supported' as const,
  };
  it('draws every cited marker on model-cited images and only the anchor elsewhere', () => {
    const pairs = annotationPairs(
      finding,
      [
        { frame: sampled, provenance: 'model-cited' },
        {
          frame: linked,
          provenance: 'marker-frame',
          anchorId: 'rect-1',
          anchorTime: 5000,
        },
        { frame: sampled, provenance: 'finding-context', anchorTime: 5000 },
      ],
      [rectangle, point, event('m', 'pointer', 5000, { x: 1, y: 1 })],
    );
    expect(
      pairs.map(({ association, marker }) => [association.frame.id, marker.id]),
    ).toEqual([
      ['frame-6000', 'rect-1'],
      ['frame-6000', 'point-1'],
      ['frame-5040-m1', 'rect-1'],
    ]);
  });
});
