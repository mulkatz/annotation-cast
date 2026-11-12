import {
  SessionCommandSchema,
  SessionControlReplySchema,
  type SessionCommand,
  type SessionControlState,
} from './core/session-controls';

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
let busy = false;
let stopping = false;
let readPending = false;
let localError = '';
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let saveChain = Promise.resolve();
let moveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingMove = { dx: 0, dy: 0 };
let moveChain = Promise.resolve();

function showError(message: string, focus = false): void {
  const error = element('session-error', HTMLDivElement);
  error.textContent = message;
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
  element('session-timer', HTMLSpanElement).textContent = value;
  element('dock-timer', HTMLSpanElement).textContent = value;
  button('dock-move').setAttribute(
    'aria-label',
    `Move recording dock ${value}`,
  );
}
function render(next: SessionControlState): void {
  const previous = state;
  state = next;
  if (!initialized) {
    objective.value = next.notes.objective;
    for (const id of ['project', 'environment', 'reference'] as const)
      input(id).value = next.notes[id];
    input('session-diagnostics').checked = next.diagnostics;
    initialized = true;
  }
  const recording = !!next.recording;
  const checking =
    next.phase === 'checking' || next.phase === 'starting' || busy;
  const stopped = next.phase === 'stopped' && !!next.sessionId;
  const dock = recording && next.presentation === 'dock';
  element('session-panel', HTMLElement).hidden = dock;
  element('session-dock', HTMLElement).hidden = !dock;
  element('session-target', HTMLParagraphElement).textContent = next.target;
  element('session-heading', HTMLParagraphElement).textContent = recording
    ? 'RECORDING THIS TAB'
    : stopped
      ? 'SAVED ON THIS DEVICE'
      : 'YOUR NEXT SESSION';
  element('session-setup', HTMLDivElement).hidden = recording || stopped;
  element('session-live', HTMLDivElement).hidden = !recording;
  for (const id of [
    'project',
    'environment',
    'reference',
    'session-diagnostics',
  ])
    input(id).disabled = checking || recording;
  objective.disabled = checking || recording;
  button('session-start').hidden = recording || stopped;
  button('session-start').disabled = checking;
  button('session-start').textContent = checking
    ? 'Checking recording setup…'
    : next.providerReady
      ? 'Start recording'
      : 'Set up connection ↗';
  button('session-stop').hidden = !recording;
  button('session-stop').disabled = stopping;
  button('dock-stop').disabled = stopping;
  button('session-cancel').hidden = !checking || recording;
  button('session-review').hidden = !stopped;
  button('session-new').hidden = !stopped;
  button('session-settings').disabled = checking;
  button('workspace').disabled = checking;
  const media = next.status;
  element('session-capture-status', HTMLParagraphElement).textContent =
    `Microphone: ${media.microphone} · Video: ${media.recording} · Page context: ${media.context} · Diagnostics: ${media.diagnostics}`;
  const warning =
    recording &&
    (media.microphone !== 'recording' ||
      media.recording !== 'recording' ||
      media.context !== 'available' ||
      media.diagnostics === 'disconnected');
  element('dock-status', HTMLParagraphElement).textContent = warning
    ? 'Recording needs attention · open controls'
    : 'Recording · toolbar reopens controls';
  element('session-status', HTMLParagraphElement).textContent = checking
    ? 'Speak now. Checking microphone signal, page access, and local storage…'
    : recording
      ? 'Recording continues when controls are hidden or closed.'
      : stopped
        ? 'Review what will leave your device before starting analysis.'
        : next.providerReady
          ? 'AI connection ready. Local checks run when you start.'
          : 'Connect and verify your own OpenRouter key in Settings. Verification uses paid sample requests.';
  showError(next.error || localError);
  if (previous?.presentation !== next.presentation && document.hasFocus()) {
    if (dock) button('session-expand').focus();
    else if (previous?.presentation === 'dock') button('session-stop').focus();
  }
  timer();
}
async function action(command: SessionCommand['command']): Promise<void> {
  try {
    localError = '';
    showError('');
    await request(command);
  } catch (error) {
    localError =
      error instanceof Error
        ? error.message
        : 'The action failed. Reopen the controls from the extension toolbar.';
    showError(localError, true);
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
button('session-start').onclick = () => {
  if (!state || busy) return;
  if (!state.providerReady) {
    void action({ kind: 'settings' });
    return;
  }
  clearTimeout(saveTimer);
  const value = draft();
  busy = true;
  render(state);
  void saveChain
    .then(() => action({ kind: 'start', ...value }))
    .finally(() => {
      busy = false;
      if (state) render(state);
    });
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
for (const id of ['session-hide', 'dock-hide'])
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
for (const id of ['session-move', 'dock-move']) {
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
        position: { x: 100000, y: 0 },
      });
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
