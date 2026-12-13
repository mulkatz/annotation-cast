import { transferOverview } from '../core/pipeline';
import { sanitize } from '../core/sanitize';
import { MODELS, type Session, type SessionEvent } from '../core/schema';

export interface TransferItem {
  icon: '◉' | '▧' | '≡';
  title: string;
  detail: string;
  count: string;
}
export interface TransferField {
  label: string;
  value: string;
}
/** Everything the transfer review shows; consent is bound to this exact content. */
export interface TransferView {
  kind: 'overview';
  sessionLabel: string;
  title: string;
  duration: string;
  address: string;
  scopeLabel: string;
  items: TransferItem[];
  plan: string;
  context: TransferField[];
  textCheck: { title: string; kinds: string; detail: string };
  destination: { provider: string; note: string; models: TransferField[] };
}
export type TransferPresentation =
  | TransferView
  | { kind: 'unavailable'; message: string };

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

function clock(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

/**
 * Builds the transfer review from saved data only. Missing events make the
 * overview unavailable, so analysis cannot be consented to on partial context.
 */
export function transferView(
  session: Session,
  events: SessionEvent[] | undefined,
  key: string,
): TransferPresentation {
  if (!events)
    return {
      kind: 'unavailable',
      message:
        'The transfer overview is unavailable because the saved events could not be read. Refresh the session before starting analysis.',
    };
  const overview = transferOverview(session, events, key);
  const complete = session.status === 'complete';
  const pendingAudio = overview.pendingAudioSegments;
  const totalAudio = overview.audioSegments;
  const notes = sanitize(session.notes, [key]).value;
  const matches = Object.values(overview.counts).reduce(
    (sum, count) => sum + count,
    0,
  );
  const audio: TransferItem = !totalAudio
    ? {
        icon: '◉',
        title: 'Microphone audio',
        detail: 'No audio was saved for this session.',
        count: 'None',
      }
    : complete || !pendingAudio
      ? {
          icon: '◉',
          title: 'Microphone audio',
          detail: 'Already transcribed; audio is not sent again.',
          count: 'Retained',
        }
      : {
          icon: '◉',
          title: 'Microphone audio',
          detail:
            'For timestamped transcription. Raw speech may contain sensitive information.',
          count:
            pendingAudio === totalAudio
              ? plural(totalAudio, 'segment')
              : `${pendingAudio} of ${plural(totalAudio, 'segment')}`,
        };
  return {
    kind: 'overview',
    sessionLabel: `Session ${session.id} · ${session.status}`,
    title: notes.project.trim() || 'Untitled session',
    duration: clock(session.duration),
    address: sanitize(session.url, [key]).value,
    scopeLabel: complete
      ? 'No further transfers'
      : totalAudio && !pendingAudio
        ? 'Remaining analysis only'
        : 'Audio, selected frames and context',
    items: [
      audio,
      {
        icon: '▧',
        title: 'Selected frames & transcript',
        detail:
          'For finding analysis, with marker context and page URLs. Each analysis batch sends up to 12 selected images, the sanitized transcript, and limited page/diagnostic context.',
        count: plural(overview.availableFrames, 'frame'),
      },
      session.diagnostics
        ? {
            icon: '≡',
            title: 'Optional diagnostics included',
            detail:
              'Console and network metadata only. No bodies, headers or form values.',
            count: 'On',
          }
        : {
            icon: '≡',
            title: 'Optional diagnostics excluded',
            detail: 'No console or network metadata in this session.',
            count: 'Off',
          },
    ],
    plan: complete
      ? 'Analysis complete. No further transfers are planned.'
      : `Remaining transfers: ${plural(pendingAudio, 'audio segment')} to transcribe and ${plural(overview.pendingAnalysisBatches, 'evidence batch', 'evidence batches')} to analyze. Completed steps are reused.`,
    context: (
      [
        { label: 'Session note', value: notes.objective },
        { label: 'Project', value: notes.project },
        { label: 'Environment', value: notes.environment },
        { label: 'Build / commit', value: notes.reference },
      ] satisfies TransferField[]
    ).filter((field) => field.value.trim()),
    textCheck: {
      title: `Text check: ${plural(matches, 'detected match', 'detected matches')} removed`,
      kinds: Object.entries(overview.counts)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([kind, count]) => `${kind}: ${count}`)
        .join(' · '),
      detail:
        'The returned transcript is checked again before analysis. Text matching cannot detect every secret. Images and audio are not automatically checked or anonymized. The local video may still contain sensitive content.',
    },
    destination: {
      provider: 'OpenRouter',
      note: 'Requests use your configured provider and may incur usage charges.',
      models: [
        { label: 'Transcription model', value: MODELS.transcription },
        { label: 'Analysis model', value: MODELS.analysis },
      ],
    },
  };
}

