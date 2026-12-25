import { repaintPixel } from './core/repaint';
import { z } from 'zod';
import { sanitize } from './core/sanitize';
import {
  SessionCommandSchema,
  SessionMountSchema,
  SessionPositionSchema,
  acceptsSessionSender,
  type SessionCommand,
  type SessionMount,
  type SessionControlState,
  type SessionMountMessage,
  type SetupFix,
  SetupFixSchema,
} from './core/session-controls';
import type { NotesSchema } from './core/schema';
import {
  MessageSchema,
  SettingsSchema,
  ShiftTapIntervalSchema,
  MODELS,
  type Session,
  type SessionEvent,
  type Message,
} from './core/schema';
import { getSession, saveSession, addEvent } from './core/store';
import { createRecoveryGate } from './capture/recovery';
import {
  providerConnection,
  providerVerificationValid,
} from './core/provider-readiness';
import { verifyConnection } from './providers/verify-connection';
import { appendFailure, failureDetail, OperationError } from './core/failures';
import {
  keyFingerprint,
  readinessValid,
  sessionTime,
} from './capture/timeline';

const ActiveSchema = z.object({
  id: z.string(),
  tabId: z.number().int(),
  shiftTapIntervalMs: ShiftTapIntervalSchema,
});
type Active = z.infer<typeof ActiveSchema>;
const CaptureStatusSchema = z.object({ recording: z.string() });
const recovery = createRecoveryGate();
// Observe rejection immediately; operations still await it and report failures to the controls.
void recovery().catch(() => undefined);
async function captureStopped(): Promise<boolean> {
  const value = CaptureStatusSchema.safeParse(
    (await chrome.storage.session.get('captureStatus')).captureStatus,
  );
  return value.success && value.data.recording === 'stopped';
}

let starting = false;
let startCancellation:
  { canceled: boolean; requestId: string | undefined } | undefined;
let pendingCaptureStart: { id: string; ended: boolean } | undefined;
const requests = new Map<
  string,
  { url: string; method: string; start: number; status: number }
>();
let diagnosticCount = 0;
let markerStates = Promise.resolve();
async function detachDiagnostics(tabId: number): Promise<void> {
  await chrome.debugger.detach({ tabId }).catch(() => undefined);
}

