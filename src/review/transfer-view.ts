import { transferOverview } from '../core/pipeline';
import { sanitize } from '../core/sanitize';
import { MODELS, type Session, type SessionEvent } from '../core/schema';

export interface TransferField {
  label: string;
  value: string;
}
export interface TransferItem {
  icon: 'audio' | 'frames' | 'diagnostics';
  title: string;
  detail: string;
  count: string;
}
/** Everything the transfer review shows; consent is bound to this exact content. */
export interface TransferView {
  sessionLabel: string;
  title: string;
  lead: string;
  sentTitle: string;
  duration: string;
  address: string;
  scope: string;
  items: TransferItem[];
  plan: string;
  context: TransferField[];
  textCheck: { title: string; kinds: string; detail: string };
  models: TransferField[];
}
export type TransferPresentation =
  | { kind: 'overview'; view: TransferView }
  | { kind: 'unavailable'; message: string };

/** What optional diagnostics record; mirrors the debugger listeners in background.ts. */
export const DIAGNOSTICS_SCOPE =
  'Console messages and errors (level, text, stack locations) and network request metadata (URL, method, status, timing, error text). No request or response bodies or headers. URLs may contain query parameters.';
/** Names a session by its project, or by the tested host when none was given. */
export function sessionTitle(project: string, url: string): string {
  if (project.trim()) return project.trim();
  try {
    return new URL(url).host || 'Untitled session';
  } catch {
    return 'Untitled session';
  }
}
/** Images per analysis batch; see selectFrames in core/pipeline.ts. */
const FRAMES_PER_BATCH = 12;

export function clock(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}

