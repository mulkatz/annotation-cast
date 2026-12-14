import { planAnnotation, type AnnotationPlan, type Box } from './annotation';
import type { FrameAssociation } from './frame-associations';
import type { Finding, SessionEvent } from './schema';

export interface AnnotationRecord {
  frameId: string;
  markerId: string;
  plan: AnnotationPlan;
  /** Copy of the frame with the marker drawn; the original frame is never changed. */
  annotated?: Blob;
  /** Enlarged region around the marker on the annotated copy. */
  detail?: Blob;
}
const RED = '#ff3b30';

function drawShape(
  context: OffscreenCanvasRenderingContext2D,
  plan: Extract<AnnotationPlan, { status: 'drawn' }>,
  imageWidth: number,
): void {
  const line = Math.max(3, Math.round(imageWidth / 480));
  const strokes: [string, number][] = [
    ['#ffffff', line + 4],
    [RED, line],
  ];
  for (const [color, width] of strokes) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    if (plan.kind === 'rectangle') {
      // Outside the marked area so the border does not cover marked content.
      const { x, y, width: w, height: h } = plan.shape;
      context.rect(x - line, y - line, w + 2 * line, h + 2 * line);
    } else {
      const radius = Math.max(14, Math.round(imageWidth / 80));
      const { x, y } = plan.shape;
      context.arc(x, y, radius, 0, Math.PI * 2);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        context.moveTo(x + dx * radius, y + dy * radius);
        context.lineTo(x + dx * radius * 1.8, y + dy * radius * 1.8);
      }
    }
    context.stroke();
  }
}
async function jpeg(canvas: OffscreenCanvas): Promise<Blob> {
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
}
function crop(source: OffscreenCanvas, box: Box): OffscreenCanvas {
  const canvas = new OffscreenCanvas(box.width, box.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Detail canvas is unavailable.');
  context.drawImage(
    source,
    box.x,
    box.y,
    box.width,
    box.height,
    0,
    0,
    box.width,
    box.height,
  );
  return canvas;
}

/** Draws one marker on a copy of an image and renders its detail crop. */
export async function renderAnnotation(
  image: Blob,
  marker: SessionEvent,
  frame: FrameAssociation['frame'],
  events: SessionEvent[],
): Promise<Omit<AnnotationRecord, 'frameId' | 'markerId'>> {
  const bitmap = await createImageBitmap(image);
  try {
    const plan = planAnnotation(marker, frame, events, {
      width: bitmap.width,
      height: bitmap.height,
    });
    if (plan.status !== 'drawn') return { plan };
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Annotation canvas is unavailable.');
    context.drawImage(bitmap, 0, 0);
    drawShape(context, plan, bitmap.width);
    return {
      plan,
      annotated: await jpeg(canvas),
      ...(plan.crop ? { detail: await jpeg(crop(canvas, plan.crop)) } : {}),
    };
  } finally {
    bitmap.close();
  }
}

/** Marker/frame pairs worth drawing: each image with the cited markers it belongs to. */
export function annotationPairs(
  finding: Finding,
  associations: FrameAssociation[],
  events: SessionEvent[],
): { association: FrameAssociation; marker: SessionEvent }[] {
  const cited = events.filter(
    (event) =>
      finding.evidenceIds.includes(event.id) &&
      (event.type === 'point' || event.type === 'rectangle'),
  );
  return associations.flatMap((association) => {
    if (association.provenance === 'finding-context') return [];
    const markers =
      association.provenance === 'model-cited'
        ? cited
        : cited.filter((marker) => marker.id === association.anchorId);
    return markers.map((marker) => ({ association, marker }));
  });
}

/**
 * Annotates the images of one finding. Results are cached by frame and marker so
 * shared images render once; rendering failures become skipped plans, never errors.
 */
export async function annotateFinding(
  finding: Finding,
  associations: FrameAssociation[],
  events: SessionEvent[],
  loadImage: (frame: FrameAssociation['frame']) => Promise<Blob>,
  cache: Map<string, AnnotationRecord>,
  limit = Infinity,
): Promise<AnnotationRecord[]> {
  const records: AnnotationRecord[] = [];
  for (const { association, marker } of annotationPairs(
    finding,
    associations,
    events,
  )) {
    const { frame } = association;
    const key = `${frame.id}\n${marker.id}`;
    let record = cache.get(key);
    if (!record) {
      const base = { frameId: frame.id, markerId: marker.id };
      const drawn = [...cache.values()].filter((item) => item.annotated).length;
      if (drawn >= limit)
        record = {
          ...base,
          plan: {
            status: 'skipped',
            markerId: marker.id,
            reason: 'The annotation limit for this export was reached.',
          },
        };
      else
        try {
          record = {
            ...base,
            ...(await renderAnnotation(
              await loadImage(frame),
              marker,
              frame,
              events,
            )),
          };
        } catch {
          record = {
            ...base,
            plan: {
              status: 'skipped',
              markerId: marker.id,
              reason: 'The image could not be loaded or drawn.',
            },
          };
        }
      cache.set(key, record);
    }
    records.push(record);
  }
  return records;
}