async function active(): Promise<Active | undefined> {
  const value = ActiveSchema.safeParse(
    (await chrome.storage.session.get('activeSession')).activeSession,
  );
  return value.success ? value.data : undefined;
}
async function selectedTab(): Promise<number> {
  const value = (await chrome.storage.session.get('selectedTabId'))
    .selectedTabId;
  if (typeof value !== 'number')
    throw new Error(
      'Click the Annotation Cast toolbar action on the tab to record.',
    );
  return value;
}
async function event(
  type: SessionEvent['type'],
  url: string,
  data: SessionEvent['data'],
): Promise<void> {
  await recovery();
  if (await captureStopped()) return;
  const recording = await active();
  if (!recording) return;
  const session = await getSession(recording.id);
  if (!session) return;
  await addEvent({
    id: crypto.randomUUID(),
    sessionId: session.id,
    time: sessionTime(session.startedAt),
    type,
    url: url.slice(0, 4000),
    data,
  });
}
/** Starts a short page repaint for the capture's first frame; never delays or fails start. */
function nudgeRepaint(tabId: number): void {
  // Not awaited: the tab stream ID expires quickly, and the pixel only has to exist
  // once offscreen attaches the stream. Pages without script access rely on natural repaints.
  void chrome.scripting
    .executeScript({
      target: { tabId },
      injectImmediately: true,
      func: repaintPixel,
    })
    .catch(() => undefined);
}
async function initialize(tabId: number): Promise<void> {
  await recovery();
  const recording = await active();
  if (!recording || tabId !== recording.tabId) return;
  const session = await getSession(recording.id);
  if (!session) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content.js'],
    });
    await chrome.tabs.sendMessage(tabId, {
      target: 'content',
      type: 'initialize',
      sessionId: session.id,
      startedAt: session.startedAt,
      shiftTapIntervalMs: recording.shiftTapIntervalMs,
    });
    await chrome.storage.session.set({ contextStatus: 'available' });
    await chrome.storage.session.remove('markerState');
    await refreshRecordingBadge(tabId);
  } catch {
    await chrome.storage.session.set({ contextStatus: 'unavailable' });
    await event('gap', '', {
      reason:
        'Page context is unavailable. An origin change may require renewed site permission; video and microphone capture continue.',
    });
    await captureNotice(tabId, 'context-unavailable', 'warning');
  }
}
async function refreshRecordingBadge(tabId: number): Promise<void> {
  const context = (await chrome.storage.session.get('contextStatus'))
    .contextStatus;
  const capture = (await chrome.storage.session.get('captureStatus'))
    .captureStatus;
  const state = z
    .object({ microphone: z.string(), recording: z.string() })
    .safeParse(capture);
  const warning =
    context !== 'available' ||
    !state.success ||
    state.data.microphone === 'muted' ||
    state.data.recording === 'muted';
  await chrome.action
    .setBadgeText({ text: warning ? '!' : 'REC', tabId })
    .catch(() => undefined);
  await chrome.action
    .setBadgeBackgroundColor({ color: warning ? '#946923' : '#b42318', tabId })
    .catch(() => undefined);
}
async function captureNotice(
  tabId: number,
  message:
    | 'capture-stopped'
    | 'microphone-muted'
    | 'video-muted'
    | 'context-unavailable',
  severity: 'warning' | 'error',
): Promise<void> {
  await chrome.action
    .setBadgeText({ text: severity === 'error' ? 'ERR' : '!', tabId })
    .catch(() => undefined);
  await chrome.action
    .setBadgeBackgroundColor({
      color: severity === 'error' ? '#a8402c' : '#946923',
      tabId,
    })
    .catch(() => undefined);
  await chrome.tabs
    .sendMessage(tabId, {
      target: 'content',
      type: 'capture-notice',
      message,
      severity,
    })
    .catch(() => undefined);
}
async function ensureOffscreen(): Promise<void> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (!contexts.length)
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.USER_MEDIA],
      justification:
        'Record the selected tab and microphone across page navigation.',
    });
}
/** A failed setup step that the panel can resolve with one button. */
class SetupError extends Error {
  constructor(
    message: string,
    readonly fix: SetupFix | undefined,
  ) {
    super(message);
  }
}
async function sendOffscreen(message: Message): Promise<void> {
  const result: unknown = await chrome.runtime.sendMessage(message);
  const reply = z
    .object({
      ok: z.boolean(),
      error: z.string().optional(),
      fix: SetupFixSchema.optional(),
    })
    .parse(result);
  if (!reply.ok)
    throw new SetupError(
      reply.error ?? 'Recording operation failed.',
      reply.fix,
    );
}
async function start(
  notes: z.infer<typeof NotesSchema>,
  diagnostics: boolean,
  requestId?: string,
  boundTarget?: { tabId: number; token: string; documentId: string },
): Promise<void> {
  if (starting) throw new Error('A recording is already active.');
  starting = true;
  const cancellation = { canceled: false, requestId };
  startCancellation = cancellation;
  const assertNotCanceled = () => {
    if (cancellation.canceled)
      throw new OperationError(
        'canceled',
        'Recording setup was canceled. No recording remains active.',
      );
  };
  let ownsStart = false;
  let session: Session | undefined;
  let debuggerAttached = false;
  try {
    if (await active()) throw new Error('A recording is already active.');
    ownsStart = true;
    assertNotCanceled();
    const tabId = boundTarget?.tabId ?? (await selectedTab());
    if (boundTarget) await assertCurrentMount(boundTarget);
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || !/^https?:/.test(tab.url))
      throw new Error('Select an ordinary HTTP or HTTPS tab.');
    const configuration = await chrome.storage.local.get([
      'settings',
      'providerVerification',
    ]);
    const settings = SettingsSchema.parse(configuration.settings);
    const fingerprint = await keyFingerprint(settings.key);
    if (
      !providerVerificationValid(
        configuration.providerVerification,
        fingerprint,
      )
    )
      throw new Error(
        'Verify the AI connection once before recording. A successful check is reused for 24 hours.',
      );
    const readiness = (await chrome.storage.session.get('readiness')).readiness;
    if (!settings.key || !readinessValid(readiness, tabId, fingerprint))
      throw new Error(
        'Recording setup needs a fresh local check. Select Start recording to check microphone, tab access, and storage.',
      );
    await chrome.storage.session.remove('readiness');
    await ensureOffscreen();
    assertNotCanceled();
    if (boundTarget) await assertCurrentMount(boundTarget);
    const streamId = await chrome.tabCapture.getMediaStreamId({
      targetTabId: tabId,
    });
    assertNotCanceled();
    if (boundTarget) await assertCurrentMount(boundTarget);
    const id = crypto.randomUUID();
    const lifecycle = { id, ended: false };
    pendingCaptureStart = lifecycle;
    const assertStarting = () => {
      assertNotCanceled();
      if (lifecycle.ended)
        throw new Error(
          'Recording ended during setup. Inspect the retained session before starting again.',
        );
    };
    session = {
      schemaVersion: 1,
      id,
      createdAt: Date.now(),
      tabId,
      url: tab.url,
      notes,
      status: 'recording',
      startedAt: Date.now(),
      duration: 0,
      diagnostics,
      models: MODELS,
      audio: [],
      transcript: [],
      frames: [],
      findings: [],
      completedSegments: [],
      completedBatches: [],
      error: '',
      recordingPath: `${id}/recording.webm`,
      sanitization: {},
    };
    await saveSession(session);
    await chrome.storage.session.set({
      activeSession: {
        id,
        tabId,
        shiftTapIntervalMs: settings.shiftTapIntervalMs,
      },
      diagnosticsStatus: diagnostics ? 'connecting' : 'disabled',
      captureStatus: { microphone: 'preparing', recording: 'preparing' },
    });
    assertNotCanceled();
    await editPanel(async (current) => {
      if (
        current?.tabId !== tabId ||
        (boundTarget && current.token !== boundTarget.token)
      )
        return;
      current.sessionId = id;
      current.notes = notes;
      current.diagnostics = diagnostics;
      await chrome.storage.session.set({ sessionPanel: current });
    });
    if (diagnostics) {
      try {
        await chrome.debugger.attach({ tabId }, '1.3');
        debuggerAttached = true;
        await chrome.debugger.sendCommand({ tabId }, 'Runtime.enable');
        await chrome.debugger.sendCommand({ tabId }, 'Network.enable', {
          maxPostDataSize: 0,
          maxTotalBufferSize: 0,
          maxResourceBufferSize: 0,
        });
        await chrome.storage.session.set({ diagnosticsStatus: 'attached' });
        diagnosticCount = 0;
      } catch {
        throw new SetupError(DIAGNOSTICS_BLOCKED, 'diagnostics');
      }
    }
    assertNotCanceled();
    nudgeRepaint(tabId);
    await sendOffscreen({
      target: 'offscreen',
      type: 'record',
      sessionId: id,
      streamId,
    });
    assertStarting();
    await chrome.storage.session.set({
      captureStatus: { microphone: 'recording', recording: 'recording' },
    });
    assertStarting();
    await initialize(tabId);
    assertStarting();
    await refreshRecordingBadge(tabId);
    assertStarting();
  } catch (error) {
    if (!ownsStart) throw error;
    if (session)
      await sendOffscreen({ target: 'offscreen', type: 'finish' }).catch(
        () => undefined,
      );
    if (debuggerAttached && session) await detachDiagnostics(session.tabId);
    if (session) {
      try {
        const latest = await getSession(session.id);
        latest.status = 'interrupted';
        if (!latest.failures?.length)
          appendFailure(latest, failureDetail(error, 'setup'));
        await saveSession(latest);
      } catch {
        /* Keep runtime cleanup possible when local durable storage is unavailable. */
      }
    }
    await chrome.storage.session.remove(['activeSession', 'markerState']);
    await chrome.storage.session.set({
      diagnosticsStatus: 'disabled',
      captureStatus: { microphone: 'stopped', recording: 'stopped' },
    });
    if (session)
      await chrome.action
        .setBadgeText({ text: 'ERR', tabId: session.tabId })
        .catch(() => undefined);
    throw error;
  } finally {
    pendingCaptureStart = undefined;
    if (startCancellation === cancellation) startCancellation = undefined;
    starting = false;
  }
}
async function cleanup(sessionId: string): Promise<void> {
  if (pendingCaptureStart?.id === sessionId) pendingCaptureStart.ended = true;
  const recording = await active();
  if (!recording || recording.id !== sessionId) return;
  let interrupted: boolean;
  try {
    const session = await getSession(sessionId);
    interrupted =
      session.status === 'recording' ||
      session.status === 'interrupted' ||
      !!session.error;
  } catch {
    interrupted = true;
  }
  if (interrupted)
    await captureNotice(recording.tabId, 'capture-stopped', 'error');
  await chrome.tabs
    .sendMessage(recording.tabId, { target: 'content', type: 'cleanup' })
    .catch(() => undefined);
  await chrome.action
    .setBadgeText({ text: interrupted ? 'ERR' : '', tabId: recording.tabId })
    .catch(() => undefined);
  await chrome.storage.session.remove(['activeSession', 'markerState']);
  const controls = await editPanel(async (current) => {
    if (current?.tabId !== recording.tabId) return undefined;
    current.sessionId = recording.id;
    current.presentation =
      current.presentation === 'hidden' ? 'hidden' : 'panel';
    await chrome.storage.session.set({ sessionPanel: current });
    return current;
  });
  if (controls) await presentPanel(controls).catch(() => undefined);
  await detachDiagnostics(recording.tabId);
  try {
    const session = await getSession(sessionId);
    if (session.status === 'recording') {
      session.status = 'interrupted';
      session.error =
        'Recording ended before finalization completed. Existing evidence was recovered on a best-effort basis.';
      session.duration = Math.max(
        session.duration,
        ...session.audio.map((segment) => segment.end),
        ...session.frames.map((frame) => frame.time),
      );
      await saveSession(session);
    }
  } catch {
    /* Runtime capture state still clears if durable recovery is unavailable. */
  }
  await chrome.storage.session.set({
    diagnosticsStatus: 'disabled',
    captureStatus: { microphone: 'stopped', recording: 'stopped' },
  });
  requests.clear();
}
async function stop(): Promise<void> {
  const recording = await active();
  if (!recording) return;
  try {
    await sendOffscreen({ target: 'offscreen', type: 'finish' });
  } finally {
    await cleanup(recording.id);
  }
}
let panelWrites: Promise<unknown> = Promise.resolve();
let sessionSetup:
  | {
      id: string;
      tabId: number;
      token: string;
      documentId: string;
      canceled: boolean;
      phase: 'checking' | 'starting';
    }
  | undefined;