/**
 * Builds the transfer review from saved data only. Without readable events the
 * overview is unavailable, so analysis cannot be consented to on partial context.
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
  const total = overview.audioSegments;
  const pending = overview.pendingAudioSegments;
  const notes = sanitize(session.notes, [key]).value;
  const matches = Object.values(overview.counts).reduce(
    (sum, count) => sum + count,
    0,
  );
  const audio: TransferItem = !total
    ? {
        icon: 'audio',
        title: 'Microphone audio',
        detail: 'No audio was saved for this session.',
        count: 'None',
      }
    : complete || !pending
      ? {
          icon: 'audio',
          title: 'Microphone audio',
          detail: 'Already transcribed; audio is not sent again.',
          count: 'Retained',
        }
      : {
          icon: 'audio',
          title: 'Microphone audio',
          detail:
            'For timestamped transcription. Raw speech may contain sensitive information.',
          count:
            pending === total
              ? clock(session.duration)
              : `${pending} of ${total} segments`,
        };
  return {
    kind: 'overview',
    view: {
      sessionLabel: `Session ${session.id}`,
      title: sessionTitle(notes.project, session.url),
      lead: complete ? 'Sent for analysis.' : 'Review before you send.',
      sentTitle: complete ? 'What was sent' : 'What will be sent',
      duration: clock(session.duration),
      address: sanitize(session.url, [key]).value,
      scope: complete
        ? 'No further transfers'
        : !total
          ? 'Selected frames and context'
          : !pending
            ? 'Remaining analysis only'
            : 'Audio, selected frames and context',
      items: [
        audio,
        {
          icon: 'frames',
          title: 'Selected frames & transcript',
          detail: `For finding analysis, with marker details (element text, attributes and measured styles, selected text), interaction events (clicks, pointer, scrolling, navigation) and page URLs. Up to ${FRAMES_PER_BATCH} frames per batch, plus detail crops of marked frames.`,
          count: `${overview.availableFrames} ${overview.availableFrames === 1 ? 'frame' : 'frames'} retained`,
        },
        session.diagnostics
          ? {
              icon: 'diagnostics',
              title: 'Optional diagnostics included',
              detail: DIAGNOSTICS_SCOPE,
              count: 'On',
            }
          : {
              icon: 'diagnostics',
              title: 'Optional diagnostics excluded',
              detail: 'No console or network metadata in this session.',
              count: 'Off',
            },
      ],
      plan: complete
        ? 'Analysis complete. No further transfers are planned.'
        : `Remaining transfers: ${pending} audio segment(s) to transcribe and ${overview.pendingAnalysisBatches} evidence batch(es) to analyze. Completed steps are reused. Each remaining analysis batch sends up to ${FRAMES_PER_BATCH} selected images, plus an enlarged detail crop for each marked frame (marker images at full capture resolution, with the marker drawn in red), sanitized transcript, and limited page/diagnostic context.`,
      context: [
        { label: 'Session note', value: notes.objective },
        { label: 'Project', value: notes.project },
        { label: 'Environment', value: notes.environment },
        { label: 'Build / commit', value: notes.reference },
      ].filter((field) => field.value.trim()),
      textCheck: {
        title: `Text check: ${matches} detected ${matches === 1 ? 'match' : 'matches'} removed`,
        kinds: Object.entries(overview.counts)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([kind, count]) => `${kind}: ${count}`)
          .join(' · '),
        detail:
          'The returned transcript is checked again before analysis. Text matching cannot detect every secret. Images and audio are not automatically checked or anonymized. The local video may still contain sensitive content.',
      },
      models: [
        { label: 'Transcription model', value: MODELS.transcription },
        { label: 'Analysis model', value: MODELS.analysis },
      ],
    },
  };
}

export type DecisionStep =
  | 'review'
  | 'interrupted'
  | 'analyzing'
  | 'elsewhere'
  | 'complete'
  | 'empty'
  | 'silent';
/** What the decision rail says at each step, so it never asks for a past decision. */
export function decisionCopy(step: DecisionStep): {
  eyebrow: string;
  title: string;
  text: string;
} {
  if (step === 'analyzing')
    return {
      eyebrow: 'In progress',
      title: 'Analyzing your session',
      text: 'Keep this workspace open. Completed steps are saved for retry.',
    };
  if (step === 'elsewhere')
    return {
      eyebrow: 'In progress',
      title: 'Analysis is running in another tab',
      text: 'Keep that workspace open. The results appear here when it finishes.',
    };
  if (step === 'interrupted')
    return {
      eyebrow: 'Your call',
      title: 'Analysis was interrupted',
      text: 'The workspace closed before it finished. Completed steps are saved; the step that was running starts again. Confirm the remaining transfer to continue.',
    };
  if (step === 'silent')
    return {
      eyebrow: 'Your report',
      title: 'No speech was recognized',
      text: 'Findings come from what you say; markers alone do not create any. Review the recording to hear whether your microphone was picked up, then record again.',
    };
  if (step === 'empty')
    return {
      eyebrow: 'Your report',
      title: 'No findings generated',
      text: 'The analysis found nothing to report in your statements. You can still download the ZIP or review the recording.',
    };
  if (step === 'complete')
    return {
      eyebrow: 'Your report',
      title: 'Findings are ready',
      text: 'Check them against your statements, then download the ZIP for your coding agent. Keep this workspace open while it is prepared.',
    };
  return {
    eyebrow: 'Your call',
    title: 'Ready for analysis?',
    text: 'Give permission to send the listed scope to OpenRouter, or keep this session on your device.',
  };
}

export interface AnalysisState {
  status: Session['status'];
  audio: number;
  frames: number;
  retryable: boolean;
  key: boolean;
  unsavedKey: boolean;
  recordingActive: boolean;
  /** Whether the transfer overview for this session and key is on screen. */
  overview: 'shown' | 'loading' | 'unavailable';
}
/** Why analysis cannot start, in the order a user would resolve it; undefined when it can. */
export function analysisBlocker(state: AnalysisState): string | undefined {
  if (state.recordingActive || state.status === 'recording')
    return 'Stop the recording before analysis.';
  if (state.status === 'complete')
    return 'Analysis is complete. Review the findings or download the ZIP.';
  if (!state.audio || !state.frames)
    return 'No usable audio or video was saved, so this session cannot be analyzed.';
  if (!state.retryable)
    return 'The last failure cannot be retried. Start a new recording.';
  if (!state.key) return 'Add your OpenRouter key in Settings before analysis.';
  if (state.unsavedKey)
    return 'Save your key change in Settings before analysis.';
  if (state.overview === 'unavailable')
    return 'The transfer overview could not be read. Refresh the session.';
  if (state.overview === 'loading')
    return 'Wait for the transfer overview to load before analysis.';
  return undefined;
}

