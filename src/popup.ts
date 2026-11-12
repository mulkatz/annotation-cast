import { z } from 'zod';
import { SettingsSchema, send } from './core/schema';
import { providerVerificationValid } from './core/provider-readiness';
import { keyFingerprint } from './capture/timeline';

function node<T extends HTMLElement>(
  id: string,
  type: { new (...args: never[]): T },
): T {
  const value = document.getElementById(id);
  if (!(value instanceof type)) throw new Error(`Missing popup element: ${id}`);
  return value;
}
const prepare = node('prepare', HTMLButtonElement);
const stop = node('popup-stop', HTMLButtonElement);
const activeSchema = z.object({
  id: z.string(),
  tabId: z.number().int().positive(),
});
let target: number | undefined;
let ready = false;
let recording = false;
let sessionId: string | undefined;
let opening = false;
let initialized = false;
for (const id of ['open-settings', 'open-sessions'])
  node(id, HTMLButtonElement).disabled = true;
function failure(
  message = 'The controls could not be opened. Reopen Annotation Cast and try again.',
): void {
  const error = node('popup-error', HTMLDivElement);
  error.textContent = message;
  error.hidden = false;
}
async function open(
  view: 'record' | 'settings' | 'sessions',
  compact: boolean,
): Promise<void> {
  if (opening || !initialized) return;
  opening = true;
  try {
    const params = new URLSearchParams();
    if (target) params.set('tab', String(target));
    if (sessionId) params.set('session', sessionId);
    if (compact) params.set('surface', 'compact');
    const url = chrome.runtime.getURL(`app.html?${params}#${view}`);
    if (compact)
      await chrome.windows.create({
        url,
        type: 'popup',
        width: 500,
        height: 780,
      });
    else await chrome.tabs.create({ url });
    window.close();
  } catch {
    opening = false;
    failure();
  }
}
prepare.onclick = () =>
  void open(ready || recording ? 'record' : 'settings', true);
node('open-settings', HTMLButtonElement).onclick = () =>
  void open('settings', true);
node('open-sessions', HTMLButtonElement).onclick = () =>
  void open('sessions', false);
stop.onclick = () => {
  stop.disabled = true;
  void send({ target: 'background', type: 'stop' })
    .then(() => open('sessions', false))
    .catch(() => {
      stop.disabled = false;
      failure(
        'Recording could not be stopped. Reopen the recording controls and try again.',
      );
    });
};
async function initialize(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await send({ target: 'background', type: 'sync-controls', tabId: tab?.id });
  const runtime = await chrome.storage.session.get('activeSession');
  const active = activeSchema.safeParse(runtime.activeSession);
  recording = active.success;
  sessionId = active.success ? active.data.id : undefined;
  target = active.success
    ? active.data.tabId
    : tab?.id && tab.url && /^https?:/.test(tab.url)
      ? tab.id
      : undefined;
  if (!recording) {
    if (target) await chrome.storage.session.set({ selectedTabId: target });
    else await chrome.storage.session.remove('selectedTabId');
  }
  const selected = target
    ? await chrome.tabs.get(target).catch(() => undefined)
    : undefined;
  node('popup-target', HTMLParagraphElement).textContent =
    selected?.title || 'Open a web app to begin';
  const stored = await chrome.storage.local.get([
    'settings',
    'providerVerification',
  ]);
  const settings = SettingsSchema.safeParse(stored.settings);
  ready =
    settings.success &&
    !!settings.data.key &&
    providerVerificationValid(
      stored.providerVerification,
      await keyFingerprint(settings.data.key),
    );
  node('popup-status', HTMLParagraphElement).textContent = recording
    ? 'Recording is running. Closing these controls keeps it going.'
    : ready
      ? 'AI connection ready · microphone checked before recording'
      : 'One-time setup: connect your own OpenRouter key.';
  prepare.textContent = recording
    ? 'Open recording controls ↗'
    : ready
      ? 'Prepare session ↗'
      : 'Set up your connection ↗';
  prepare.disabled = !target && ready;
  initialized = true;
  for (const id of ['open-settings', 'open-sessions'])
    node(id, HTMLButtonElement).disabled = false;
  stop.hidden = !recording;
  if (!target && ready)
    node('popup-hint', HTMLParagraphElement).textContent =
      'Browser settings, extension pages, and other restricted pages cannot be recorded. Open an ordinary web page first.';
}
void initialize().catch(() => failure());