async function panel(): Promise<SessionMount | undefined> {
  const parsed = SessionMountSchema.safeParse(
    (await chrome.storage.session.get('sessionPanel')).sessionPanel,
  );
  return parsed.success ? parsed.data : undefined;
}
function editPanel<T>(
  operation: (current: SessionMount | undefined) => Promise<T>,
): Promise<T> {
  const result = panelWrites.then(async () => operation(await panel()));
  panelWrites = result.catch(() => undefined);
  return result;
}
async function assertCurrentMount(bound: {
  tabId: number;
  token: string;
  documentId: string;
}): Promise<SessionMount> {
  const current = await panel();
  if (
    !current ||
    current.tabId !== bound.tabId ||
    current.token !== bound.token ||
    current.documentId !== bound.documentId
  )
    throw new Error(
      'These controls are no longer attached to the selected page. Reopen Annotation Cast from the toolbar.',
    );
  return current;
}
const DIAGNOSTICS_BLOCKED =
  'Console and network recording could not attach to this tab. Close DevTools or other debugging tools for it, or record without diagnostics.';
/** Below the 30 seconds after which Chrome ends a worker that waits for a response. */
const VERIFICATION_LIMIT_MS = 25_000;
let verification: { tabId: number; controller: AbortController } | undefined;
function cancelVerification(tabId?: number): void {
  if (tabId === undefined || verification?.tabId === tabId)
    verification?.controller.abort();
}
function clearFailure(mount: SessionMount): void {
  mount.error = '';
  delete mount.fix;
  delete mount.startFailed;
}
async function verifyFromPanel(current: SessionMount): Promise<void> {
  // Checked and claimed without a pause in between: every check costs money.
  const recording = await active();
  if (verification || sessionSetup || starting || recording)
    throw new Error('Another operation is active. Wait for it to finish.');
  const run = { tabId: current.tabId, controller: new AbortController() };
  verification = run;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    run.controller.abort();
  }, VERIFICATION_LIMIT_MS);
  try {
    await editPanel(async (latest) => {
      if (latest?.token !== current.token)
        throw new Error('Reopen Annotation Cast from the toolbar.');
      clearFailure(latest);
      await chrome.storage.session.set({ sessionPanel: latest });
    });
    const settings = SettingsSchema.safeParse(
      (await chrome.storage.local.get('settings')).settings,
    );
    if (!settings.success || !settings.data.key)
      throw new Error('Save your OpenRouter key in Settings first.');
    await verifyConnection(settings.data.key, run.controller.signal);
  } catch (error) {
    if (timedOut)
      throw new Error(
        'The check took too long. Try again, or run it in Settings, where it can take longer.',
        { cause: error },
      );
    // The user's own cancel is not a failure.
    if (!run.controller.signal.aborted) throw error;
  } finally {
    clearTimeout(timer);
    if (verification === run) verification = undefined;
  }
}
async function safePanelError(error: unknown): Promise<string> {
  const stored = SettingsSchema.safeParse(
    (await chrome.storage.local.get('settings')).settings,
  );
  return sanitize(
    error instanceof Error
      ? error.message
      : 'The session operation could not be completed.',
    stored.success ? [stored.data.key] : [],
  ).value.slice(0, 1800);
}
async function panelContent(
  current: SessionMount,
  message: SessionMountMessage,
): Promise<void> {
  const reply: unknown = await chrome.tabs.sendMessage(current.tabId, message, {
    documentId: current.topDocumentId,
  });
  const geometry = z
    .object({ position: SessionPositionSchema })
    .safeParse(reply);
  if (geometry.success)
    await editPanel(async (latest) => {
      if (latest?.token !== current.token) return;
      latest.position = geometry.data.position;
      await chrome.storage.session.set({ sessionPanel: latest });
    });
}
async function presentPanel(
  current: SessionMount,
  focus = false,
): Promise<void> {
  await panelContent(current, {
    target: 'content',
    type: 'session-present',
    presentation: current.presentation,
    position: current.position,
    focus,
  });
}
async function openWorkspace(
  current: { tabId?: number | undefined; sessionId?: string | undefined },
  view: 'record' | 'settings' | 'sessions',
  reason?: string,
  fix?: SetupFix,
): Promise<void> {
  const params = new URLSearchParams();
  if (fix) params.set('fix', fix);
  if (current.tabId) params.set('tab', String(current.tabId));
  if (current.sessionId) params.set('session', current.sessionId);
  if (reason) params.set('controlError', reason);
  const url = chrome.runtime.getURL(`app.html?${params}#${view}`);
  if (reason)
    await chrome.windows.create({
      url,
      type: 'popup',
      width: 500,
      height: 780,
    });
  else await chrome.tabs.create({ url });
}
async function revokePanel(expectedToken?: string): Promise<void> {
  const previous = await editPanel(async (current) => {
    if (expectedToken && current?.token !== expectedToken) return undefined;
    await chrome.storage.session.remove('sessionPanel');
    return current;
  });
  if (previous)
    await chrome.tabs
      .sendMessage(previous.tabId, {
        target: 'content',
        type: 'session-remove',
      })
      .catch(() => undefined);
}
async function mountPanel(tabId: number, focus: boolean): Promise<void> {
  const previous = await panel();
  if (previous && previous.tabId !== tabId) await revokePanel();
  else if (previous)
    await editPanel(async (current) => {
      if (!current) return;
      current.token = crypto.randomUUID();
      delete current.frameId;
      delete current.documentId;
      await chrome.storage.session.set({ sessionPanel: current });
    });
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url || !/^https?:/.test(tab.url))
    throw new Error('This page does not allow floating controls.');
  const injection = await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  });
  const top = injection.find((result) => result.frameId === 0);
  if (!top?.documentId)
    throw new Error(
      'The selected page could not be identified. Reopen Annotation Cast from the toolbar.',
    );
  const recording = await active();
  const same = previous?.tabId === tabId ? previous : undefined;
  const settings = SettingsSchema.safeParse(
    (await chrome.storage.local.get('settings')).settings,
  );
  const current: SessionMount = {
    token: crypto.randomUUID(),
    tabId,
    topDocumentId: top.documentId,
    notes: same?.notes ?? {
      project: '',
      objective: '',
      environment: '',
      reference: '',
    },
    diagnostics:
      same?.diagnostics ?? (settings.success && settings.data.diagnostics),
    presentation: focus
      ? recording
        ? 'dock'
        : 'panel'
      : (same?.presentation ?? (recording ? 'dock' : 'panel')),
    position: same?.position ?? null,
    // Working controls resolve every stored error except a failed start.
    error: same?.startFailed ? same.error : '',
    ...(same?.startFailed ? { startFailed: true } : {}),
    ...(same?.startFailed && same.fix ? { fix: same.fix } : {}),
    ...(recording?.tabId === tabId
      ? { sessionId: recording.id }
      : same?.sessionId
        ? { sessionId: same.sessionId }
        : {}),
  };
  await editPanel(async () => {
    await chrome.storage.session.set({
      sessionPanel: current,
      selectedTabId: tabId,
    });
  });
  await panelContent(current, {
    target: 'content',
    type: 'session-mount',
    token: current.token,
    presentation: current.presentation,
    position: current.position,
    focus,
  });
  // Host CSP or a removed iframe can prevent a usable mount despite successful injection.
  // Only an authenticated extension-frame handshake establishes usable controls.
  const until = Date.now() + 2500;
  while (Date.now() < until) {
    const connected = await panel();
    if (connected?.token !== current.token)
      throw new Error('The selected page changed while opening controls.');
    if (connected.documentId) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await revokePanel(current.token);
  throw new Error('This page prevented floating controls from opening.');
}
async function sessionState(
  current: SessionMount,
): Promise<SessionControlState> {
  const stored = await chrome.storage.local.get([
    'settings',
    'providerVerification',
  ]);
  const settings = SettingsSchema.safeParse(stored.settings);
  const key = settings.success ? settings.data.key : '';
  const connection = providerConnection(
    stored.providerVerification,
    key ? await keyFingerprint(key) : undefined,
  );
  const recording = await active();
  const ownRecording =
    recording?.tabId === current.tabId
      ? await getSession(recording.id)
      : undefined;
  const retained =
    !ownRecording && current.sessionId
      ? await getSession(current.sessionId).catch(() => undefined)
      : undefined;
  const tab = await chrome.tabs.get(current.tabId).catch(() => undefined);
  let origin = '';
  try {
    origin = tab?.url ? new URL(tab.url).origin : '';
  } catch {
    /* Missing target remains explicit. */
  }
  const states = await chrome.storage.session.get([
    'captureStatus',
    'contextStatus',
    'diagnosticsStatus',
    'markerState',
  ]);
  const markerState = z
    .object({ state: z.enum(['drawing', 'gap']), at: z.number() })
    .safeParse(states.markerState);
  // A gap hint fades after a few seconds; a stale drawing state expires too.
  const marker =
    ownRecording &&
    markerState.success &&
    Date.now() - markerState.data.at <
      (markerState.data.state === 'gap' ? 5000 : 120_000)
      ? markerState.data.state
      : undefined;
  const capture = z
    .object({ microphone: z.string().max(80), recording: z.string().max(80) })
    .safeParse(states.captureStatus);
  const status = (value: unknown, fallback: string) =>
    typeof value === 'string' && value.length <= 80 ? value : fallback;
  return {
    tabId: current.tabId,
    target: sanitize(
      tab
        ? `${(tab.title ?? 'Web app').slice(0, 300)} · ${origin}`
        : 'Target tab is closed. Reopen Annotation Cast on a web page.',
      [key],
    ).value.slice(0, 700),
    notes: current.notes,
    diagnostics: current.diagnostics,
    providerReady: connection === 'ready',
    connection,
    ...(ownRecording
      ? {
          recording: {
            id: ownRecording.id,
            startedAt: ownRecording.startedAt,
            shiftTapIntervalMs: recording?.shiftTapIntervalMs ?? 180,
          },
        }
      : {}),
    phase:
      sessionSetup?.tabId === current.tabId
        ? sessionSetup.phase
        : verification?.tabId === current.tabId
          ? 'verifying'
          : ownRecording
            ? 'recording'
            : current.sessionId
              ? 'stopped'
              : 'ready',
    error: sanitize(current.error || retained?.error || '', [key]).value.slice(
      0,
      1800,
    ),
    ...(current.error && current.fix ? { fix: current.fix } : {}),
    ...(current.error && current.startFailed ? { startFailed: true } : {}),
    ...(current.sessionId ? { sessionId: current.sessionId } : {}),
    presentation: current.presentation,
    position: current.position,
    ...(marker ? { marker } : {}),
    status: {
      microphone: capture.success ? capture.data.microphone : 'idle',
      recording: capture.success ? capture.data.recording : 'idle',
      context: status(states.contextStatus, 'not checked'),
      diagnostics: status(states.diagnosticsStatus, 'disabled'),
    },
  };
}
async function authenticateSession(
  message: SessionCommand,
  sender: chrome.runtime.MessageSender,
): Promise<SessionMount> {
  return editPanel(async (current) => {
    if (
      !current ||
      !acceptsSessionSender(current, message, sender, chrome.runtime.getURL(''))
    )
      throw new Error(
        'These controls are no longer attached to the selected page. Reopen Annotation Cast from the toolbar.',
      );
    if (!current.documentId) {
      current.documentId = sender.documentId;
      current.frameId = sender.frameId;
      await chrome.storage.session.set({ sessionPanel: current });
    }
    return current;
  });
}
async function cancelSessionSetup(): Promise<void> {
  const setup = sessionSetup;
  if (!setup) return;
  setup.canceled = true;
  if (startCancellation?.requestId === setup.id)
    startCancellation.canceled = true;
  await sendOffscreen({
    target: 'offscreen',
    type: 'cancel-local',
    requestId: setup.id,
  }).catch(() => undefined);
  if (startCancellation?.requestId === setup.id) await stop();
}
async function startFromPanel(
  current: SessionMount,
  command: Extract<SessionCommand['command'], { kind: 'start' }>,
): Promise<void> {
  const existing = await active();
  if (sessionSetup || verification || starting || existing)
    throw new Error('A recording operation is already active.');
  if (!current.documentId)
    throw new Error('Reopen Annotation Cast from the toolbar.');
  const setup = {
    id: crypto.randomUUID(),
    tabId: current.tabId,
    token: current.token,
    documentId: current.documentId,
    canceled: false,
    phase: 'checking' as const,
  };
  sessionSetup = setup;
  const assertSetup = async () => {
    if (setup.canceled)
      throw new Error(
        'Recording setup was canceled. No recording remains active.',
      );
    return assertCurrentMount(setup);
  };
  try {
    await editPanel(async (latest) => {
      if (latest?.token !== current.token)
        throw new Error('Reopen Annotation Cast from the toolbar.');
      latest.notes = command.notes;
      latest.diagnostics = command.diagnostics;
      clearFailure(latest);
      await chrome.storage.session.set({ sessionPanel: latest });
    });
    await chrome.storage.session.remove('readiness');
    const configuration = await chrome.storage.local.get([
      'settings',
      'providerVerification',
    ]);
    const settings = SettingsSchema.safeParse(configuration.settings);
    if (
      !settings.success ||
      !settings.data.key ||
      !providerVerificationValid(
        configuration.providerVerification,
        await keyFingerprint(settings.data.key),
      )
    )
      throw new Error(
        'First verify your AI connection. Connection checks require your explicit consent.',
      );
    await ensureOffscreen();
    await assertSetup();
    await sendOffscreen({
      target: 'offscreen',
      type: 'check-local',
      requestId: setup.id,
    });
    const liveMount = await assertSetup();
    const checked = await chrome.scripting.executeScript({
      target: { tabId: current.tabId, documentIds: [liveMount.topDocumentId] },
      func: () => document.readyState,
    });
    if (
      !checked.some((result) => result.documentId === liveMount.topDocumentId)
    )
      throw new Error(
        'The selected page changed during setup. Reopen Annotation Cast and try again.',
      );
    if (command.diagnostics) {
      try {
        await chrome.debugger.attach({ tabId: current.tabId }, '1.3');
        await chrome.debugger.sendCommand(
          { tabId: current.tabId },
          'Runtime.enable',
        );
      } catch {
        throw new SetupError(DIAGNOSTICS_BLOCKED, 'diagnostics');
      } finally {
        await detachDiagnostics(current.tabId);
      }
    }
    await assertSetup();
    await chrome.storage.session.set({
      readiness: {
        checkedAt: Date.now(),
        tabId: current.tabId,
        keyFingerprint: await keyFingerprint(settings.data.key),
      },
    });
    if (sessionSetup) sessionSetup.phase = 'starting';
    await assertSetup();
    await start(command.notes, command.diagnostics, setup.id, setup);
    const recording = await active();
    if (!recording || recording.tabId !== current.tabId)
      throw new Error(
        'Recording ended during setup. Open the workspace to inspect retained evidence.',
      );
    const updated = await editPanel(async (latest) => {
      if (!latest || latest.tabId !== current.tabId) return undefined;
      latest.sessionId = recording.id;
      latest.presentation = 'dock';
      clearFailure(latest);
      await chrome.storage.session.set({ sessionPanel: latest });
      return latest;
    });
    if (updated) await presentPanel(updated).catch(() => undefined);
  } catch (error) {
    const message = await safePanelError(error);
    await editPanel(async (latest) => {
      if (latest?.tabId !== current.tabId) return;
      latest.error = message;
      latest.startFailed = true;
      if (error instanceof SetupError && error.fix) latest.fix = error.fix;
      else delete latest.fix;
      latest.presentation = 'panel';
      await chrome.storage.session.set({ sessionPanel: latest });
      await chrome.tabs
        .sendMessage(
          latest.tabId,
          {
            target: 'content',
            type: 'session-present',
            presentation: latest.presentation,
            position: latest.position,
            focus: false,
          },
          { documentId: latest.topDocumentId },
        )
        .catch(() => undefined);
    });
    throw new Error(message, { cause: error });
  } finally {
    if (sessionSetup?.id === setup.id) sessionSetup = undefined;
  }
}
async function handleSession(
  message: SessionCommand,
  sender: chrome.runtime.MessageSender,
): Promise<SessionControlState> {
  await recovery();
  const current = await authenticateSession(message, sender);
  const command = message.command;
  switch (command.kind) {
    case 'read':
      break;
    case 'new': {
      if (sessionSetup || (await active()))
        throw new Error('Stop recording before preparing another session.');
      const updated = await editPanel(async (latest) => {
        if (latest?.token !== current.token)
          throw new Error('Reopen Annotation Cast from the toolbar.');
        delete latest.sessionId;
        clearFailure(latest);
        latest.presentation = 'panel';
        await chrome.storage.session.set({ sessionPanel: latest });
        return latest;
      });
      await presentPanel(updated, true);
      break;
    }
    case 'save':
      if (sessionSetup || (await active()))
        throw new Error(
          'Session options are locked during recording setup and capture.',
        );
      await editPanel(async (latest) => {
        if (latest?.token !== current.token)
          throw new Error('Reopen Annotation Cast from the toolbar.');
        latest.notes = command.notes;
        latest.diagnostics = command.diagnostics;
        await chrome.storage.session.set({ sessionPanel: latest });
      });
      break;
    case 'start':
      await startFromPanel(current, command);
      break;
    case 'cancel':
      if (sessionSetup?.tabId === current.tabId) await cancelSessionSetup();
      cancelVerification(current.tabId);
      break;
    case 'stop': {
      const recording = await active();
      if (
        !recording ||
        recording.id !== command.sessionId ||
        recording.id !== current.sessionId ||
        recording.tabId !== current.tabId
      )
        throw new Error(
          'This Stop control does not belong to the active session. Reopen Annotation Cast from the toolbar.',
        );
      await stop();
      await openWorkspace(
        { tabId: current.tabId, sessionId: recording.id },
        'sessions',
      );
      break;
    }
    case 'present': {
      const updated = await editPanel(async (latest) => {
        if (latest?.token !== current.token)
          throw new Error('Reopen Annotation Cast from the toolbar.');
        latest.presentation = command.presentation;
        if (command.position !== undefined) latest.position = command.position;
        await chrome.storage.session.set({ sessionPanel: latest });
        return latest;
      });
      await presentPanel(updated, true);
      break;
    }
    case 'move':
      await panelContent(current, {
        target: 'content',
        type: 'session-move',
        dx: command.dx,
        dy: command.dy,
      });
      break;
    case 'fit':
      await panelContent(current, {
        target: 'content',
        type: 'session-fit',
        attention: command.attention,
      });
      break;
    case 'marker': {
      const recording = await active();
      if (
        !recording ||
        recording.id !== current.sessionId ||
        recording.tabId !== current.tabId
      )
        throw new Error('Markers need an active recording on this page.');
      try {
        await chrome.tabs.sendMessage(
          current.tabId,
          {
            target: 'content',
            type: 'marker',
            mode: command.mode,
            source: 'panel',
          },
          { documentId: current.topDocumentId },
        );
      } catch {
        const tab = await chrome.tabs.get(current.tabId).catch(() => undefined);
        await event('gap', tab?.url ?? '', {
          reason:
            'Marker context is unavailable on this page. Renew site access.',
        });
      }
      break;
    }
    case 'pointer-enter': {
      const recording = await active();
      if (
        recording &&
        recording.id === current.sessionId &&
        recording.tabId === current.tabId
      )
        await chrome.tabs
          .sendMessage(
            current.tabId,
            { target: 'content', type: 'pointer-left-page', at: command.at },
            { documentId: current.topDocumentId },
          )
          .catch(() => undefined);
      break;
    }
    case 'settings':
      await openWorkspace(current, 'settings');
      break;
    case 'verify':
      await verifyFromPanel(current);
      break;
    case 'microphone':
      await openWorkspace(current, 'settings', undefined, 'microphone');
      break;
    case 'workspace':
      await openWorkspace(current, 'record');
      break;
    case 'review':
      if (!current.sessionId)
        throw new Error('There is no saved session to review.');
      await getSession(current.sessionId);
      await openWorkspace(current, 'sessions');
      break;
  }
  return sessionState((await panel()) ?? current);
}