interface ConsentScope {
  sessionId: string;
  key: string;
  view: TransferView;
}

/**
 * Explicit, in-memory consent to one shown overview. Any change to the session,
 * key or overview content withdraws it. It is never persisted.
 */
export class TransferConsent {
  #shown: { sessionId: string; key: string; signature: string } | undefined;
  #given = false;

  /** Records the overview on screen; returns true when it differs from before. */
  show(scope: ConsentScope | undefined): boolean {
    const next = scope && {
      sessionId: scope.sessionId,
      key: scope.key,
      signature: JSON.stringify(scope.view),
    };
    const changed =
      next?.sessionId !== this.#shown?.sessionId ||
      next?.key !== this.#shown?.key ||
      next?.signature !== this.#shown?.signature;
    if (changed) {
      this.#shown = next;
      this.#given = false;
    }
    return changed;
  }
  give(): void {
    this.#given = this.#shown !== undefined;
  }
  withdraw(): void {
    this.#given = false;
  }
  get given(): boolean {
    return this.#given;
  }
  /** True when an overview for this session and key is on screen. */
  shows(sessionId: string, key: string): boolean {
    return this.#shown?.sessionId === sessionId && this.#shown.key === key;
  }
  holds(sessionId: string, key: string): boolean {
    return this.#given && this.shows(sessionId, key);
  }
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
  ...content: Node[]
): HTMLElement {
  const section = node('section', 'transfer-chapter');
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
    list.append(
      node('dt', undefined, entry.label),
      node('dd', undefined, entry.value),
    );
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
    node('p', 'transfer-session-label', view.sessionLabel),
    node('p', 'transfer-lead', view.lead),
    page,
    node('p', 'transfer-address', view.address),
  );

  const items = node('ul', 'transfer-payload');
  for (const item of view.items) {
    const row = node('li');
    const icon = node(
      'span',
      `transfer-payload-icon transfer-payload-icon--${item.icon}`,
      item.icon === 'audio' ? '◉' : item.icon === 'frames' ? '▧' : '≡',
    );
    icon.setAttribute('aria-hidden', 'true');
    const text = node('div');
    text.append(
      node('h3', undefined, item.title),
      node('p', undefined, item.detail),
    );
    row.append(icon, text, node('span', 'transfer-count', item.count));
    items.append(row);
  }

  const context = node('div', 'transfer-context');
  const disclosure = node('details', 'transfer-context-details');
  disclosure.append(
    node('summary', undefined, 'Inspect context & sources'),
    fields('transfer-fields', [
      ...view.context,
      { label: 'Page', value: view.address },
    ]),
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

  const route = node('p', 'transfer-route');
  const arrow = node('span', undefined, '→');
  arrow.setAttribute('aria-hidden', 'true');
  route.append(
    node('span', undefined, 'This device'),
    arrow,
    node('span', 'sr-only', 'to'),
    node('strong', undefined, 'OpenRouter'),
    node('span', 'transfer-key-tag', 'Your API key'),
  );

  container.replaceChildren(
    chapter(1, 'Your session', intro),
    chapter(
      2,
      view.sentTitle,
      node('p', 'transfer-scope', view.scope),
      items,
      node('p', 'transfer-plan', view.plan),
      context,
      check,
    ),
    chapter(
      3,
      'Where it goes',
      route,
      node(
        'p',
        undefined,
        'Requests use your configured provider and may incur usage charges. OpenRouter routes requests to the providers that host the models below; their data policies apply.',
      ),
      fields('transfer-models', view.models),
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
