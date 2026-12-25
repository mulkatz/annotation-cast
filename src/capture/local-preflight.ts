import { acquireMedia } from '../core/media';
import { mediaHandle, writeMedia } from '../core/store';

/** Whether only a permission decision on a trusted extension page can help. */
export function microphoneBlocked(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.cause instanceof Error &&
    error.cause.name === 'NotAllowedError'
  );
}
/** Web APIs only: this check also runs in the durable offscreen document. */
export async function checkLocalRecording(signal: AbortSignal): Promise<void> {
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  try {
    stream = await acquireMedia({ audio: true, video: false }, signal);
    context = new AudioContext();
    await context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    let peak = 0;
    const until = performance.now() + 3500;
    while (performance.now() < until) {
      signal.throwIfAborted();
      analyser.getFloatTimeDomainData(data);
      peak = Math.max(
        peak,
        Math.sqrt(
          data.reduce((sum, sample) => sum + sample * sample, 0) / data.length,
        ),
      );
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    signal.throwIfAborted();
    if (peak < 0.003)
      throw new Error(
        'Microphone signal was too quiet. Check your input device, speak, and select Start recording again.',
      );
  } catch (error) {
    if (error instanceof Error && error.name === 'NotAllowedError')
      throw new Error(
        'Microphone access is not allowed yet. Allow it once on the Annotation Cast page, then return here and start again.',
        { cause: error },
      );
    throw error;
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
    await context?.close();
  }
  signal.throwIfAborted();
  const estimate = await navigator.storage.estimate();
  if ((estimate.quota ?? 0) - (estimate.usage ?? 0) < 1.5 * 1024 ** 3)
    throw new Error(
      'At least 1.5 GB of free extension storage is required. Free space before recording.',
    );
  await navigator.storage.persist();
  const directory = `readiness-${crypto.randomUUID()}`;
  const path = `${directory}/check.txt`;
  try {
    signal.throwIfAborted();
    await writeMedia(path, new Blob(['synthetic readiness']));
    if (
      (await (await (await mediaHandle(path)).getFile()).text()) !==
      'synthetic readiness'
    )
      throw new Error('Local storage write verification failed.');
    signal.throwIfAborted();
  } finally {
    await (
      await navigator.storage.getDirectory()
    )
      .removeEntry(directory, { recursive: true })
      .catch(() => undefined);
  }
}
