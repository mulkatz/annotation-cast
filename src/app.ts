import { z } from 'zod';
import {
  MODELS,
  SettingsSchema,
  ShiftTapIntervalSchema,
  send,
  type Session,
  type SessionEvent,
  type Failure,
} from './core/schema';
import {
  deleteSession,
  getEvents,
  getSession,
  listSessions,
  mediaHandle,
  getMedia,
  writeMedia,
} from './core/store';
import { acquireMedia } from './core/media';
import { processSession } from './core/pipeline';
import { exportZip } from './core/export';
import {
  annotateFinding,
  type AnnotationRecord,
} from './core/annotated-evidence';
import { sanitize } from './core/sanitize';
import { checkProvider } from './providers/openrouter';
import { resolveFrameAssociations } from './core/frame-associations';
import { keyFingerprint } from './capture/timeline';
import {
  saveProviderSettings,
  invalidateProviderVerification,
  storeProviderVerification,
  saveMarkerTiming,
  providerConnection,
  ProviderVerificationSchema,
} from './core/provider-readiness';
import { failureDetail, failureAction, OperationError } from './core/failures';
import { sessionLocked } from './core/lock';
import { plainProvenance } from './core/report-render';
import { connectionCopy } from './core/session-controls';
import { openRecordingReview } from './review/recording-review';
import { mountMarkerIllustrations } from './ui/marker-illustration';
import {
  TransferConsent,
  analysisBlocker,
  clock,
  decisionCopy,
  renderTransferMessage,
  renderTransferView,
  transferView,
  type DecisionStep,
} from './review/transfer-view';
import {
  AGENT_PROMPT,
  connectionFailure,
  evidenceLabel,
  exportFileName,
  sessionLabel,
} from './review/session-copy';

function element<T extends HTMLElement>(
  id: string,
  constructor: { new (...args: never[]): T },
): T {
  const value = document.getElementById(id);
  if (!(value instanceof constructor))
    throw new Error(`Missing interface element: ${id}`);
  return value;
}
const button = (id: string) => element(id, HTMLButtonElement);
const input = (id: string) => element(id, HTMLInputElement);
const keyInput = input('key');
mountMarkerIllustrations(document);
element('model-transcription', HTMLElement).textContent = MODELS.transcription;
element('model-analysis', HTMLElement).textContent = MODELS.analysis;
element('agent-prompt', HTMLElement).textContent = AGENT_PROMPT;
const sessionsSelect = element('sessions', HTMLSelectElement);
let requestedSession =
  new URLSearchParams(location.search).get('session') || undefined;
const compact =
  new URLSearchParams(location.search).get('surface') === 'compact';
document.body.classList.toggle('compact', compact);
let busy = true;
function selectView(): void {
  const view = ['record', 'sessions', 'settings'].includes(
    location.hash.slice(1),
  )
    ? location.hash.slice(1)
    : 'record';
  const currentView = document.body.dataset.currentView;
  if (busy && currentView && currentView !== view) {
    history.replaceState(history.state, '', `#${currentView}`);
    return;
  }
  if (currentView && currentView !== view) clearErrors();
  document.body.dataset.currentView = view;
  for (const panel of document.querySelectorAll<HTMLElement>('[data-panel]'))
    panel.hidden = panel.dataset.panel !== view;
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    '[data-view]',
  )) {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  element('view-title', HTMLHeadingElement).textContent =
    view === 'settings'
      ? 'A little setup. A lot less friction.'
      : view === 'sessions'
        ? 'From observation to action.'
        : 'See it. Say it. Capture it.';
  element('view-description', HTMLParagraphElement).textContent =
    view === 'settings'
      ? 'Your AI connection and recording preferences, all in one place.'
      : view === 'sessions'
        ? 'Review the evidence. Pick up where you left off.'
        : 'Your observations, with the evidence to act on them.';
}
// View hashes share names with element IDs (#sessions is also the session select);
// keep the band and navigation in view instead of jumping to that element.
function showViewTop(): void {
  if (['#record', '#sessions', '#settings'].includes(location.hash))
    window.scrollTo({ top: 0, behavior: 'instant' });
}
window.addEventListener('hashchange', () => {
  const previous = document.body.dataset.currentView;
  selectView();
  if (document.body.dataset.currentView !== previous) showViewTop();
});
window.addEventListener('load', showViewTop, { once: true });
selectView();

// Session whose saved events could not be read, so its overview cannot be shown.
let unreadableOverview: string | undefined;
let selected: Session | undefined;
let active: Session | undefined;
let targetTabId: number | undefined;
let providerReady = false;
// Session that another workspace tab is processing right now.
let processingElsewhere: string | undefined;
// Session whose ZIP was just prepared, so its next step is offered.
let exportedSession: string | undefined;
let operationPhase: Failure['phase'] = 'setup';
let checkingRecording = false;
let checkingMicrophonePermission = false;
let startingRequestId: string | undefined;
let detailsSignature = '';
let aborter: AbortController | undefined;
// Set by Cancel only: devices and replies can fail with the same error names.
let userCanceled = false;
window.addEventListener('beforeunload', (event) => {
  if (busy && (operationPhase === 'analysis' || operationPhase === 'export')) {
    event.preventDefault();
    event.returnValue = '';
  }
});
let key = '';
let displayedResults:
  | { sessionId: string; status: Session['status']; hasEvents: boolean }
  | undefined;
let refreshInProgress = false;
let refreshPending = false;
let selectionRevision = 0;
// The overview on screen and the user's explicit consent to it; never persisted.
const consent = new TransferConsent();
const consentBox = input('transfer-consent');
let sessionOptions = '';
let stopping = false;
let recordingReview:
  { id: string; dispose: () => void; scroll: number } | undefined;
