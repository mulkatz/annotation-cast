/** Follow native media time during playback and exposed scrub gestures. */
export function bindMediaClock(
  media: HTMLMediaElement,
  sample: (scrubbing: boolean) => void,
  signal: AbortSignal,
): void {
  const document = media.ownerDocument;
  let frame: number | undefined;
  let pointer: number | undefined;
  let postInput = false;

  function stop() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  }

  function schedule() {
    if (
      frame !== undefined ||
      signal.aborted ||
      document.hidden ||
      media.error ||
      (pointer === undefined &&
        !postInput &&
        (media.ended || (media.paused && !media.seeking)))
    )
      return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (signal.aborted || document.hidden) return;
      const scrubbing = media.seeking || pointer !== undefined || postInput;
      postInput = false;
      sample(scrubbing);
      schedule();
    });
  }

  function clearInput() {
    pointer = undefined;
    postInput = false;
  }

  function refresh(event?: Event) {
    if (signal.aborted || document.hidden) {
      clearInput();
      stop();
      return;
    }
    sample(
      media.seeking ||
        pointer !== undefined ||
        postInput ||
        event?.type === 'seeked',
    );
    stop();
    schedule();
  }

  function release(event: PointerEvent) {
    if (pointer !== event.pointerId) return;
    pointer = undefined;
    postInput = true;
    schedule();
  }

  const input = { capture: true, passive: true, signal };
  media.addEventListener(
    'pointerdown',
    (event) => {
      pointer ??= event.pointerId;
      schedule();
    },
    input,
  );
  media.addEventListener(
    'pointermove',
    (event) => {
      // Chromium can swallow native timeline downs and ups but expose moves.
      if (event.buttons !== 0) pointer ??= event.pointerId;
      if (event.buttons === 0) release(event);
      else schedule();
    },
    input,
  );
  document.addEventListener('pointerup', release, input);
  document.addEventListener('pointercancel', release, input);
  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.buttons === 0) release(event);
    },
    input,
  );
  media.addEventListener('lostpointercapture', release, input);
  media.addEventListener(
    'keydown',
    () => {
      postInput = true;
      schedule();
    },
    input,
  );
  document.defaultView?.addEventListener(
    'blur',
    () => {
      clearInput();
      refresh();
    },
    { signal },
  );
  document.addEventListener('visibilitychange', refresh, { signal });
  for (const type of [
    'loadedmetadata',
    'durationchange',
    'play',
    'playing',
    'pause',
    'seeking',
    'seeked',
    'timeupdate',
    'ended',
    'error',
  ])
    media.addEventListener(type, refresh, { signal });
  signal.addEventListener('abort', stop, { once: true });
  refresh();
}
