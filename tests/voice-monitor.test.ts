import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchForVoice } from '../src/capture/voice-monitor';

describe('voice monitor during a recording', () => {
  let amplitude = 0;
  let contextState = 'running';
  const close = vi.fn().mockResolvedValue(undefined);
  const report = vi.fn();
  const stream = {} as MediaStream;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    amplitude = 0;
    contextState = 'running';
    vi.stubGlobal(
      'AudioContext',
      class {
        get state() {
          return contextState;
        }
        resume = async () => undefined;
        close = close;
        createAnalyser() {
          return {
            fftSize: 1024,
            getFloatTimeDomainData: (data: Float32Array) =>
              data.fill(amplitude),
          };
        }
        createMediaStreamSource() {
          return { connect: () => undefined };
        }
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('reports silence once after ten seconds and clears it with the first voice', async () => {
    watchForVoice(stream, report);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(report).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(report.mock.calls).toEqual([[true]]);
    amplitude = 0.01;
    await vi.advanceTimersByTimeAsync(500);
    expect(report.mock.calls).toEqual([[true], [false]]);
    expect(close).toHaveBeenCalledOnce();
  });
  it('stays quiet when someone speaks in time and later pauses', async () => {
    watchForVoice(stream, report);
    await vi.advanceTimersByTimeAsync(5_000);
    amplitude = 0.01;
    await vi.advanceTimersByTimeAsync(500);
    amplitude = 0;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(report).not.toHaveBeenCalled();
  });
  it('does not claim silence that it could not measure', async () => {
    contextState = 'suspended';
    watchForVoice(stream, report);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(report).not.toHaveBeenCalled();
  });
  it('stops with the recording', async () => {
    const stop = watchForVoice(stream, report);
    stop();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(report).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });
  it('never breaks a recording when audio analysis is unavailable', () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('unavailable');
        }
      },
    );
    expect(() => watchForVoice(stream, report)()).not.toThrow();
  });
});