/** What the user acknowledged, or what the overview currently shows. */
export interface ConsentScope {
  sessionId: string;
  key: string;
  signature: string;
}
/** Consent holds only for the exact session, key and overview content shown. */
export function consentHolds(
  acknowledged: ConsentScope | undefined,
  shown: ConsentScope | undefined,
): boolean {
  return Boolean(
    acknowledged &&
    shown &&
    acknowledged.sessionId === shown.sessionId &&
    acknowledged.key === shown.key &&
    acknowledged.signature === shown.signature,
  );
}

function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function chapter(
  number: number,
  title: string,
  kind: string,
  ...content: Node[]
): HTMLElement {
  const section = node('section', `transfer-chapter transfer-${kind}`);
  const headingId = `transfer-chapter-${number}`;
  section.setAttribute('aria-labelledby', headingId);
  const heading = node('div', 'transfer-chapter-heading');
  const badge = node('span', 'transfer-number', String(number));
  badge.setAttribute('aria-hidden', 'true');
  const h2 = node('h2', undefined, title);
  h2.id = headingId;
  heading.append(badge, h2);
  const body = node('div', 'transfer-chapter-body');
  body.append(...content);
  section.append(heading, body);
  return section;
}

function fields(className: string, entries: TransferField[]): HTMLElement {
  const list = node('dl', className);
  for (const entry of entries)
    list.append(node('dt', undefined, entry.label), node('dd', undefined, entry.value));
  return list;
}

/** Renders the three review chapters with text nodes only; no markup from data. */
export function renderTransferView(
  container: HTMLElement,
  view: TransferView,
): void {
  const intro = node('div', 'transfer-intro');
  const page = node('p', 'transfer-page', view.title);
  page.append(node('span', 'transfer-duration', view.duration));
  intro.append(
    node('span', 'transfer-session-label', view.sessionLabel),
    node('p', 'transfer-lead', 'Review before you send.'),
    page,
    node('p', 'transfer-address', view.address),
  );

  const items = node('ul', 'transfer-payload');
  for (const item of view.items) {
    const row = node('li');
    const icon = node('span', 'transfer-payload-icon', item.icon);
    icon.setAttribute('aria-hidden', 'true');
    const text = node('div');
    text.append(node('h3', undefined, item.title), node('p', undefined, item.detail));
    row.append(icon, text, node('span', 'transfer-count', item.count));
    items.append(row);
  }

  const context = node('div', 'transfer-context');
  const disclosure = node('details', 'ac-disclosure transfer-context-details');
  disclosure.append(node('summary', undefined, 'Inspect context & sources'));
  disclosure.append(
    view.context.length
      ? fields('transfer-fields', view.context)
      : node('p', undefined, 'No session context was added.'),
    fields('transfer-fields', [{ label: 'Page', value: view.address }]),
  );
  context.append(
    node('h3', undefined, 'Included context'),
    node(
      'p',
      undefined,
      'Session note, project, environment and build reference, where added. Sanitized session notes are sent as analysis context and included in the export. Manual context is supplied by you, not observed from the page.',
    ),
    disclosure,
  );

  const check = node('section', 'transfer-check');
  check.setAttribute('aria-labelledby', 'transfer-text-check');
  const checkTitle = node('h3', undefined, view.textCheck.title);
  checkTitle.id = 'transfer-text-check';
  check.append(checkTitle);
  if (view.textCheck.kinds)
    check.append(node('p', 'transfer-kinds', view.textCheck.kinds));
  check.append(node('p', undefined, view.textCheck.detail));

  const route = node('div', 'transfer-route');
  const arrow = node('span', undefined, '→');
  arrow.setAttribute('aria-hidden', 'true');
  const provider = node('strong', undefined, `${view.destination.provider} `);
  provider.append(node('span', 'transfer-byok', 'BYOK'));
  route.append(
    node('span', undefined, 'This device'),
    arrow,
    node('span', 'sr-only', 'to'),
    provider,
  );

  container.replaceChildren(
    chapter(1, 'Your session', 'session', intro),
    chapter(
      2,
      'What will be sent',
      'scope',
      node('p', 'transfer-scope-label', view.scopeLabel),
      items,
      node('p', 'transfer-plan', view.plan),
      context,
      check,
    ),
    chapter(
      3,
      'Where it goes',
      'destination',
      route,
      node('p', undefined, view.destination.note),
      fields('transfer-models', view.destination.models),
    ),
  );
}

/** Replaces the chapters with a single status message. */
export function renderTransferMessage(
  container: HTMLElement,
  message: string,
): void {
  container.replaceChildren(node('p', 'transfer-message', message));
}
