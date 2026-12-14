import type { Frame, SessionEvent } from './schema';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type AnnotationPlan =
  | { status: 'skipped'; markerId: string; reason: string }
  | {
      status: 'drawn';
      markerId: string;
      kind: 'point' | 'rectangle';
      /** Image pixels. A point has zero width and height. */
      shape: Box;
      /** Detail region in image pixels, or null when it would show most of the image. */
      crop: Box | null;
    };
interface Viewport {
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  scale: number;
}

const pageTypes = new Set<SessionEvent['type']>([
  'point',
  'rectangle',
  'pointer',
  'click',
  'scroll',
  'navigation',
  'context',
]);
const MIN_CROP = { width: 420, height: 280 };
// Unlinked images may show content that changed without any recorded event (modals,
// async content), so only nearby ones are annotated. Linked marker frames are exempt.
const MAX_UNLINKED_DISTANCE_MS = 4000;
const MAX_CROP_SHARE = 0.6;

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}
function readViewport(value: unknown): Viewport | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const record = value as Record<string, unknown>;
  const width = number(record.width);
  const height = number(record.height);
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  return {
    width,
    height,
    scrollX: number(record.scrollX) ?? 0,
    scrollY: number(record.scrollY) ?? 0,
    scale: number(record.scale) ?? 1,
  };
}
/** Scroll events store the viewport as their data; other events nest it. */
function eventViewport(event: SessionEvent): Viewport | undefined {
  return event.type === 'scroll'
    ? readViewport(event.data)
    : readViewport(event.data.viewport);
}
function sameScroll(a: Viewport, b: Viewport): boolean {
  return (
    Math.abs(a.scrollX - b.scrollX) < 1 && Math.abs(a.scrollY - b.scrollY) < 1
  );
}
function clampCrop(center: Box, image: { width: number; height: number }) {
  const width = Math.min(image.width, Math.max(MIN_CROP.width, center.width));
  const height = Math.min(
    image.height,
    Math.max(MIN_CROP.height, center.height),
  );
  const x = Math.min(
    Math.max(0, center.x + center.width / 2 - width / 2),
    image.width - width,
  );
  const y = Math.min(
    Math.max(0, center.y + center.height / 2 - height / 2),
    image.height - height,
  );
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/**
 * Plans where a marker belongs on an image. Coordinates come from the stored marker,
 * never from overlays visible in the video. Returns a reason whenever the page state
 * between marker and image may differ, so a misplaced shape is never drawn silently.
 */
export function planAnnotation(
  marker: SessionEvent,
  frame: Frame,
  events: SessionEvent[],
  image: { width: number; height: number },
): AnnotationPlan {
  const skip = (reason: string): AnnotationPlan => ({
    status: 'skipped',
    markerId: marker.id,
    reason,
  });
  if (marker.type !== 'point' && marker.type !== 'rectangle')
    return skip('Only point and rectangle markers can be drawn.');
  const viewport = readViewport(marker.data.viewport);
  if (!viewport) return skip('The marker has no recorded viewport size.');
  if (Math.abs(viewport.scale - 1) > 0.01)
    return skip('The page was pinch-zoomed when the marker was set.');
  const x = number(marker.data.x);
  const y = number(marker.data.y);
  const width = marker.type === 'rectangle' ? number(marker.data.width) : 0;
  const height = marker.type === 'rectangle' ? number(marker.data.height) : 0;
  if (
    x === undefined ||
    y === undefined ||
    width === undefined ||
    height === undefined ||
    (marker.type === 'rectangle' && (width <= 0 || height <= 0))
  )
    return skip('The marker has no complete coordinates.');
  if (image.width <= 0 || image.height <= 0)
    return skip('The image has no usable dimensions.');

  if (
    !frame.eventIds.includes(marker.id) &&
    Math.abs(frame.time - marker.time) > MAX_UNLINKED_DISTANCE_MS
  )
    return skip('The image was captured too long before or after the marker.');
  const start = Math.min(frame.time, marker.time);
  const end = Math.max(frame.time, marker.time);
  for (const event of events) {
    if (event.id === marker.id || event.time < start || event.time > end)
      continue;
    if (
      event.type === 'scroll' ||
      event.type === 'navigation' ||
      event.type === 'context' ||
      event.type === 'gap'
    )
      return skip(
        `The page changed (${event.type}) between the marker and this image.`,
      );
    // Network events carry the request URL and console/status events none; only page
    // interaction events describe which page was shown.
    if (pageTypes.has(event.type) && event.url && event.url !== marker.url)
      return skip('Another page was shown between the marker and this image.');
    const between = eventViewport(event);
    if (between && !sameScroll(between, viewport))
      return skip('The page scrolled between the marker and this image.');
  }
  if (frame.time < marker.time) {
    const earlier = events
      .filter((event) => event.time <= frame.time && eventViewport(event))
      .sort((a, b) => a.time - b.time)
      .at(-1);
    const known = earlier && eventViewport(earlier);
    if (known && !sameScroll(known, viewport))
      return skip('The image shows a different scroll position.');
  }

  // Contain fit: the captured video may be scaled and letterboxed around the viewport.
  const scale = Math.min(
    image.width / viewport.width,
    image.height / viewport.height,
  );
  const offsetX = (image.width - viewport.width * scale) / 2;
  const offsetY = (image.height - viewport.height * scale) / 2;
  const shape = {
    x: Math.round(offsetX + x * scale),
    y: Math.round(offsetY + y * scale),
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
  if (
    shape.x > image.width ||
    shape.y > image.height ||
    shape.x + shape.width < 0 ||
    shape.y + shape.height < 0
  )
    return skip('The marker lies outside the captured image.');
  const padding = Math.max(40, 0.35 * Math.max(shape.width, shape.height));
  const crop = clampCrop(
    {
      x: shape.x - padding,
      y: shape.y - padding,
      width: shape.width + 2 * padding,
      height: shape.height + 2 * padding,
    },
    image,
  );
  return {
    status: 'drawn',
    markerId: marker.id,
    kind: marker.type,
    shape,
    crop:
      crop.width * crop.height >= MAX_CROP_SHARE * image.width * image.height
        ? null
        : crop,
  };
}