const previewUrls = new Map<string, string>();
function notice(message: string, error = false): void {
  if (error) errorShownAt = Date.now();
  const node = element('notice', HTMLDivElement);
  node.textContent = message;
  // `error` is the stable state hook for scripts; the modifier styles it.
  node.classList.toggle('error', error);
  node.classList.toggle('ac-notice--error', error);
}
// When the error on screen appeared; a recording started later has moved past it.
let errorShownAt = 0;
/** Errors belong to the view, session and attempt that caused them. */
function clearErrors(): void {
  element('operation-error', HTMLDivElement).hidden = true;
  element('capture-error', HTMLDivElement).hidden = true;
  if (element('notice', HTMLDivElement).classList.contains('error')) notice('');
}
function progress(message: string): void {
  element('progress', HTMLParagraphElement).textContent = message;
}
function errorMessage(error: unknown): string {
  return error instanceof Error
    ? sanitize(error.message, [key, keyInput.value]).value
    : 'The operation could not be completed.';
}
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // The native error would read like a denied microphone.
    throw new OperationError(
      'clipboard-unavailable',
      'Chrome did not allow access to the clipboard. Click into this page and try again.',
    );
  }
}
interface RunOptions {
  phase?: Failure['phase'];
  /** Session that keeps its own durable failure, shown beside its results. */
  sessionId?: string;
  /** Headline and advice for actions that are not a recording or processing step. */
  explain?: (failure: Failure) => { headline: string; action: string };
  /** Shown instead of an error when the user canceled. */
  canceled?: string;
}
const failed = (headline: string) => () => ({ headline, action: '' });
async function run(
  task: () => Promise<void>,
  { phase = 'setup', sessionId, explain, canceled }: RunOptions = {},
): Promise<void> {
  if (busy) return;
  busy = true;
  const operationStarted = Date.now();
  operationPhase = phase;
  userCanceled = false;
  element('operation-error', HTMLDivElement).hidden = true;
  element('capture-error', HTMLDivElement).hidden = true;
  updateButtons();
  try {
    await task();
  } catch (error) {
    const failure = failureDetail(error, operationPhase, undefined, [
      key,
      keyInput.value,
    ]);
    const latest = sessionId
      ? await getSession(sessionId).catch(() => undefined)
      : undefined;
    const retained = latest?.failures?.at(-1);
    if (canceled && userCanceled) notice(canceled);
    else if (
      retained &&
      retained.occurredAt >= operationStarted &&
      (!(error instanceof OperationError) || retained.code === error.code)
    )
      // The session shows this failure with its details; do not repeat it above.
      notice(`${failureHeadline(retained)}. See the details below.`, true);
    else {
      showOperationFailure(
        failure,
        explain?.(failure) ?? {
          headline: failureHeadline(failure),
          action: failureAction(failure),
        },
      );
    }
  } finally {
    busy = false;
    try {
      await refresh();
    } catch (error) {
      notice(errorMessage(error), true);
    } finally {
      updateButtons();
    }
  }
}
for (const link of document.querySelectorAll<HTMLAnchorElement>(
  '[data-view]',
)) {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    if (busy) return;
    location.hash = link.hash;
    selectView();
  });
}
function chosenSession(): Session | undefined {
  return selected?.id === sessionsSelect.value ? selected : undefined;
}
/** Every analysis precondition except the user's explicit consent. */
function analysisReady(session: Session | undefined): boolean {
  return Boolean(
    session &&
    consent.shows(session.id, key) &&
    session.status !== 'recording' &&
    session.status !== 'complete' &&
    processingElsewhere !== session.id &&
    !active &&
    key &&
    keyInput.value.trim() === key &&
    session.audio.length &&
    session.frames.length &&
    session.failures?.at(-1)?.retryable !== false,
  );
}
function canAnalyze(session: Session | undefined): boolean {
  return analysisReady(session) && !!session && consent.holds(session.id, key);
}
function updateButtons(): void {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    '[data-view]',
  ))
    link.setAttribute('aria-disabled', String(busy));
  const unsavedKey = keyInput.value.trim() !== key;
  const session = chosenSession();
  button('start').disabled =
    busy || !providerReady || unsavedKey || !targetTabId || !!active;
  element('start-label', HTMLSpanElement).textContent = checkingRecording
    ? 'Checking recording setup…'
    : 'Start recording';
  button('readiness').disabled = busy || !!active;
  button('save-key').disabled = busy || !!active;
  button('save-markers').disabled = busy || !!active;
  button('allow-microphone').disabled = busy || !!active;
  button('allow-diagnostics').disabled = busy || !!active;
  input('shift-tap-interval').disabled = busy || !!active;
  keyInput.disabled = busy || !!active;
  button('stop').disabled = !active || stopping;
  button('stop').hidden = !active;
  element('recording-controls', HTMLDivElement).hidden = !active;
  for (const id of ['project', 'environment', 'reference'])
    input(id).disabled = busy || !!active;
  element('objective', HTMLTextAreaElement).disabled = busy || !!active;
  button('start').hidden = !!active;
  const ready = analysisReady(session);
  if (!ready) consent.withdraw();
  const blocker = element('analysis-blocker', HTMLParagraphElement);
  const elsewhere = !!session && processingElsewhere === session.id;
  const blockerText =
    session && !busy && !ready && !elsewhere
      ? (analysisBlocker({
          status: session.status,
          audio: session.audio.length,
          frames: session.frames.length,
          retryable: session.failures?.at(-1)?.retryable !== false,
          key: Boolean(key),
          unsavedKey: keyInput.value.trim() !== key,
          recordingActive: Boolean(active),
          overview: consent.shows(session.id, key)
            ? 'shown'
            : unreadableOverview === session.id
              ? 'unavailable'
              : 'loading',
        }) ?? '')
      : '';
  if (blocker.textContent !== blockerText) blocker.textContent = blockerText;
  blocker.hidden = !blockerText;
  consentBox.checked = consent.given;
  consentBox.disabled = busy || !ready;
  button('analyze').disabled = busy || !canAnalyze(session);
  element('analyze-label', HTMLSpanElement).textContent =
    session?.status === 'failed' || session?.status === 'processing'
      ? 'Retry incomplete steps'
      : 'Start analysis';
  button('export').disabled = busy || session?.status !== 'complete';
  showDecisionStep(
    aborter && operationPhase === 'analysis'
      ? 'analyzing'
      : active || !session
        ? 'review'
        : session.status === 'complete'
          ? session.findings.length
            ? 'complete'
            : session.transcript.length
              ? 'empty'
              : 'silent'
          : elsewhere
            ? 'elsewhere'
            : session.status === 'processing'
              ? 'interrupted'
              : 'review',
  );
  element('handoff', HTMLDivElement).hidden = !(
    session?.status === 'complete' &&
    session.findings.length &&
    exportedSession === session.id
  );
  button('return-to-tab').hidden = !providerReady || !targetTabId || !!active;
  button('review-recording').disabled =
    busy || !session || session.status === 'recording';
  button('copy-diagnostics').disabled = busy || !session;
  button('delete').disabled =
    busy || !session || session.status === 'recording';
  button('cancel').disabled = !aborter;
  button('cancel').hidden = !aborter;
  element('cancel-note', HTMLParagraphElement).hidden = !(
    aborter && operationPhase === 'analysis'
  );
  const settingsLink = element('provider-settings', HTMLAnchorElement);
  if (busy) settingsLink.setAttribute('aria-disabled', 'true');
  else settingsLink.removeAttribute('aria-disabled');
  const cancel = button('cancel');
  const cancelSlot = element(
    checkingMicrophonePermission
      ? 'microphone-cancel-slot'
      : checkingRecording
        ? 'capture-cancel-slot'
        : busy && operationPhase === 'setup' && aborter
          ? 'provider-cancel-slot'
          : 'analysis-actions',
    HTMLDivElement,
  );
  if (cancel.parentElement !== cancelSlot) cancelSlot.append(cancel);
  cancel.textContent = checkingMicrophonePermission
    ? 'Cancel microphone request'
    : checkingRecording
      ? 'Cancel recording setup'
      : busy && operationPhase === 'setup' && aborter
        ? 'Cancel connection check'
        : 'Cancel';
  button('grant').disabled = busy || !targetTabId;
  if (!providerReady && !active)
    button('start').title = 'Verify the AI connection in Settings first.';
  else button('start').title = '';
  sessionsSelect.disabled = busy || !!active;
  input('diagnostics').disabled = busy || !!active;
}
const stackedLayout = matchMedia('(max-width: 850px)');
/**
 * Stacked, a finished session shows the download above a long list of findings.
 * The document order follows, so tab and reading order match what is visible.
 */
