const VOICE_LEVEL = 0.003;
const SILENCE_LIMIT_MS = 10_000;
const INTERVAL_MS = 100;

/**
 * Reports a recording that has not heard anyone yet, and the first voice after that.
 * Silence never stops a recording: people look around before they speak. Later pauses
 * are normal, so the monitor ends with the first voice. Returns a stop function.
 */
export function watchForVoice(
  stream: MediaStream,
  report: (silent: boolean) => void,
): () => void {
  let context: AudioContext | undefined;
  let analyser: AnalyserNode;
  try {
    context = new AudioContext();
    analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    void context.resume().catch(() => undefined);
  } catch {
    // Only a hint depends on this; the recorders do not.
    void context?.close().catch(() => undefined);
    return () => undefined;
  }
  const running = context;
  const data = new Float32Array(analyser.fftSize);
  let measured = 0;
  let silent = false;
  const stop = () => {
    clearInterval(timer);
    if (running.state !== 'closed') void running.close().catch(() => undefined);
  };
  const timer = setInterval(() => {
    if (running.state !== 'running') return;
    analyser.getFloatTimeDomainData(data);
    const level = Math.sqrt(
      data.reduce((sum, sample) => sum + sample * sample, 0) / data.length,
    );
    if (level >= VOICE_LEVEL) {
      stop();
      if (silent) report(false);
      return;
    }
    measured += INTERVAL_MS;
    if (!silent && measured >= SILENCE_LIMIT_MS) {
      silent = true;
      report(true);
    }
  }, INTERVAL_MS);
  return stop;
}
