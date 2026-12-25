import {
  connectionCopy,
  microphoneLabel,
  SessionCommandSchema,
  SessionControlReplySchema,
  type SessionCommand,
  type SessionControlState,
} from './core/session-controls';
import { ModifierGesture } from './capture/shift-gesture';
import { mountMarkerIllustrations } from './ui/marker-illustration';

function element<T extends HTMLElement>(
  id: string,
  type: { new (...args: never[]): T },
): T {
  const value = document.getElementById(id);
  if (!(value instanceof type))
    throw new Error(`Missing session control: ${id}`);
  return value;
}
const button = (id: string) => element(id, HTMLButtonElement);
const input = (id: string) => element(id, HTMLInputElement);
const objective = element('objective', HTMLTextAreaElement);
const token = new URLSearchParams(location.search).get('token');
let state: SessionControlState | undefined;
let initialized = false;
let busy: 'start' | 'verify' | undefined;
let stopping = false;
let readPending = false;
let localError = '';
let localTitle = '';
let verified = false;
let focusPending = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let saveChain = Promise.resolve();
let moveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingMove = { dx: 0, dy: 0 };
let moveChain = Promise.resolve();
// The host starts every mount without the dock status line.
let fittedAttention = false;
mountMarkerIllustrations(document);

/** Writes only changes, so the 1s refresh never re-announces live regions. */
function text(id: string, value: string): void {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing session control: ${id}`);
  if (node.textContent !== value) node.textContent = value;
}

function showError(
  message: string,
  focus = false,
  title = 'Something needs attention',
): void {
  // The panel stays hidden until its first state arrives, so a reloaded dock never
  // flashes the setup view. A failed first read must still be visible.
  if (message && !state) element('session-panel', HTMLElement).hidden = false;
  const error = element('session-error', HTMLDivElement);
  text('session-error-title', title);
  text('session-error-text', message);
  error.hidden = !message;
  if (message && focus) error.focus({ preventScroll: false });
}
function draft() {
  return {
    notes: {
      project: input('project').value,
      objective: objective.value,
      environment: input('environment').value,
      reference: input('reference').value,
    },
    diagnostics: input('session-diagnostics').checked,
  };
}
async function request(
  command: SessionCommand['command'],
  display = true,
): Promise<SessionControlState | undefined> {
  const message = SessionCommandSchema.safeParse({
    target: 'background',
    type: 'session-command',
    token,
    command,
  });
  if (!message.success)
    throw new Error(
      'Open Annotation Cast from the toolbar on the page you want to record.',
    );
  const parsed = SessionControlReplySchema.safeParse(
    await chrome.runtime.sendMessage(message.data),
  );
  if (!parsed.success)
    throw new Error(
      'Session controls are disconnected. Reopen Annotation Cast from the toolbar.',
    );
  const reply = parsed.data;
  if (reply.state && display) render(reply.state);
  if (!reply.ok)
    throw new Error(
      reply.error ??
        'The controls could not complete this action. Reopen Annotation Cast from the toolbar.',
    );
  return reply.state;
}
function timer(): void {
  const elapsed = state?.recording
    ? Math.max(0, Date.now() - state.recording.startedAt)
    : 0;
  const seconds = Math.floor(elapsed / 1000);
  const value = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  text('session-timer', value);
  text('dock-timer', value);
}
function render(next: SessionControlState): void {
  const previous = state;
  state = next;
  // Verified here or in Settings: an earlier failed check is resolved.
  if (previous && !previous.providerReady && next.providerReady)
    localError = '';
  if (!initialized) {
    objective.value = next.notes.objective;
    for (const id of ['project', 'environment', 'reference'] as const)
      input(id).value = next.notes[id];
    input('session-diagnostics').checked = next.diagnostics;
    initialized = true;
  }
  const recording = !!next.recording;
  const verifying = next.phase === 'verifying' || busy === 'verify';
  const checking =
    verifying ||
    next.phase === 'checking' ||
    next.phase === 'starting' ||
    !!busy;
  const stopped = next.phase === 'stopped' && !!next.sessionId;
  const dock = recording && next.presentation === 'dock';
  const setup = connectionCopy(next.connection);
  const notReady = !next.providerReady && !recording && !stopped;
  element('session-panel', HTMLElement).hidden = dock;
  element('session-dock', HTMLElement).hidden = !dock;
  element('session-titlebar', HTMLElement).hidden = recording;
  element('session-live', HTMLDivElement).hidden = !recording;
  element('session-main', HTMLElement).hidden = recording;
  element('session-footer', HTMLElement).hidden = recording;
  // One set of workspace links: the footer in setup, the details while recording.
  // Move only on a mode change: re-appending a focused link would blur it.
  const links = element('session-links', HTMLDivElement);
  const slot = element(
    recording ? 'live-links' : 'footer-links',
    HTMLDivElement,
  );
  if (links.parentElement !== slot) slot.append(links);
  text('session-target', next.target);
  text(
    'session-heading',
    stopped ? 'Saved on this device' : 'Show what happens',
  );
  text(
    'session-subheading',
    stopped
      ? 'Review what will leave your device before starting analysis.'
      : 'Speak your findings. Markers are optional.',
  );
  element('session-setup', HTMLDivElement).hidden = recording || stopped;
  const notice = verifying
    ? [
        'Checking your connection…',
        'Sending two small samples to OpenRouter. This usually takes a few seconds.',
      ]
    : checking
      ? [
          'Checking local recording setup…',
          'Checking microphone access, page access and local storage. Start speaking when the timer runs.',
        ]
      : notReady
        ? setup && [setup.title, setup.text]
        : undefined;
  element('session-notice', HTMLDivElement).hidden = !notice;
  text('session-notice-title', notice?.[0] ?? '');
  text('session-notice-text', notice?.[1] ?? '');
  for (const id of [
    'project',
    'environment',
    'reference',
    'session-diagnostics',
  ])
    input(id).disabled = checking || recording;
  objective.disabled = checking || recording;
  // Labels live in spans: the buttons also contain their visual face.
  button('session-start').hidden = recording || stopped;
  button('session-start').disabled = checking;
  text(
    'session-start-label',
    verifying
      ? 'Checking connection…'
      : checking
        ? 'Checking recording setup…'
        : next.providerReady
          ? 'Start recording'
          : next.connection === 'missing'
            ? `${setup?.button ?? 'Set up connection'} ↗`
            : (setup?.button ?? 'Check connection'),
  );
  element('session-start-icon', HTMLSpanElement).hidden = notReady && !checking;
  button('session-stop').hidden = !recording;
  button('session-stop').disabled = stopping;
  button('dock-stop').disabled = stopping;
  button('session-cancel').hidden = !checking || recording;
  button('session-review').hidden = !stopped;
  button('session-new').hidden = !stopped;
  button('session-settings').disabled = checking;
  button('workspace').disabled = checking;
  const media = next.status;
  text(
    'session-capture-status',
    [
      media.microphone !== 'recording' &&
        `Microphone: ${microphoneLabel(media.microphone)}.`,
      media.recording !== 'recording' && `Video: ${media.recording}.`,
      `Page context: ${media.context}.`,
      `Diagnostics: ${media.diagnostics}.`,
    ]
      .filter(Boolean)
      .join(' '),
  );
  const capturing =
    ['recording', 'silent'].includes(media.microphone) &&
    media.recording === 'recording';
  const warning = !recording
    ? ''
    : !capturing
      ? 'Recording needs attention · open Details'
      : media.context === 'unavailable'
        ? 'Page context lost · video and microphone continue'
        : media.context !== 'available'
          ? 'Page context not ready · capture continues'
          : media.diagnostics === 'disconnected'
            ? 'Diagnostics disconnected · capture continues'
            : '';
  const hint = !recording
    ? ''
    : next.marker === 'drawing'
      ? 'Drag an area · Esc cancels'
      : next.marker === 'gap'
        ? 'Move the pointer onto the page, then mark again'
        : media.microphone === 'silent'
          ? 'No voice heard yet · speak or check your mic'
          : '';
  const line = warning || hint;
  // The visible line is one row (ellipsis when narrow); its text stays complete.
  for (const id of ['dock-status', 'session-live-status']) {
    text(id, line || 'This tab + microphone · recording');
    const node = element(id, HTMLParagraphElement);
    node.classList.toggle('is-lost', !!warning);
    node.classList.toggle('is-hint', !warning && !!hint);
    node.classList.toggle('sr-only', !line);
    if (line) node.title = line;
    else node.removeAttribute('title');
  }
  const attention = !!line;
  if (attention !== fittedAttention) {
    fittedAttention = attention;
    request({ kind: 'fit', attention }, false).catch(() => {
      // Mark this size as unsent so the next render retries it.
      if (fittedAttention === attention) fittedAttention = !attention;
    });
  }
  text(
    'session-status',
    verifying
      ? 'Checking your connection…'
      : checking
        ? 'Checking local recording setup…'
        : recording
          ? 'Recording continues when controls are hidden or closed.'
          : stopped
            ? 'Saved on this device. Nothing is sent until you choose.'
            : verified && next.providerReady
              ? 'Connection verified. You can start recording.'
              : 'Recordings stay on this device. Review before any transfer.',
  );
  const fix = recording || checking ? undefined : next.fix;
  const fixButton = button('session-fix');
  fixButton.hidden = !fix;
  if (fix)
    text(
      'session-fix',
      fix === 'microphone'
        ? 'Allow microphone ↗'
        : 'Record without diagnostics',
    );
  if (next.error)
    showError(
      next.error,
      false,
      next.startFailed ? 'Recording did not start' : undefined,
    );
  else showError(localError, false, localTitle || undefined);
  if (previous?.presentation !== next.presentation && document.hasFocus()) {
    if (dock) button('session-expand').focus();
    else if (previous?.presentation === 'dock') button('session-stop').focus();
  }
  restoreFocus();
  timer();
}
async function action(
  command: SessionCommand['command'],
  title = '',
): Promise<void> {
  try {
    localError = '';
    localTitle = title;
    showError('');
    await request(command);
  } catch (error) {
    localError =
      error instanceof Error
        ? error.message
        : 'The action failed. Reopen the controls from the extension toolbar.';
    showError(localError, true, title || undefined);
  }
}
function save(): void {
  if (!initialized || state?.recording || busy) return;
  clearTimeout(saveTimer);
  const value = draft();
  saveChain = saveChain
    .then(async () => {
      await request({ kind: 'save', ...value }, false);
    })
    .catch((error: unknown) =>
      showError(
        error instanceof Error
          ? error.message
          : 'Session context could not be saved.',
      ),
    );
}
for (const field of [
  objective,
  input('project'),
  input('environment'),
  input('reference'),
  input('session-diagnostics'),
]) {
  field.addEventListener('input', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 120);
  });
  field.addEventListener('change', save);
  field.addEventListener('blur', save);
}
addEventListener('pagehide', save);

// Start leaves keyboard focus in the controls, so the page never sees marker taps.
// Detect the same trusted gestures here and let the page script place the marker.
const gesture = new ModifierGesture({
  intervalMs: 180,
  point: () => marker('point'),
  rectangle: () => marker('rectangle'),
});
let gestureInterval = 180;
function marker(mode: 'point' | 'rectangle'): void {
  void request({ kind: 'marker', mode }).catch((error: unknown) =>
    showError(
      error instanceof Error
        ? error.message
        : 'The marker could not be placed.',
    ),
  );
}
function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && target.type !== 'checkbox') ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
function gestureKey(event: KeyboardEvent, down: boolean): void {
  const interval = state?.recording?.shiftTapIntervalMs;
  if (
    !event.isTrusted ||
    state?.phase !== 'recording' ||
    !interval ||
    typing(event.target)
  ) {
    gesture.reset();
    return;
  }
  if (interval !== gestureInterval) {
    gestureInterval = interval;
    gesture.configure(interval);
  }
  if (down) gesture.keydown(event);
  else gesture.keyup(event);
}
// The page cannot see the pointer over this frame; tell it its last position is stale.
document.documentElement.addEventListener('pointerenter', (event) => {
  if (event.isTrusted && state?.phase === 'recording')
    void request(
      { kind: 'pointer-enter', at: performance.timeOrigin + performance.now() },
      false,
    ).catch(() => undefined);
});
window.addEventListener('keydown', (event) => gestureKey(event, true), true);
window.addEventListener('keyup', (event) => gestureKey(event, false), true);
for (const type of ['blur', 'focusin', 'compositionstart', 'compositionend'])
  addEventListener(type, () => gesture.reset(), true);
document.addEventListener('visibilitychange', () => gesture.reset());
window.addEventListener(
  'pointerdown',
  (event) => {
    if (event.isTrusted && (event.shiftKey || event.ctrlKey)) gesture.reset();
  },
  true,
);
button('session-start').onclick = () => {
  if (!state || busy) return;
  if (!state.providerReady) {
    if (state.connection === 'missing') void action({ kind: 'settings' });
    else verify();
    return;
  }
  start();
};
/** Buttons that were disabled or hidden while focused must not strand the keyboard. */
function restoreFocus(): void {
  const next = button('session-start');
  // A late reply can still show the running check; retry on the next render.
  if (!focusPending || next.disabled) return;
  focusPending = false;
  if (
    document.hasFocus() &&
    (!document.activeElement || document.activeElement === document.body) &&
    !next.hidden
  )
    next.focus();
}
function verify(): void {
  if (!state) return;
  busy = 'verify';
  render(state);
  void saveChain
    .then(() => action({ kind: 'verify' }, 'Connection not verified'))
    .finally(() => {
      busy = undefined;
      verified = !!state?.providerReady;
      if (state) render(state);
      focusPending = true;
      restoreFocus();
    });
}
function start(): void {
  if (!state || busy) return;
  clearTimeout(saveTimer);
  const value = draft();
  busy = 'start';
  verified = false;
  render(state);
  void saveChain
    .then(() => action({ kind: 'start', ...value }, 'Recording did not start'))
    .finally(() => {
      busy = undefined;
      if (state) render(state);
      focusPending = true;
      restoreFocus();
    });
}
button('session-fix').onclick = () => {
  if (state?.fix === 'microphone') void action({ kind: 'microphone' });
  else if (state?.fix === 'diagnostics') {
    input('session-diagnostics').checked = false;
    start();
  }
};
button('session-cancel').onclick = () => void action({ kind: 'cancel' });
function stop(): void {
  if (!state?.recording || stopping) return;
  const sessionId = state.recording.id;
  stopping = true;
  render(state);
  void action({ kind: 'stop', sessionId }).finally(() => {
    stopping = false;
    if (state) render(state);
  });
}
button('session-stop').onclick = stop;
button('dock-stop').onclick = stop;
for (const id of ['session-hide', 'session-live-hide', 'dock-hide'])
  button(id).onclick = () => {
    save();
    void saveChain.then(() =>
      action({ kind: 'present', presentation: 'hidden' }),
    );
  };
button('session-collapse').onclick = () =>
  void action({ kind: 'present', presentation: 'dock' });
button('session-expand').onclick = () =>
  void action({ kind: 'present', presentation: 'panel' });
button('session-settings').onclick = () => {
  save();
  void saveChain.then(() => action({ kind: 'settings' }));
};
button('workspace').onclick = () => {
  save();
  void saveChain.then(() => action({ kind: 'workspace' }));
};
button('session-review').onclick = () => void action({ kind: 'review' });
button('session-new').onclick = () => void action({ kind: 'new' });
function move(dx: number, dy: number): void {
  pendingMove.dx += dx;
  pendingMove.dy += dy;
  if (moveTimer) return;
  moveTimer = setTimeout(() => {
    moveTimer = undefined;
    const delta = pendingMove;
    pendingMove = { dx: 0, dy: 0 };
    moveChain = moveChain
      .then(async () => {
        await request(
          {
            kind: 'move',
            dx: Math.max(-10000, Math.min(10000, delta.dx)),
            dy: Math.max(-10000, Math.min(10000, delta.dy)),
          },
          false,
        );
      })
      .catch(() =>
        showError('Controls could not be moved. Reopen them from the toolbar.'),
      );
  }, 30);
}
for (const id of ['session-move', 'session-live-move', 'dock-move']) {
  const handle = button(id);
  let pointer: { id: number; x: number; y: number } | undefined;
  handle.addEventListener('pointerdown', (event) => {
    if (!event.isTrusted || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.screenX, y: event.screenY };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', (event) => {
    if (!event.isTrusted || pointer?.id !== event.pointerId) return;
    move(event.screenX - pointer.x, event.screenY - pointer.y);
    pointer = { id: event.pointerId, x: event.screenX, y: event.screenY };
  });
  const release = () => {
    pointer = undefined;
  };
  handle.addEventListener('pointerup', release);
  handle.addEventListener('pointercancel', release);
  handle.addEventListener('lostpointercapture', release);
  handle.addEventListener('keydown', (event) => {
    if (!event.isTrusted) return;
    const step = event.shiftKey ? 40 : 10;
    const delta = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[event.key];
    if (delta) {
      event.preventDefault();
      move(delta[0] ?? 0, delta[1] ?? 0);
      element('move-status', HTMLParagraphElement).textContent =
        'Controls moved. Position stays within the page.';
    } else if (event.key === 'Home') {
      event.preventDefault();
      void action({
        kind: 'present',
        presentation: state?.presentation ?? 'panel',
        position: null,
      });
      element('move-status', HTMLParagraphElement).textContent =
        'Controls returned to the default position.';
    }
  });
}
async function refresh(): Promise<void> {
  if (readPending) return;
  readPending = true;
  try {
    await request({ kind: 'read' });
  } catch (error) {
    showError(
      error instanceof Error
        ? error.message
        : 'Session controls are unavailable. Reopen Annotation Cast from the toolbar.',
    );
  } finally {
    readPending = false;
  }
}
void refresh();
setInterval(() => void refresh(), 1000);
setInterval(timer, 1000);
