import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkLocalRecording,
  microphoneBlocked,
} from '../src/capture/local-preflight';

const media = vi.hoisted(() => ({ writeMedia: vi.fn(), mediaHandle: vi.fn() }));
vi.mock('../src/core/store', () => media);

describe('durable local recording readiness', () => {
  const stop = vi.fn();
  const close = vi.fn();
  const remove = vi.fn();
  let amplitude = 0.01;
  let quota = 2 * 1024 ** 3;
  let getUserMedia: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    vi.clearAllMocks();
    amplitude = 0.01;
    quota = 2 * 1024 ** 3;
    getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
    close.mockResolvedValue(undefined);
    remove.mockResolvedValue(undefined);
    media.writeMedia.mockResolvedValue(undefined);
    media.mediaHandle.mockResolvedValue({
      getFile: async () => new Blob(['synthetic readiness']),
    });
    vi.stubGlobal('performance', { now: () => Date.now() });
    vi.stubGlobal(
      'AudioContext',
      class {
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
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia },
      storage: {
        estimate: async () => ({ quota, usage: 0 }),
        persist: async () => true,
        getDirectory: async () => ({ removeEntry: remove }),
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('requires a signal and working storage, then releases microphone and probe data', async () => {
    const result = checkLocalRecording(new AbortController().signal);
    await vi.advanceTimersByTimeAsync(3600);
    await result;
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(media.writeMedia).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith(expect.stringMatching(/^readiness-/), {
      recursive: true,
    });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects a silent microphone and releases it before any storage success', async () => {
    amplitude = 0;
    const rejected = expect(
      checkLocalRecording(new AbortController().signal),
    ).rejects.toThrow('too quiet');
    await vi.advanceTimersByTimeAsync(3600);
    await rejected;
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(media.writeMedia).not.toHaveBeenCalled();
  });
  it('directs denied permission to the trusted settings window', async () => {
    getUserMedia.mockRejectedValue(
      new DOMException('denied', 'NotAllowedError'),
    );
    const error: unknown = await checkLocalRecording(
      new AbortController().signal,
    ).catch((reason: unknown) => reason);
    expect(String(error)).toContain(
      'Allow it once on the Annotation Cast page',
    );
    expect(microphoneBlocked(error)).toBe(true);
    expect(microphoneBlocked(new Error('Too quiet.'))).toBe(false);
    expect(media.writeMedia).not.toHaveBeenCalled();
  });
  it('cancels a signal check without retaining a microphone or writing readiness', async () => {
    const controller = new AbortController();
    const rejected = expect(
      checkLocalRecording(controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(160);
    controller.abort();
    await vi.advanceTimersByTimeAsync(80);
    await rejected;
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
    expect(media.writeMedia).not.toHaveBeenCalled();
  });
  it('rejects inadequate storage after releasing the checked microphone', async () => {
    quota = 1024 ** 3;
    const rejected = expect(
      checkLocalRecording(new AbortController().signal),
    ).rejects.toThrow('1.5 GB');
    await vi.advanceTimersByTimeAsync(3600);
    await rejected;
    expect(stop).toHaveBeenCalledOnce();
    expect(media.writeMedia).not.toHaveBeenCalled();
  });
});