chrome.action.onClicked.addListener((tab) => {
  void (async () => {
    await recovery();
    cancelVerification();
    await cancelSessionSetup();
    const recording = await active();
    if (recording && tab.id !== recording.tabId) {
      await openWorkspace(
        { tabId: recording.tabId, sessionId: recording.id },
        'record',
        'other-tab',
      );
      return;
    }
    if (!tab.id || !tab.url || !/^https?:/.test(tab.url)) {
      await chrome.storage.session.remove('selectedTabId');
      await revokePanel();
      await openWorkspace({}, 'record', 'unsupported');
      return;
    }
    await chrome.storage.session.set({ selectedTabId: tab.id });
    try {
      if (recording) await initialize(recording.tabId);
      await mountPanel(tab.id, true);
    } catch {
      await openWorkspace(
        { tabId: tab.id, ...(recording ? { sessionId: recording.id } : {}) },
        'record',
        'unavailable',
      );
    }
  })().catch(() => undefined);
});
chrome.commands.onCommand.addListener((command) => {
  void (async () => {
    await recovery();
    const recording = await active();
    if (!recording) return;
    const tab = await chrome.tabs.get(recording.tabId);
    if (!tab.active) return;
    try {
      await chrome.tabs.sendMessage(recording.tabId, {
        target: 'content',
        type: 'marker',
        mode: command === 'point-marker' ? 'point' : 'rectangle',
        source: 'command',
      });
    } catch {
      await event('gap', tab.url ?? '', {
        reason:
          'Marker context is unavailable on this page. Renew site access.',
      });
    }
  })();
});
chrome.runtime.onMessage.addListener((raw: unknown, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  const sessionMessage = SessionCommandSchema.safeParse(raw);
  if (sessionMessage.success) {
    void handleSession(sessionMessage.data, sender).then(
      (state) => reply({ ok: true, state }),
      async (error: unknown) =>
        reply({ ok: false, error: await safePanelError(error) }),
    );
    return true;
  }
  // A web-accessible iframe never inherits the broad extension-page authority.
  if (sender.url?.startsWith(chrome.runtime.getURL('session.html'))) {
    reply({
      ok: false,
      error: 'Floating controls require their scoped session commands.',
    });
    return false;
  }
  const parsed = MessageSchema.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.target !== 'background' ||
    sender.id !== chrome.runtime.id
  )
    return false;
  const message = parsed.data;
  const fromExtension =
    sender.url?.startsWith(chrome.runtime.getURL('')) === true &&
    (sender.frameId === undefined || sender.frameId === 0);
  if (
    message.type !== 'event' &&
    message.type !== 'marker-intent' &&
    message.type !== 'marker-state' &&
    message.type !== 'open-controls' &&
    !fromExtension
  ) {
    reply({ ok: false, error: 'This operation requires the extension page.' });
    return false;
  }
  void (async () => {
    await recovery();
    switch (message.type) {
      case 'sync-controls': {
        const recording = await active();
        if (recording && recording.tabId === message.tabId)
          await initialize(recording.tabId);
        break;
      }
      case 'cancel-start':
        if (
          startCancellation &&
          startCancellation.requestId === message.requestId
        ) {
          startCancellation.canceled = true;
          await stop();
        }
        break;
      case 'open-controls': {
        const recording = await active();
        if (
          !fromExtension &&
          sender.tab?.id !== recording?.tabId &&
          sender.tab?.id !== (await selectedTab())
        )
          throw new Error('Controls can only be opened from the selected tab.');
        await chrome.tabs.create({ url: chrome.runtime.getURL('app.html') });
        break;
      }
      case 'start':
        await start(message.notes, message.diagnostics, message.requestId);
        break;
      case 'stop':
        await stop();
        break;
      case 'event': {
        if (await captureStopped()) break;
        const recording = await active();
        if (
          !recording ||
          sender.tab?.id !== recording.tabId ||
          message.event.sessionId !== recording.id
        )
          throw new Error('Event does not belong to the recorded tab.');
        const session = await getSession(recording.id);
        if (
          !session ||
          message.event.time > sessionTime(session.startedAt) + 5000
        )
          throw new Error('Event timestamp is outside the session timeline.');
        await addEvent(message.event);
        if (
          message.event.type === 'point' ||
          message.event.type === 'rectangle'
        )
          // A marker-time frame is best effort; periodic frames remain the fallback.
          void sendOffscreen({
            target: 'offscreen',
            type: 'capture-frame',
            sessionId: recording.id,
            trigger: 'marker',
            eventId: message.event.id,
            eventType: message.event.type,
          }).catch(() => undefined);
        break;
      }
      case 'marker-state': {
        const recording = await active();
        if (!recording || sender.tab?.id !== recording.tabId)
          throw new Error('Marker does not belong to the recorded tab.');
        // Serialized and ordered by page time, so a late older state never wins.
        const { state, at } = message;
        markerStates = markerStates.then(async () => {
          const stored = z
            .object({ at: z.number() })
            .safeParse(
              (await chrome.storage.session.get('markerState')).markerState,
            );
          if (stored.success && stored.data.at > at) return;
          await chrome.storage.session.set({ markerState: { state, at } });
        });
        await markerStates;
        break;
      }
      case 'marker-intent': {
        if (await captureStopped()) break;
        const recording = await active();
        if (!recording || sender.tab?.id !== recording.tabId)
          throw new Error('Marker does not belong to the recorded tab.');
        await sendOffscreen({
          target: 'offscreen',
          type: 'capture-frame',
          sessionId: recording.id,
          trigger: 'marker-intent',
        });
        break;
      }
      case 'recording-ended':
        await cleanup(message.sessionId);
        break;
      case 'capture-status': {
        const recording = await active();
        if (
          sender.url !== chrome.runtime.getURL('offscreen.html') ||
          !recording ||
          recording.id !== message.sessionId
        )
          throw new Error(
            'Capture status does not belong to the active recording.',
          );
        await chrome.storage.session.set({
          captureStatus: {
            microphone: message.microphone,
            recording: message.recording,
          },
        });
        if (message.microphone === 'muted')
          await captureNotice(recording.tabId, 'microphone-muted', 'warning');
        else if (message.recording === 'muted')
          await captureNotice(recording.tabId, 'video-muted', 'warning');
        else if (
          message.microphone === 'recording' &&
          message.recording === 'recording'
        ) {
          await chrome.tabs
            .sendMessage(recording.tabId, {
              target: 'content',
              type: 'clear-media-notice',
            })
            .catch(() => undefined);
          if (
            (await chrome.storage.session.get('contextStatus'))
              .contextStatus === 'available'
          ) {
            await chrome.action
              .setBadgeText({ text: 'REC', tabId: recording.tabId })
              .catch(() => undefined);
            await chrome.action
              .setBadgeBackgroundColor({
                color: '#b42318',
                tabId: recording.tabId,
              })
              .catch(() => undefined);
          }
        }
        break;
      }
      case 'check-diagnostics': {
        if (await active()) throw new Error('A recording is already active.');
        const tabId = await selectedTab();
        await chrome.debugger.attach({ tabId }, '1.3');
        try {
          await chrome.debugger.sendCommand({ tabId }, 'Runtime.enable');
          await chrome.debugger.sendCommand({ tabId }, 'Network.enable', {
            maxPostDataSize: 0,
            maxTotalBufferSize: 0,
            maxResourceBufferSize: 0,
          });
        } finally {
          await chrome.debugger.detach({ tabId });
        }
        break;
      }
      case 'microphone-allowed':
        await editPanel(async (latest) => {
          if (latest?.fix !== 'microphone') return;
          clearFailure(latest);
          await chrome.storage.session.set({ sessionPanel: latest });
        });
        break;
      case 'grant-context':
        await initialize((await active())?.tabId ?? (await selectedTab()));
        break;
      case 'check-tab': {
        const tab = await chrome.tabs.get(await selectedTab());
        if (!tab.url || !/^https?:/.test(tab.url))
          throw new Error('The selected tab is unavailable or restricted.');
        await chrome.scripting.executeScript({
          target: { tabId: tab.id! },
          func: () => document.readyState,
        });
        break;
      }
    }
  })().then(
    () => reply({ ok: true }),
    (error: unknown) =>
      reply({
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Extension operation failed.',
      }),
  );
  return true;
});
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.url)
    void (async () => {
      if ((await active())?.tabId === tabId)
        await event('navigation', change.url!, {
          title: (tab.title ?? '').slice(0, 300),
        });
    })();
  if (change.status === 'loading') {
    cancelVerification(tabId);
    void (async () => {
      if ((await active())?.tabId === tabId)
        await chrome.storage.session.set({ contextStatus: 'pending' });
      await editPanel(async (current) => {
        if (current?.tabId !== tabId) return;
        current.token = crypto.randomUUID();
        current.topDocumentId = '';
        delete current.frameId;
        delete current.documentId;
        await chrome.storage.session.set({ sessionPanel: current });
      });
      if (sessionSetup?.tabId === tabId) await cancelSessionSetup();
    })().catch(() => undefined);
  }
  if (change.status === 'complete')
    void (async () => {
      await initialize(tabId);
      if ((await panel())?.tabId === tabId) await mountPanel(tabId, false);
    })().catch(async () => {
      await editPanel(async (current) => {
        if (current?.tabId !== tabId) return;
        clearFailure(current);
        current.error =
          'Floating controls are unavailable on this page. Use the Annotation Cast toolbar to restore access or stop recording.';
        await chrome.storage.session.set({ sessionPanel: current });
      });
    });
});
chrome.tabs.onRemoved.addListener((tabId) => {
  cancelVerification(tabId);
  void (async () => {
    if (sessionSetup?.tabId === tabId) await cancelSessionSetup();
    if ((await active())?.tabId === tabId) await stop();
    await editPanel(async (current) => {
      if (current?.tabId === tabId)
        await chrome.storage.session.remove('sessionPanel');
    });
  })().catch(() => undefined);
});
function debuggerDetached(
  source: chrome.debugger.Debuggee,
  reason: string,
): void {
  void (async () => {
    if ((await active())?.tabId !== source.tabId) return;
    await chrome.storage.session.set({ diagnosticsStatus: 'disconnected' });
    await event('gap', '', {
      reason: `Optional diagnostics detached: ${reason}. Video and microphone capture continue.`,
    });
    requests.clear();
  })();
}
const RequestSchema = z.object({
  requestId: z.string(),
  timestamp: z.number(),
  request: z.object({ url: z.string(), method: z.string() }),
});
const ResponseSchema = z.object({
  requestId: z.string(),
  response: z.object({ status: z.number() }),
});
const FinishedSchema = z.object({
  requestId: z.string(),
  timestamp: z.number(),
  errorText: z.string().optional(),
});
const StackSchema = z.object({
  callFrames: z
    .array(
      z.object({
        functionName: z.string(),
        url: z.string(),
        lineNumber: z.number(),
        columnNumber: z.number(),
      }),
    )
    .max(100),
});
const ConsoleSchema = z.object({
  stackTrace: StackSchema.optional(),
  type: z.string(),
  args: z
    .array(
      z.object({
        type: z.string(),
        value: z
          .union([z.string(), z.number(), z.boolean(), z.null()])
          .optional(),
        description: z.string().optional(),
      }),
    )
    .max(100),
});
const ExceptionSchema = z.object({
  exceptionDetails: z.object({
    text: z.string(),
    exception: z.object({ description: z.string().optional() }).optional(),
    stackTrace: z
      .object({
        callFrames: z
          .array(
            z.object({
              functionName: z.string(),
              url: z.string(),
              lineNumber: z.number(),
              columnNumber: z.number(),
            }),
          )
          .max(100),
      })
      .optional(),
  }),
});
function debuggerEvent(
  source: chrome.debugger.Debuggee,
  method: string,
  params: unknown,
): void {
  void (async () => {
    if ((await active())?.tabId !== source.tabId || diagnosticCount > 20_000)
      return;
    if (diagnosticCount === 20_000) {
      diagnosticCount++;
      requests.clear();
      await chrome.storage.session.set({ diagnosticsStatus: 'truncated' });
      await event('gap', '', {
        reason:
          'The diagnostic metadata limit was reached; further diagnostics are omitted. Video, microphone, markers, and interactions continue.',
      });
      return;
    }
    if (method === 'Network.requestWillBeSent') {
      const value = RequestSchema.safeParse(params);
      if (value.success) {
        if (requests.size >= 1000)
          requests.delete(requests.keys().next().value ?? '');
        requests.set(value.data.requestId, {
          url: value.data.request.url.slice(0, 4000),
          method: value.data.request.method.slice(0, 30),
          start: value.data.timestamp,
          status: 0,
        });
      }
    } else if (method === 'Network.responseReceived') {
      const value = ResponseSchema.safeParse(params);
      if (value.success) {
        const request = requests.get(value.data.requestId);
        if (request) request.status = value.data.response.status;
      }
    } else if (
      method === 'Network.loadingFinished' ||
      method === 'Network.loadingFailed'
    ) {
      const value = FinishedSchema.safeParse(params);
      if (!value.success) return;
      const request = requests.get(value.data.requestId);
      if (!request) return;
      requests.delete(value.data.requestId);
      diagnosticCount++;
      await event('network', request.url, {
        method: request.method,
        status: request.status,
        duration: Math.max(0, (value.data.timestamp - request.start) * 1000),
        error: (value.data.errorText ?? '').slice(0, 1000),
      });
    } else if (method === 'Runtime.consoleAPICalled') {
      const value = ConsoleSchema.safeParse(params);
      if (!value.success) return;
      diagnosticCount++;
      const text = value.data.args
        .slice(0, 10)
        .map((argument) =>
          argument.value !== undefined
            ? String(argument.value)
            : `[${argument.type}]`,
        )
        .join(' ')
        .slice(0, 4000);
      await event('console', '', {
        level: value.data.type,
        text,
        stack:
          value.data.stackTrace?.callFrames.slice(0, 10).map((frame) => ({
            functionName: frame.functionName.slice(0, 200),
            url: frame.url.slice(0, 4000),
            lineNumber: frame.lineNumber,
            columnNumber: frame.columnNumber,
          })) ?? [],
      });
    } else if (method === 'Runtime.exceptionThrown') {
      const value = ExceptionSchema.safeParse(params);
      if (!value.success) return;
      diagnosticCount++;
      await event('console', '', {
        level: 'error',
        text: (
          value.data.exceptionDetails.exception?.description ??
          value.data.exceptionDetails.text
        ).slice(0, 4000),
        stack:
          value.data.exceptionDetails.stackTrace?.callFrames.slice(0, 10) ?? [],
      });
    }
  })();
}
chrome.debugger.onDetach.addListener(debuggerDetached);
chrome.debugger.onEvent.addListener(debuggerEvent);
// Registering the event wakes the worker on browser startup. All reconciliation
// runs once through the same boot promise, including extension reloads.
chrome.runtime.onStartup.addListener(() => {
  void recovery().catch(() => undefined);
});