function orderSessionColumns(): void {
  const rail = document.querySelector('.decision-rail');
  const main = document.querySelector('.transfer-main');
  const step =
    document.querySelector<HTMLElement>('.sessions-panel')?.dataset.step;
  if (!rail || !main) return;
  const railFirst =
    stackedLayout.matches &&
    (step === 'complete' || step === 'empty' || step === 'silent');
  const [first, second] = railFirst ? [rail, main] : [main, rail];
  if (first.nextElementSibling === second) return;
  // Moving a node drops focus inside it, so move the column without focus.
  if (first.contains(document.activeElement)) first.after(second);
  else second.before(first);
}
stackedLayout.addEventListener('change', orderSessionColumns);
/** Findings lead once they exist; before that the transfer review does. */
function showDecisionStep(step: DecisionStep): void {
  const panel = document.querySelector('.sessions-panel');
  if (!(panel instanceof HTMLElement) || panel.dataset.step === step) return;
  // Hiding the focused Start or Cancel button must not drop keyboard focus.
  const hadFocus =
    document.activeElement === button('analyze') ||
    document.activeElement === button('cancel');
  panel.dataset.step = step;
  const undecided = step === 'review' || step === 'interrupted';
  const copy = decisionCopy(step);
  element('decision-eyebrow', HTMLParagraphElement).textContent = copy.eyebrow;
  element('decision-title', HTMLHeadingElement).textContent = copy.title;
  element('decision-text', HTMLParagraphElement).textContent = copy.text;
  for (const node of panel.querySelectorAll<HTMLElement>('.decision-before'))
    node.hidden = !undecided;
  button('analyze').hidden = !undecided;
  // The download is the main action of a finished session.
  const complete = step === 'complete' || step === 'empty' || step === 'silent';
  button('export').className = complete
    ? 'ac-primary ac-primary--large'
    : 'ac-secondary';
  element('export-face', HTMLSpanElement).className = complete ? 'ac-face' : '';
  const record = element('transfer-record', HTMLDetailsElement);
  record.open = !complete;
  const summary = record.querySelector('summary');
  if (summary) summary.hidden = !complete;
  orderSessionColumns();
  if (hadFocus) element('decision-title', HTMLHeadingElement).focus();
}
async function saveKey(): Promise<void> {
  await requireIdleSettings();
  const candidate = keyInput.value.trim();
  if (!candidate) throw new Error('Enter an OpenRouter API key.');
  const settings = SettingsSchema.parse({
    key: candidate,
    diagnostics: input('diagnostics').checked,
    shiftTapIntervalMs: markerInterval(),
  });
  await chrome.storage.local.setAccessLevel({
    accessLevel: 'TRUSTED_CONTEXTS',
  });
  await saveProviderSettings(settings);
  if (candidate !== key) {
    await chrome.storage.session.remove('readiness');
    providerReady = false;
  }
  key = candidate;
  keyInput.value = candidate;
  await refreshProviderStatus();
}
async function refreshProviderStatus(): Promise<void> {
  const { providerVerification: receipt } = await chrome.storage.local.get(
    'providerVerification',
  );
  const connection = providerConnection(
    receipt,
    key ? await keyFingerprint(key) : undefined,
  );
  providerReady = connection === 'ready';
  const setup = connectionCopy(connection);
  const parsed = ProviderVerificationSchema.safeParse(receipt);
  element('setup-needed', HTMLDivElement).hidden = providerReady;
  if (setup) {
    element('setup-needed-text', HTMLSpanElement).textContent =
      `${setup.title}. ${setup.text}`;
    element('setup-needed-link', HTMLAnchorElement).textContent = setup.button;
  }
  element('provider-status', HTMLParagraphElement).textContent =
    providerReady && parsed.success
      ? `Connection verified ${new Date(parsed.data.checkedAt).toLocaleString()}. Reused for 24 hours; no API check for each recording.`
      : 'Verify the AI connection. A successful check is reused for 24 hours; sample requests may incur a small API charge.';
  document
    .querySelector('.connection-status')
    ?.classList.toggle('verified', providerReady);
  button('readiness').textContent = providerReady
    ? 'Recheck connection · API charges'
    : 'Verify connection · API charges';
  element('key-state', HTMLParagraphElement).textContent =
    keyInput.value.trim() !== key
      ? 'Unsaved key change. Save it before recording or retrying analysis.'
      : key
        ? 'Key saved on this device.'
        : 'Your key stays in this extension.';
}
function showOperationFailure(
  failure: Failure,
  { headline, action }: { headline: string; action: string },
): void {
  // One message: the general notice makes room and only keeps its error state.
  notice('', true);
  const node = element('operation-error', HTMLDivElement);
  node.hidden = false;
  node.textContent = `${headline}. ${failure.message} ${action}`.trim();
  node.scrollIntoView({ block: 'center' });
}
function failureHeadline(failure: Failure): string {
  return {
    setup: 'Recording setup did not complete',
    capture: 'Recording was interrupted',
    finalization: 'Recording could not be finalized',
    transcription: 'Transcription paused',
    analysis: 'Analysis paused',
    validation: 'Session could not be prepared',
    export: 'ZIP export did not complete',
  }[failure.phase];
}
function markerInterval(): number {
  const value = ShiftTapIntervalSchema.safeParse(
    input('shift-tap-interval').valueAsNumber,
  );
  if (!value.success)
    throw new Error(
      'Set the maximum tap interval to a whole number from 100 to 350 ms.',
    );
  return value.data;
}
async function saveMarkerSettings(): Promise<void> {
  await requireIdleSettings();
  const interval = markerInterval();
  await saveMarkerTiming(interval);
}
async function requireIdleSettings(): Promise<void> {
  if ((await chrome.storage.session.get('activeSession')).activeSession)
    throw new Error('Stop recording before changing setup or marker timing.');
}
async function checkMicrophone(signal: AbortSignal): Promise<void> {
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  try {
    stream = await acquireMedia(
      {
        audio: true,
        video: false,
      },
      signal,
    );
    context = new AudioContext();
    await context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    let peak = 0;
    element('mic-status', HTMLSpanElement).textContent = 'Speak now…';
    notice('Speak into your microphone while its level is checked.');
    const until = performance.now() + 3500;
    while (performance.now() < until) {
      signal.throwIfAborted();
      analyser.getFloatTimeDomainData(data);
      const level = Math.sqrt(
        data.reduce((sum, sample) => sum + sample * sample, 0) / data.length,
      );
      peak = Math.max(peak, level);
      element('mic-level', HTMLMeterElement).value = Math.min(1, level * 8);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    if (peak < 0.003)
      throw new Error(
        'Microphone signal was too quiet. Check your input device, speak, and select Start recording again.',
      );
    element('mic-status', HTMLSpanElement).textContent = 'Signal detected';
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
    await context?.close();
  }
}
function passed(index: number): void {
  const check = document.querySelectorAll('#checks li')[index];
  check?.classList.add('passed');
  if (check instanceof HTMLElement) check.dataset.state = 'Passed';
  if (check)
    check.setAttribute('aria-label', `${check.textContent?.trim()}: passed`);
}
async function readiness(): Promise<void> {
  operationPhase = 'setup';
  const controller = new AbortController();
  aborter = controller;
  updateButtons();
  try {
    await saveKey();
    const testedFingerprint = await keyFingerprint(key);
    await invalidateProviderVerification(testedFingerprint);
    providerReady = false;
    await refreshProviderStatus();
    notice(
      'Verifying timestamped transcription and image analysis using bundled samples…',
    );
    await checkProvider(key, controller.signal);
    controller.signal.throwIfAborted();
    if (!(await storeProviderVerification(testedFingerprint)))
      throw new OperationError(
        'settings-changed',
        'The API key changed in another control page. Reopen AI connection before verifying again.',
      );
    await refreshProviderStatus();
    element('connection-settings', HTMLDetailsElement).open = false;
    notice(
      'AI connection verified. Go back to your app and select Start recording.',
    );
  } finally {
    aborter = undefined;
    await refreshProviderStatus();
  }
}
async function checkRecordingSetup(signal: AbortSignal): Promise<void> {
  await chrome.storage.session.remove('readiness');
  if (!providerReady)
    throw new Error('Verify the AI connection before recording.');
  if (keyInput.value.trim() !== key)
    throw new Error('Save the changed key before recording.');
  for (const node of document.querySelectorAll('#checks li')) {
    node.classList.remove('passed');
    node.classList.remove('failed');
    if (node instanceof HTMLElement) node.dataset.state = 'Waiting';
    node.setAttribute('aria-label', `${node.textContent?.trim()}: not checked`);
  }
  if (!targetTabId)
    throw new Error(
      'Select the web app with the Annotation Cast toolbar button first.',
    );
  if (
    input('diagnostics').checked &&
    !(await chrome.permissions.request({ permissions: ['debugger'] }))
  )
    throw new Error(
      'Diagnostics permission was declined. Disable diagnostics or allow access.',
    );
  signal.throwIfAborted();
  notice('Checking microphone, selected tab, and local storage…');
  element('recording-checks', HTMLDetailsElement).open = true;
  try {
    await checkMicrophone(signal);
    passed(0);
    signal.throwIfAborted();
    await send({ target: 'background', type: 'check-tab' });
    if (input('diagnostics').checked)
      await send({ target: 'background', type: 'check-diagnostics' });
    passed(1);
    const estimate = await navigator.storage.estimate();
    if ((estimate.quota ?? 0) - (estimate.usage ?? 0) < 1.5 * 1024 ** 3)
      throw new Error(
        'At least 1.5 GB of free extension storage is required. Free space before recording.',
      );
    await navigator.storage.persist();
    signal.throwIfAborted();
    const probeDirectory = `readiness-${crypto.randomUUID()}`;
    const probePath = `${probeDirectory}/check.txt`;
    try {
      await writeMedia(probePath, new Blob(['synthetic readiness']));
      const handle = await mediaHandle(probePath);
      if ((await (await handle.getFile()).text()) !== 'synthetic readiness')
        throw new Error('Local storage write verification failed.');
    } finally {
      await (
        await navigator.storage.getDirectory()
      )
        .removeEntry(probeDirectory, { recursive: true })
        .catch(() => undefined);
    }
    passed(2);
    signal.throwIfAborted();
    await chrome.storage.session.set({
      readiness: {
        checkedAt: Date.now(),
        tabId: targetTabId,
        keyFingerprint: await keyFingerprint(key),
      },
    });
  } catch (error) {
    const check = [...document.querySelectorAll('#checks li')].find(
      (node) => !node.classList.contains('passed'),
    );
    if (check) {
      check.classList.add('failed');
      if (check instanceof HTMLElement)
        check.dataset.state = signal.aborted ? 'Canceled' : 'Failed';
      check.setAttribute(
        'aria-label',
        `${check.textContent?.trim()}: ${signal.aborted ? 'canceled' : 'failed'}`,
      );
    }
    throw error;
  }
}
async function refresh(): Promise<void> {
  if (refreshInProgress) {
    refreshPending = true;
    return;
  }
  refreshInProgress = true;
  try {
    const previousActive = active?.id;
    const sessions = await listSessions();
    const runtimeState = await chrome.storage.session.get('activeSession');
    const runtimeActive = z
      .object({ id: z.string(), tabId: z.number() })
      .safeParse(runtimeState.activeSession);
    active = runtimeActive.success
      ? sessions.find((session) => session.id === runtimeActive.data.id)
      : undefined;
    if (
      active &&
      active.id !== previousActive &&
      errorShownAt &&
      active.startedAt > errorShownAt
    )
      clearErrors();
    // Storage can stay readable after a quota failure prevents final status writes.
    // A stale durable recording must remain deletable once the runtime has released it.
    for (const session of sessions)
      if (session.status === 'recording' && session.id !== active?.id) {
        session.status = 'interrupted';
        session.error =
          'Capture is no longer active. Retained evidence may be incomplete; retry analysis if usable or delete this session.';
      }
    const prior =
      requestedSession ??
      (active && active.id !== previousActive
        ? active.id
        : sessionsSelect.value || selected?.id);
    const options = sessions.map((session) => ({
      id: session.id,
      label: sessionLabel(session, [key]),
    }));
    const signature = JSON.stringify(options);
    if (signature !== sessionOptions) {
      sessionsSelect.replaceChildren();
      if (!options.length)
        sessionsSelect.add(new Option('No sessions yet', ''));
      for (const option of options)
        sessionsSelect.add(new Option(option.label, option.id));
      sessionOptions = signature;
    }
    if (prior && sessions.some((session) => session.id === prior)) {
      sessionsSelect.value = prior;
      requestedSession = undefined;
    } else if (requestedSession) {
      sessionsSelect.value = '';
      notice(
        'The requested session is unavailable. Choose a saved session explicitly.',
        true,
      );
    }
    const next = sessions.find(
      (session) => session.id === sessionsSelect.value,
    );
    if (selected?.id !== next?.id)
      resetSessionPresentation(Boolean(next && !active));
    selected = next;
    processingElsewhere =
      next?.status === 'processing' && !busy && (await sessionLocked(next.id))
        ? next.id
        : undefined;
    if (recordingReview && recordingReview.id !== selected?.id)
      closeRecordingReview();
    if (active) targetTabId = active.tabId;
    if (targetTabId) {
      const tab = await chrome.tabs.get(targetTabId).catch(() => undefined);
      element('target', HTMLParagraphElement).textContent = tab
        ? `Selected tab: ${sanitize(tab.url ?? tab.title ?? 'Web app', [key]).value}`
        : 'Selected tab is closed. Select another using the toolbar.';
    }
    const recordingState = element('record-state', HTMLSpanElement);
    recordingState.textContent = active ? 'RECORDING' : 'IDLE';
    recordingState.classList.toggle('live', !!active);
    const duration = active
      ? Math.max(0, Date.now() - active.startedAt)
      : (selected?.duration ?? 0);
    element('timer', HTMLDivElement).textContent = `${Math.floor(
      duration / 60000,
    )
      .toString()
      .padStart(2, '0')}:${Math.floor((duration / 1000) % 60)
      .toString()
      .padStart(2, '0')}`;
    if (active) {
      const state = await chrome.storage.session.get([
        'captureStatus',
        'diagnosticsStatus',
        'contextStatus',
      ]);
      const capture = z
        .object({ microphone: z.string(), recording: z.string() })
        .safeParse(state.captureStatus);
      const diagnostics =
        typeof state.diagnosticsStatus === 'string'
          ? state.diagnosticsStatus
          : 'unknown';
      const context =
        typeof state.contextStatus === 'string'
          ? state.contextStatus
          : 'unknown';
      element('capture-status', HTMLParagraphElement).textContent =
        `Video: ${capture.success ? capture.data.recording : 'unknown'} · Microphone: ${capture.success ? capture.data.microphone : 'unknown'} · Diagnostics: ${diagnostics} · Page context: ${context}`;
    } else {
      const usable =
        selected && selected.audio.length > 0 && selected.frames.length > 0;
      const partial =
        selected?.failures?.some((failure) =>
          ['setup', 'capture', 'finalization'].includes(failure.phase),
        ) || selected?.status === 'interrupted';
      element('capture-status', HTMLParagraphElement).textContent = selected
        ? usable
          ? `${partial ? 'Partial recording retained' : 'Recording saved locally'}. ${selected.status === 'failed' || selected.status === 'processing' ? 'Processing is incomplete; see Sessions.' : 'Ready for review in Sessions.'}`
          : 'No usable recording was saved. See the session details below.'
        : 'Recording continues when this control page is closed.';
      recordingState.textContent = usable
        ? partial
          ? 'PARTIAL'
          : 'SAVED'
        : 'IDLE';
    }
    const session = chosenSession();
    renderSessionDetails(session);
    if (active) {
      showTransferMessage(
        'Recording in progress. Stop recording to review the transfer overview.',
      );
    } else if (session && !busy && !recordingReview) {
      const revision = selectionRevision;
      const events = await getEvents(session.id).catch(() => undefined);
      if (!isCurrentSelection(session.id, revision)) return;
      showTransferOverview(session, events);
      updateButtons();
      if (
        displayedResults?.sessionId !== session.id ||
        displayedResults.status !== session.status ||
        displayedResults.hasEvents !== Boolean(events)
      )
        await renderResults(session, events, revision);
    }
  } finally {
    refreshInProgress = false;
    updateButtons();
    if (refreshPending) {
      refreshPending = false;
      void refresh().catch((error: unknown) =>
        notice(errorMessage(error), true),
      );
    }
  }
}
function isCurrentSelection(id: string, revision: number): boolean {
  return revision === selectionRevision && chosenSession()?.id === id;
}
function showTransferMessage(message: string, unreadable?: string): void {
  unreadableOverview = unreadable;
  consent.show(undefined);
  renderTransferMessage(element('transfer', HTMLDivElement), message);
}
function showTransferOverview(
  session: Session,
  events: SessionEvent[] | undefined,
): void {
  const presentation = transferView(session, events, key);
  if (presentation.kind === 'unavailable') {
    showTransferMessage(presentation.message, session.id);
    return;
  }
  unreadableOverview = undefined;
  // Re-render only when the content changes, so open disclosures and focus survive polling.
  if (consent.show({ sessionId: session.id, key, view: presentation.view }))
    renderTransferView(element('transfer', HTMLDivElement), presentation.view);
}
function resetSessionPresentation(loading: boolean): void {
  showTransferMessage(
    loading
      ? 'Loading the selected session’s transfer overview…'
      : 'Stop a recording to review its transfer overview.',
  );
  clearResults();
  renderSessionDetails(undefined);
}
function renderSessionDetails(session: Session | undefined): void {
  const signature = session ? JSON.stringify(session) : '';
  if (signature === detailsSignature) return;
  detailsSignature = signature;
  const panel = element('session-error', HTMLDivElement);
  const summary = element('session-summary', HTMLParagraphElement);
  const history = element('failure-history', HTMLOListElement);
  history.replaceChildren();
  panel.hidden = true;
  if (!session) {
    summary.textContent = 'Choose a session to inspect its processing status.';
    return;
  }
  const failures = sanitize(session.failures ?? [], [key]).value;
  const last = failures.at(-1);
  const state = `${session.completedSegments.length}/${session.audio.length} audio segments transcribed · ${session.completedBatches.length}/${Math.max(1, Math.ceil(session.duration / 120000))} evidence batches analyzed · ${session.frames.length} frames retained.`;
  summary.textContent = `Session ${session.id} · ${session.status}. ${state}`;
  const missingMedia =
    session.status !== 'recording' &&
    (!session.audio.length || !session.frames.length);
  if (
    session.error ||
    session.status === 'failed' ||
    session.status === 'interrupted' ||
    missingMedia
  ) {
    panel.hidden = false;
    const headline = document.createElement('strong');
    const detail = document.createElement('p');
    if (missingMedia) {
      headline.textContent = 'No usable evidence';
      detail.textContent =
        'No usable audio or video evidence was saved. Analysis cannot recover missing media. Keep the retained session for diagnosis and start a new recording.';
    } else {
      headline.textContent = last
        ? failureHeadline(last)
        : 'Session needs attention';
      detail.textContent = `${sanitize(session.error || 'The session did not complete. Inspect its details below.', [key]).value} ${last ? failureAction(last) : 'Retained evidence remains local. Inspect the saved media and processing status below.'}`;
    }
    panel.replaceChildren(headline, detail);
    element('session-details', HTMLDetailsElement).open = true;
  }
  for (const failure of failures.slice().reverse()) {
    const item = document.createElement('li');
    item.textContent = `${new Date(failure.occurredAt).toLocaleString()} · ${failure.phase}${failure.stepId ? ` / ${failure.stepId}` : ''} · ${failure.code}${failure.httpStatus ? ` / HTTP ${failure.httpStatus}` : ''}: ${failure.message} ${failureAction(failure)}`;
    history.append(item);
  }
  if (!failures.length && session.error) {
    const item = document.createElement('li');
    item.textContent =
      'This older session has no detailed failure history. Its retained error is shown above.';
    history.append(item);
  }
}
function disclosure(label: string, ...content: HTMLElement[]): HTMLElement {
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = label;
  details.append(summary, ...content);
  return details;
}
function clearResults(): void {
  displayedResults = undefined;
  element('results', HTMLDivElement).replaceChildren();
  for (const url of previewUrls.values()) URL.revokeObjectURL(url);
  previewUrls.clear();
}
async function renderResults(
  session: Session,
  storedEvents: SessionEvent[] | undefined,
  revision: number,
): Promise<void> {
  clearResults();
  const rendered = {
    sessionId: session.id,
    status: session.status,
    hasEvents: Boolean(storedEvents),
  };
  const results = element('results', HTMLDivElement);
  if (session.status !== 'complete') {
    displayedResults = rendered;
    return;
  }
  const events = sanitize(storedEvents ?? [], [key]).value;
  // Frames shared by several findings are decoded and drawn once per render.
  const annotationCache = new Map<string, AnnotationRecord>();
  if (!session.findings.length) {
    const p = document.createElement('p');
    p.textContent = session.transcript.length
      ? 'No findings generated. This does not establish that the app has no issues.'
      : 'No speech was recognized in this recording, so there was nothing to turn into findings.';
    results.append(p);
  }
  if (session.findings.length) {
    const heading = document.createElement('h2');
    heading.textContent = `${session.findings.length} ${session.findings.length === 1 ? 'finding' : 'findings'}`;
    results.append(heading);
  }
  for (const [index, issue] of sanitize(session.findings, [
    key,
  ]).value.entries()) {
    const article = document.createElement('article');
    const line = (text: string, className = '') => {
      const p = document.createElement('p');
      if (className) p.className = className;
      p.textContent = text;
      article.append(p);
    };
    const title = document.createElement('h3');
    title.textContent = `#${index + 1} ${issue.title}`;
    article.append(title);
    line(
      `${clock(issue.start)}–${clock(issue.end)} · ${evidenceLabel[issue.association]}${issue.page ? ` · ${issue.page}` : ''}`,
      'muted',
    );
    for (const quoteId of issue.quoteIds) {
      const quote = session.transcript.find((item) => item.id === quoteId);
      if (!quote) continue;
      const statement = document.createElement('blockquote');
      statement.textContent = quote.text;
      article.append(statement);
    }
    line(`AI summary, unreviewed: ${issue.description}`);
    for (const hypothesis of issue.hypotheses)
      line(`Possible cause, AI hypothesis, unverified: ${hypothesis}`);
    if (issue.expectedBehavior)
      line(`Expected behavior: ${issue.expectedBehavior}`);
    if (issue.reproduction.length) {
      const list = document.createElement('ol');
      for (const step of issue.reproduction) {
        const item = document.createElement('li');
        item.textContent = step;
        list.append(item);
      }
      article.append(list);
    }
    const imageEvidence = resolveFrameAssociations(
      issue,
      session.frames,
      events,
    );
    const shown = imageEvidence.slice(0, 6);
    const annotations = await annotateFinding(
      issue,
      shown,
      events,
      (frame) => getMedia(`${session.id}/${frame.path}`),
      annotationCache,
    );
    if (!isCurrentSelection(session.id, revision)) return;
    const figures: { figure: HTMLElement; marked: boolean }[] = [];
    for (const { frame, provenance } of shown) {
      const drawn = annotations.find(
        (record) => record.frameId === frame.id && record.annotated,
      );
      const annotatedKey = drawn ? `${frame.id}\n${drawn.markerId}` : '';
      if (drawn?.annotated && !previewUrls.has(annotatedKey))
        previewUrls.set(annotatedKey, URL.createObjectURL(drawn.annotated));
      const annotatedUrl = previewUrls.get(annotatedKey);
      let url = previewUrls.get(frame.id);
      if (!url) {
        const file = await getMedia(`${session.id}/${frame.path}`).catch(
          () => undefined,
        );
        if (!isCurrentSelection(session.id, revision)) return;
        if (file?.size) {
          url = URL.createObjectURL(file);
          previewUrls.set(frame.id, url);
        }
      }
      const figure = document.createElement('figure');
      const caption = document.createElement('figcaption');
      caption.className = 'muted';
      const skipped = annotations.find(
        (record) =>
          record.frameId === frame.id && record.plan.status === 'skipped',
      );
      caption.textContent = `${clock(frame.time)} · ${plainProvenance[provenance]}${annotatedUrl ? ' · Red = the area you marked' : ''}${!annotatedUrl && skipped?.plan.status === 'skipped' ? ` · Marker not drawn: ${skipped.plan.reason}` : ''}${url ? '' : ' · Image unavailable'}`;
      const shownUrl = annotatedUrl ?? url;
      if (shownUrl) {
        const image = document.createElement('img');
        image.alt = annotatedUrl
          ? `Screenshot at ${clock(frame.time)} with your marker in red`
          : `Screenshot at ${clock(frame.time)}`;
        image.loading = 'lazy';
        image.src = shownUrl;
        const link = document.createElement('a');
        link.href = shownUrl;
        link.target = '_blank';
        link.rel = 'noopener';
        link.append(image);
        figure.append(link);
      }
      figure.append(caption);
      if (annotatedUrl && url) {
        const original = document.createElement('a');
        original.href = url;
        original.target = '_blank';
        original.rel = 'noopener';
        original.className = 'muted';
        original.textContent = 'Open original screenshot';
        figure.append(original);
      }
      figures.push({ figure, marked: !!annotatedUrl });
    }
    // Marked screenshots lead; the rest stays one click away, as in report.html.
    const [first, ...more] = [
      ...figures.filter((item) => item.marked),
      ...figures.filter((item) => !item.marked),
    ].map((item) => item.figure);
    if (first) article.append(first);
    if (more.length)
      article.append(disclosure(`More screenshots (${more.length})`, ...more));
    const ids = document.createElement('p');
    ids.className = 'muted';
    ids.textContent = `Finding: ${issue.id} · Cited evidence: ${issue.evidenceIds.join(', ') || 'none'} · Screenshots shown: ${shown.map(({ frame }) => frame.id).join(', ') || 'none'}`;
    article.append(disclosure('IDs used in report.md', ids));
    results.append(article);
  }
  displayedResults = rendered;
}
function closeRecordingReview(restoreFocus = false): void {
  if (!recordingReview) return;
  const { dispose, scroll } = recordingReview;
  recordingReview = undefined;
  dispose();
  element('recording-review', HTMLElement).hidden = true;
  element('session-results', HTMLElement).hidden = false;
  element('app-header', HTMLElement).hidden = false;
  // Another view does not share the sessions view's reading position.
  window.scrollTo({
    top: location.hash === '#sessions' ? scroll : 0,
    behavior: 'instant',
  });
  if (restoreFocus) button('review-recording').focus({ preventScroll: true });
}
button('review-recording').onclick = () => {
  const session = chosenSession();
  if (busy || !session || session.status === 'recording' || recordingReview)
    return;
  const host = element('recording-review', HTMLElement);
  const scroll = window.scrollY;
  host.hidden = false;
  element('session-results', HTMLElement).hidden = true;
  element('app-header', HTMLElement).hidden = true;
  window.scrollTo({ top: 0, behavior: 'instant' });
  recordingReview = {
    id: session.id,
    scroll,
    dispose: openRecordingReview(host, session, [key, keyInput.value], () => {
      closeRecordingReview(true);
      void refresh().catch((error: unknown) =>
        notice(errorMessage(error), true),
      );
    }),
  };
};
window.addEventListener('pagehide', () => closeRecordingReview());
// Browser history can leave the sessions view while the header is hidden.
window.addEventListener('hashchange', () => {
  if (location.hash === '#sessions' || !recordingReview) return;
  closeRecordingReview();
  void refresh().catch((error: unknown) => notice(errorMessage(error), true));
});
button('save-key').onclick = () =>
  void run(
    async () => {
      await saveKey();
      notice(
        providerReady
          ? 'Key saved. The verified connection is still valid.'
          : 'Key saved. Verify the AI connection once before recording.',
      );
    },
    { explain: failed('The key was not saved') },
  );
button('save-markers').onclick = () =>
  void run(
    async () => {
      await saveMarkerSettings();
      notice('Marker timing saved for the next recording.');
    },
    { explain: failed('Marker timing was not saved') },
  );
keyInput.oninput = () => {
  element('key-state', HTMLParagraphElement).textContent =
    keyInput.value.trim() !== key
      ? 'Unsaved key change. Save it before recording or retrying analysis.'
      : 'Key saved on this device.';
  updateButtons();
};
input('diagnostics').onchange = updateButtons;
consentBox.onchange = () => {
  if (consentBox.checked) consent.give();
  else consent.withdraw();
  updateButtons();
};
button('readiness').onclick = () =>
  void run(readiness, {
    explain: connectionFailure,
    canceled:
      'Connection check canceled. Verify the connection before you record.',
  });
button('allow-microphone').onclick = () =>
  void run(
    async () => {
      await requireIdleSettings();
      checkingMicrophonePermission = true;
      aborter = new AbortController();
      updateButtons();
      notice(
        'Allow microphone access in the browser prompt. No recording is saved or sent.',
      );
      try {
        const stream = await acquireMedia(
          { audio: true, video: false },
          aborter.signal,
        );
        stream.getTracks().forEach((track) => track.stop());
        element(
          'microphone-permission-status',
          HTMLParagraphElement,
        ).textContent =
          'Microphone access allowed. Return to your page and reopen Annotation Cast to record.';
        notice(
          'Microphone access allowed. Return to the floating session panel to start recording.',
        );
      } finally {
        checkingMicrophonePermission = false;
        aborter = undefined;
      }
    },
    {
      explain: failed('Microphone access was not confirmed'),
      canceled: 'Microphone request canceled.',
    },
  );
button('allow-diagnostics').onclick = () =>
  void run(
    async () => {
      await requireIdleSettings();
      if (!(await chrome.permissions.request({ permissions: ['debugger'] })))
        throw new Error(
          'Diagnostics permission was declined. Keep diagnostics off or allow access.',
        );
      notice(
        'Optional diagnostics permission allowed. Turn on “Record console messages and network requests” before you record.',
      );
    },
    { explain: failed('Diagnostics are not available') },
  );
button('start').onclick = () =>
  void run(
    async () => {
      operationPhase = 'setup';
      checkingRecording = true;
      startingRequestId = crypto.randomUUID();
      aborter = new AbortController();
      updateButtons();
      try {
        await checkRecordingSetup(aborter.signal);
        aborter.signal.throwIfAborted();
        await send({
          target: 'background',
          type: 'start',
          requestId: startingRequestId,
          notes: {
            project: input('project').value,
            objective: element('objective', HTMLTextAreaElement).value,
            environment: input('environment').value,
            reference: input('reference').value,
          },
          diagnostics: input('diagnostics').checked,
        });
        element('recording-checks', HTMLDetailsElement).open = false;
        notice(
          'Recording. Return to your selected tab to narrate and mark observations.',
        );
      } finally {
        checkingRecording = false;
        startingRequestId = undefined;
        aborter = undefined;
      }
    },
    {
      canceled:
        'Recording setup canceled. No recording is running; anything already captured is kept in Sessions.',
    },
  );
button('stop').onclick = () => {
  if (stopping) return;
  stopping = true;
  updateButtons();
  void (async () => {
    try {
      await send({ target: 'background', type: 'stop' });
      location.hash = 'sessions';
      notice(
        'Recording saved locally. Review the transfer overview before starting analysis.',
      );
    } catch (error) {
      notice(errorMessage(error), true);
    } finally {
      stopping = false;
      try {
        await refresh();
      } catch (error) {
        notice(errorMessage(error), true);
      }
      updateButtons();
    }
  })();
};
button('grant').onclick = () =>
  void run(
    async () => {
      if (!targetTabId) throw new Error('No target tab selected.');
      const tab = await chrome.tabs.get(targetTabId);
      if (!tab.url)
        throw new Error(
          'Return to the recorded tab and click Annotation Cast in the toolbar to restore page access.',
        );
      const url = new URL(tab.url);
      if (!['http:', 'https:'].includes(url.protocol))
        throw new Error(
          'Only ordinary HTTP and HTTPS pages support page context.',
        );
      if (!(await chrome.permissions.request({ origins: [`${url.origin}/*`] })))
        throw new Error(
          'Page access was declined. Video continues with a context gap.',
        );
      await send({ target: 'background', type: 'grant-context' });
      notice('Page access restored for this origin.');
    },
    { explain: failed('Page access was not restored') },
  );
element('provider-settings', HTMLAnchorElement).onclick = (event) => {
  // Analysis and export pin the workspace to this view until they finish.
  if (busy) event.preventDefault();
};
button('analyze').onclick = () => {
  const session = chosenSession();
  if (!session || !canAnalyze(session)) return;
  const providerKey = key;
  // Consent covers one start; a retry needs a fresh, deliberate confirmation.
  consent.withdraw();
  void run(
    async () => {
      notice('Analyzing the saved session. Completed steps will be reused.');
      aborter = new AbortController();
      updateButtons();
      try {
        await processSession(session.id, providerKey, aborter.signal, progress);
        notice(
          'Analysis complete. Review the findings and download the evidence ZIP.',
        );
      } catch (error) {
        if (
          [
            'provider-auth',
            'provider-access',
            'provider-compatibility',
          ].includes(error instanceof OperationError ? error.code : '')
        ) {
          await invalidateProviderVerification(
            await keyFingerprint(providerKey),
          );
          await refreshProviderStatus();
        }
        throw error;
      } finally {
        aborter = undefined;
      }
    },
    { phase: 'analysis', sessionId: session.id },
  );
};
button('cancel').onclick = () => {
  userCanceled = true;
  aborter?.abort();
  if (checkingRecording && startingRequestId)
    void send({
      target: 'background',
      type: 'cancel-start',
      requestId: startingRequestId,
    }).catch((error: unknown) => notice(errorMessage(error), true));
};
button('return-to-tab').onclick = () => {
  if (!targetTabId) return;
  void chrome.tabs
    .update(targetTabId, { active: true })
    .then(async (tab) => {
      if (tab) await chrome.windows.update(tab.windowId, { focused: true });
    })
    .catch(() =>
      notice(
        'The tab of your app is closed. Open it and select the Annotation Cast toolbar button.',
        true,
      ),
    );
};
button('export').onclick = () => {
  const session = chosenSession();
  if (session?.status !== 'complete') return;
  const providerKey = key;
  void run(
    async () => {
      const current = await getSession(session.id);
      const file = await exportZip(current, providerKey, progress);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = exportFileName(current, [providerKey]);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      exportedSession = session.id;
      progress('ZIP prepared. Check your browser downloads.');
    },
    { phase: 'export', sessionId: session.id },
  );
};
button('delete').onclick = () => {
  const session = chosenSession();
  if (!session || session.status === 'recording') return;
  void run(
    async () => {
      if (
        !confirm(
          `Delete “${sessionLabel(session, [key])}” permanently? This removes the recording, screenshots, and analysis from this device.`,
        )
      )
        return;
      await deleteSession(session.id);
      if (selected?.id === session.id) {
        selected = undefined;
        resetSessionPresentation(Boolean(sessionsSelect.value));
      }
      progress('Local session deleted.');
      notice('Local session deleted.');
    },
    { explain: failed('The session was not deleted') },
  );
};
button('copy-prompt').onclick = () =>
  void run(
    async () => {
      await copyText(AGENT_PROMPT);
      notice('Prompt copied. Paste it into your coding agent.');
    },
    { explain: failed('The prompt was not copied') },
  );
button('refresh').onclick = () =>
  void refresh().catch((error: unknown) => notice(errorMessage(error), true));
button('copy-diagnostics').onclick = () => {
  const session = chosenSession();
  if (!session) return;
  void run(
    async () => {
      const summary = {
        formatVersion: 1,
        extensionVersion: chrome.runtime.getManifest().version,
        sessionStatus: session.status,
        durationMs: session.duration,
        counts: {
          audioSegments: session.audio.length,
          transcribedSegments: session.completedSegments.length,
          frames: session.frames.length,
          completedAnalysisBatches: session.completedBatches.length,
        },
        legacyErrorPresent: !!session.error && !session.failures?.length,
        failures: (session.failures ?? []).map(
          ({ phase, code, retryable, occurredAt, stepId, httpStatus }) => ({
            phase,
            code,
            retryable,
            occurredAt,
            stepId,
            httpStatus,
          }),
        ),
      };
      await copyText(JSON.stringify(summary, null, 2));
      notice(
        'Diagnostic summary copied. It contains error codes and processing counts, not session content.',
      );
    },
    { explain: failed('The diagnostic summary was not copied') },
  );
};
sessionsSelect.onchange = () => {
  requestedSession = undefined;
  clearErrors();
  closeRecordingReview();
  selectionRevision++;
  resetSessionPresentation(Boolean(sessionsSelect.value));
  updateButtons();
  void refresh().catch((error: unknown) => notice(errorMessage(error), true));
};
async function initialize(): Promise<void> {
  await chrome.storage.local.setAccessLevel({
    accessLevel: 'TRUSTED_CONTEXTS',
  });
  const stored = await chrome.storage.local.get('settings');
  const settings = SettingsSchema.safeParse(stored.settings);
  if (settings.success) {
    key = settings.data.key;
    keyInput.value = key;
    input('diagnostics').checked = settings.data.diagnostics;
    input('shift-tap-interval').value = String(
      settings.data.shiftTapIntervalMs,
    );
  }
  const state = await chrome.storage.session.get('selectedTabId');
  const requestedTab = Number(new URLSearchParams(location.search).get('tab'));
  const value = z
    .number()
    .int()
    .positive()
    .safeParse(requestedTab || state.selectedTabId);
  if (value.success) targetTabId = value.data;
  if (targetTabId) {
    const tab = await chrome.tabs.get(targetTabId).catch(() => undefined);
    element('target', HTMLParagraphElement).textContent = tab
      ? `Selected tab: ${sanitize(tab.url ?? tab.title ?? 'Web app', [key]).value}`
      : 'Target tab is closed. Select another tab using the toolbar button.';
  }
  await refreshProviderStatus();
  element('connection-settings', HTMLDetailsElement).open = !providerReady;
  busy = false;
  await refresh();
  if (active)
    notice(
      'Recording is active. Return to the selected tab to narrate and mark.',
    );
  else if (selected?.status === 'complete')
    notice(
      'Analysis complete. Review the saved findings or download the evidence ZIP.',
    );
  else if (selected?.error && location.hash === '#sessions')
    notice(
      'This session needs attention. See its failure details in Sessions.',
      true,
    );
  // Recording hints do not belong on a review that Stop opened for one session.
  else if (new URLSearchParams(location.search).has('session')) notice('');
  else if (providerReady && targetTabId)
    notice(
      'Ready to record. Microphone, tab, and storage are checked when you start.',
    );
  else if (providerReady)
    notice('Select a tab with the toolbar button to record.');
  else if (key) notice('Verify the AI connection before starting a recording.');
  const controlError = new URLSearchParams(location.search).get('controlError');
  const fallbackCopy: Record<string, string> = {
    unsupported:
      'This page cannot host recording controls. Open an ordinary web page, then use the Annotation Cast toolbar action. No other tab was selected.',
    unavailable:
      'Floating controls are unavailable on the selected page. This window is a fallback. Restore page access or reopen Annotation Cast on the intended tab.',
    'other-tab':
      'A recording is already active in another tab. These controls refer to that recording. Stop remains available here.',
  };
  const fallbackMessage = controlError ? fallbackCopy[controlError] : undefined;
  if (fallbackMessage) notice(fallbackMessage, controlError !== 'other-tab');
  if (requestedSession)
    notice(
      'The requested session is unavailable. Choose a saved session explicitly.',
      true,
    );
  setInterval(() => {
    if (!busy)
      void refreshProviderStatus()
        .then(() => refresh())
        .catch((error: unknown) => notice(errorMessage(error), true));
  }, 1500);
}
updateButtons();
void initialize().catch((error: unknown) => {
  busy = false;
  notice(errorMessage(error), true);
  updateButtons();
});
