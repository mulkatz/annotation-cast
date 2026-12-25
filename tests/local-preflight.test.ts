import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkLocalRecording,
  microphoneBlocked,
} from '../src/capture/local-preflight';

const media = vi.hoisted(() => ({ writeMedia: vi.fn(), mediaHandle: vi.fn() }));
vi.mock('../src/core/store', () => media);

describe('durable local recording readiness', () => {
  const stop = vi.fn();
  const remove = vi.fn();
  let quota = 2 * 1024 ** 3;
  let getUserMedia: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.clearAllMocks();
    quota = 2 * 1024 ** 3;
    getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
    remove.mockResolvedValue(undefined);
    media.writeMedia.mockResolvedValue(undefined);
    media.mediaHandle.mockResolvedValue({
      getFile: async () => new Blob(['synthetic readiness']),
    });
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
    vi.unstubAllGlobals();
  });
  it('starts without waiting for speech and releases microphone and probe data', async () => {
    // No clock advance: silence before the recording runs is normal.
    await checkLocalRecording(new AbortController().signal);
    expect(stop).toHaveBeenCalledOnce();
    expect(media.writeMedia).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith(expect.stringMatching(/^readiness-/), {
      recursive: true,
    });
    expect(fetch).not.toHaveBeenCalled();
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
  it('cancels a pending microphone request without writing readiness', async () => {
    getUserMedia.mockReturnValue(new Promise(() => undefined));
    const controller = new AbortController();
    const rejected = expect(
      checkLocalRecording(controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await rejected;
    expect(media.writeMedia).not.toHaveBeenCalled();
  });
  it('rejects inadequate storage after releasing the checked microphone', async () => {
    quota = 1024 ** 3;
    const rejected = expect(
      checkLocalRecording(new AbortController().signal),
    ).rejects.toThrow('1.5 GB');
    await rejected;
    expect(stop).toHaveBeenCalledOnce();
    expect(media.writeMedia).not.toHaveBeenCalled();
  });
});
