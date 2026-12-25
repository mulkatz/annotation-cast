import { readFile } from 'node:fs/promises';
import { selectAnalysisContext } from '../../../src/core/context';
import type { AnalysisInput } from '../../../src/providers/openrouter';
import { quote, type QualityCase } from './corpus';

export const visualScenes = [
  'scene-01',
  'scene-02',
  'scene-03',
  'scene-04',
  'scene-05',
  'scene-06',
] as const;
export type SceneId = (typeof visualScenes)[number];
export const sceneDescriptions: Record<SceneId, string> = {
  'scene-01': 'Project settings viewport without an action button.',
  'scene-02': 'Project settings viewport with a blue Save changes button.',
  'scene-03': 'Notifications with toggles and no Save button beneath them.',
  'scene-04':
    'Two panels with no evidence resolving the narrated panel identity.',
  'scene-05':
    'Activity panel before the narrated moment, with evenly spaced cards.',
  'scene-06':
    'Activity panel after the narrated moment, with evenly spaced cards.',
};
const assets = new Map<SceneId, Uint8Array<ArrayBuffer>>();
for (const scene of visualScenes)
  assets.set(
    scene,
    new Uint8Array(await readFile(new URL(`./${scene}.jpg`, import.meta.url))),
  );
export function sceneBytes(scene: SceneId): Uint8Array<ArrayBuffer> {
  const bytes = assets.get(scene);
  if (!bytes) throw new Error(`Unknown local visual fixture: ${scene}`);
  return bytes;
}
export function frameBytes(
  sample: QualityCase,
  frameId: string,
): Uint8Array<ArrayBuffer> {
  // A retained local frame can remain unavailable to analysis, as in missing-image.
  const scene =
    frameId === 'unsupplied-frame' ? 'scene-02' : sample.visuals[frameId];
  if (!scene) throw new Error(`No visual mapping for ${sample.id}/${frameId}`);
  return sceneBytes(scene);
}
export function truncationStatements() {
  const statements = [quote('1', 'The blue button is missing.')];
  for (let index = 2; index <= 256; index++)
    statements.push(quote(String(index), 'Neutral observation.', 1000 + index));
  statements.push(quote('correction', 'Correction: the button exists.', 7000));
  return statements;
}
export function preparedInput(sample: QualityCase, key: string): AnalysisInput {
  const frames = sample.input.frames.map((frame) => ({
    ...frame,
    dataUrl: `data:image/jpeg;base64,${Buffer.from(frameBytes(sample, frame.id)).toString('base64')}`,
  }));
  if (sample.id !== 'context-truncation') return { ...sample.input, frames };
  const selected = selectAnalysisContext(
    sample.input.events,
    truncationStatements(),
    key,
  );
  return {
    ...sample.input,
    frames,
    transcript: selected.transcript,
    events: selected.events,
    contextLimits: selected.limits,
  };
}
