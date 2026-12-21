import { resolveFrameAssociations } from './frame-associations';
import type { FrameAssociation } from './frame-associations';
import type { Finding, Session, SessionEvent } from './schema';

/** Exported annotation reference; images live beside the reports. */
export interface ExportAnnotation {
  frameId: string;
  markerId: string;
  status: 'drawn' | 'skipped';
  path?: string;
  detailPath?: string;
  reason?: string;
}
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface ReportElement {
  selector: string;
  tag: string;
  role: string;
  label: string;
  box: Region | null;
  styles: Record<string, string>;
  /** Identifying attributes captured at marker time (allowlisted names only). */
  attributes: Record<string, string>;
  /** Whether a form control had an associated label element; null if not applicable or unknown. */
  hasLabel: boolean | null;
  /** Geometry facts computed from captured boxes; never inferred causes. */
  facts: string[];
}
export interface ReportMarker {
  id: string;
  type: 'point' | 'rectangle';
  timeMs: number;
  url: string;
  /** CSS pixels in the viewport at marker time; a point has zero size. */
  region: Region | null;
  viewport: {
    width: number;
    height: number;
    scrollX: number;
    scrollY: number;
    devicePixelRatio: number | null;
    scale: number | null;
  } | null;
  selectedText: string | null;
  selectedTextTruncated: boolean;
  /** The selection left out form or hidden content, so it is not the whole selection. */
  selectedTextOmitted: { formContent: boolean; hiddenContent: boolean };
  theme: {
    colorScheme: string | null;
    dataTheme: string | null;
    systemPreference: string | null;
  };
  /** Frames captured because of this marker; empty if none was captured. */
  frameIds: string[];
  elements: ReportElement[];
  limitations: string[];
}
export interface ReportImage {
  frameId: string;
  timeMs: number;
  provenance: FrameAssociation['provenance'];
  /** Why the frame exists: a marker, the start of rectangle drawing, or periodic sampling. */
  capture: 'marker' | 'before-drawing' | 'sampled';
  anchorId: string | null;
  /** Markers this frame was captured for, independent of how the finding selected it. */
  capturedForMarkers: string[];
  original: string;
  /** One annotated copy per marker drawn on this frame; red marks are not part of the page. */
  markings: { markerId: string; annotated: string; detail?: string }[];
  notDrawn: { markerId: string; reason: string }[];
}
export interface ReportDiagnostic {
  id: string;
  kind: 'console' | 'network';
  timeMs: number;
  /** Milliseconds relative to the finding start. */
  offsetMs: number;
  level?: string;
  text?: string;
  stack?: unknown;
  method?: string;
  status?: number;
  error?: string;
  url: string;
}
export interface ReportEvent {
  id: string;
  type: SessionEvent['type'];
  timeMs: number;
  url: string;
  data: SessionEvent['data'];
}
export interface ReportFinding {
  id: string;
  title: string;
  /** AI-written summary; the statements are the primary evidence. */
  aiSummary: string;
  association: Finding['association'];
  startMs: number;
  endMs: number;
  page: string;
  recording: {
    path: string;
    startSeconds: number;
    endSeconds: number;
    link: string;
  };
  statements: { id: string; startMs: number; endMs: number; text: string }[];
  expectedBehavior: string | null;
  reproduction: string[];
  hypotheses: string[];
  markers: ReportMarker[];
  images: ReportImage[];
  citedEvents: ReportEvent[];
  /** Uncited diagnostics near the finding, listed by time only; never evidence. */
  nearbyDiagnostics: ReportDiagnostic[];
  nearbyDiagnosticsOmitted: number;
}
export interface ReportModel {
  schemaVersion: 2;
  generated: true;
  reviewed: false;
  session: {
    url: string;
    /** Wall-clock recording start, epoch milliseconds. */
    recordedAt: number;
    durationMs: number;
    findingCount: number;
    frameCount: number;
    diagnostics: boolean;
    models: Session['models'];
    notes: Session['notes'];
  };
  /** Every console error/warning and failed request in the session, listed once. */
  diagnostics: {
    items: Omit<ReportDiagnostic, 'offsetMs'>[];
    omitted: number;
  };
  findings: ReportFinding[];
  otherMarkers: ReportMarker[];
  gaps: { id: string; timeMs: number; reason: string; url: string }[];
  analysisLimits: { id: string; timeMs: number; data: SessionEvent['data'] }[];
  transcript: { id: string; startMs: number; endMs: number; text: string }[];
}

// Diagnostics this close to a finding are listed as context, never as evidence.
const DIAGNOSTIC_BEFORE_MS = 5000;
const DIAGNOSTIC_AFTER_MS = 5000;
const MAX_DIAGNOSTICS = 20;
const MAX_SESSION_DIAGNOSTICS = 200;
const ATTRIBUTES = [
  'id',
  'name',
  'type',
  'placeholder',
  'aria-label',
  'aria-labelledby',
  'aria-describedby',
  'data-testid',
];

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}
function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}
// Browser geometry carries float noise (310.33001708984375); 0.1 px is exact enough.
const round = (value: number) => Math.round(value * 10) / 10;
function region(value: unknown): Region | null {
  const data = record(value);
  const x = number(data.x);
  const y = number(data.y);
  if (x === undefined || y === undefined) return null;
  return {
    x: round(x),
    y: round(y),
    width: round(number(data.width) ?? 0),
    height: round(number(data.height) ?? 0),
  };
}
function facts(item: Record<string, unknown>, box: Region | null): string[] {
  const result: string[] = [];
  const parent = region(item.parentBox);
  // A parent without a box (display: contents) gives no meaningful comparison.
  if (box && parent && (parent.width > 0 || parent.height > 0)) {
    const beyond = {
      left: parent.x - box.x,
      right: box.x + box.width - (parent.x + parent.width),
      top: parent.y - box.y,
      bottom: box.y + box.height - (parent.y + parent.height),
    };
    for (const [side, px] of Object.entries(beyond))
      if (px >= 1)
        result.push(
          `extends ${Math.round(px)} px beyond its parent box on the ${side}`,
        );
  }
  const scroll = record(item.scroll);
  const pairs: [string, string, string][] = [
    ['width', 'clientWidth', 'wider'],
    ['height', 'clientHeight', 'taller'],
  ];
  for (const [size, client, word] of pairs) {
    const content = number(scroll[size]);
    const visible = number(scroll[client]);
    // Ignore subpixel rounding.
    if (content !== undefined && visible !== undefined && content - visible > 1)
      result.push(
        `content is ${word} than its box (scroll${size[0]!.toUpperCase()}${size.slice(1)} ${Math.round(content)} exceeds ${client} ${Math.round(visible)})`,
      );
  }
  return result;
}
function ratio(value: unknown): number | null {
  const parsed = number(value);
  return parsed === undefined ? null : Math.round(parsed * 100) / 100;
}
function marker(event: SessionEvent, frames: Session['frames']): ReportMarker {
  const viewport = record(event.data.viewport);
  const width = number(viewport.width);
  const height = number(viewport.height);
  // Edge whitespace comes from DOM indentation, not from the selection's meaning.
  const selection = text(event.data.selection).trim();
  return {
    id: event.id,
    type: event.type === 'rectangle' ? 'rectangle' : 'point',
    timeMs: event.time,
    url: event.url,
    region: region(event.data),
    viewport:
      width && height
        ? {
            width,
            height,
            scrollX: number(viewport.scrollX) ?? 0,
            scrollY: number(viewport.scrollY) ?? 0,
            devicePixelRatio: ratio(viewport.devicePixelRatio),
            scale: ratio(viewport.scale),
          }
        : null,
    selectedText: selection || null,
    selectedTextTruncated: event.data.selectionTruncated === true,
    selectedTextOmitted: {
      formContent: event.data.selectionOmittedFormContent === true,
      hiddenContent: event.data.selectionOmittedHiddenContent === true,
    },
    theme: {
      colorScheme: text(record(event.data.pageTheme).colorScheme) || null,
      dataTheme: text(record(event.data.pageTheme).dataTheme) || null,
      systemPreference: text(event.data.systemColorPreference) || null,
    },
    frameIds: frames
      .filter((frame) => frame.eventIds.includes(event.id))
      .map((frame) => frame.id),
    elements: (Array.isArray(event.data.candidates)
      ? event.data.candidates
      : []
    ).map((candidate) => {
      const item = record(candidate);
      const box = region(item.box);
      const attributes = record(item.attributes);
      return {
        selector: text(item.selector),
        tag: text(item.tag),
        role: text(item.role),
        label: text(item.label),
        box,
        attributes: Object.fromEntries(
          ATTRIBUTES.flatMap((name) =>
            text(attributes[name]) ? [[name, text(attributes[name])]] : [],
          ),
        ),
        hasLabel: typeof item.hasLabel === 'boolean' ? item.hasLabel : null,
        facts: facts(item, box),
        styles: Object.fromEntries(
          Object.entries(record(item.styles)).filter(
            (entry): entry is [string, string] => typeof entry[1] === 'string',
          ),
        ),
      };
    }),
    limitations: (Array.isArray(event.data.limitations)
      ? event.data.limitations
      : []
    ).filter((item): item is string => typeof item === 'string'),
  };
}
function isMarker(event: SessionEvent): boolean {
  return event.type === 'point' || event.type === 'rectangle';
}
function isProblem(event: SessionEvent): boolean {
  if (event.type === 'console')
    return ['error', 'assert', 'warning', 'warn'].includes(
      text(event.data.level),
    );
  if (event.type === 'network')
    return (number(event.data.status) ?? 0) >= 400 || !!text(event.data.error);
  return false;
}
function diagnostic(event: SessionEvent, start: number): ReportDiagnostic {
  const base = {
    id: event.id,
    timeMs: round(event.time),
    offsetMs: Math.round(event.time - start),
    url: event.url,
  };
  if (event.type === 'network')
    return {
      ...base,
      kind: 'network',
      method: text(event.data.method),
      status: number(event.data.status) ?? 0,
      ...(text(event.data.error) ? { error: text(event.data.error) } : {}),
    };
  return {
    ...base,
    kind: 'console',
    level: text(event.data.level),
    text: text(event.data.text),
    ...(Array.isArray(event.data.stack) && event.data.stack.length
      ? { stack: event.data.stack }
      : {}),
  };
}
const seconds = (ms: number) => Math.round(ms) / 1000;

function withoutOffset({
  offsetMs,
  ...item
}: ReportDiagnostic): Omit<ReportDiagnostic, 'offsetMs'> {
  void offsetMs;
  return item;
}
// Inside the finding first, then the closest; the kept items stay in time order.
function nearby(
  sorted: SessionEvent[],
  issue: Finding,
  citedIds: Set<string>,
): Pick<ReportFinding, 'nearbyDiagnostics' | 'nearbyDiagnosticsOmitted'> {
  const distance = (event: SessionEvent) =>
    event.time < issue.start
      ? issue.start - event.time
      : Math.max(0, event.time - issue.end);
  const all = sorted.filter(
    (event) =>
      !citedIds.has(event.id) &&
      isProblem(event) &&
      event.time >= issue.start - DIAGNOSTIC_BEFORE_MS &&
      event.time <= issue.end + DIAGNOSTIC_AFTER_MS,
  );
  const kept = new Set(
    [...all]
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, MAX_DIAGNOSTICS),
  );
  return {
    nearbyDiagnostics: all
      .filter((event) => kept.has(event))
      .map((event) => diagnostic(event, issue.start)),
    nearbyDiagnosticsOmitted: all.length - kept.size,
  };
}

/** One denormalized, sanitized model that both report renderers and findings.json use. */
export function buildReportModel(
  session: Session,
  events: SessionEvent[],
  annotations: Map<string, ExportAnnotation[]> = new Map(),
): ReportModel {
  const sorted = [...events].sort(
    (a, b) => a.time - b.time || a.id.localeCompare(b.id),
  );
  const byId = new Map(sorted.map((event) => [event.id, event]));
  const findings = session.findings.map((issue): ReportFinding => {
    const issueAnnotations = annotations.get(issue.id) ?? [];
    const cited = issue.evidenceIds
      .map((id) => byId.get(id))
      .filter((event): event is SessionEvent => event !== undefined);
    const citedIds = new Set(cited.map((event) => event.id));
    return {
      id: issue.id,
      title: issue.title,
      aiSummary: issue.description,
      association: issue.association,
      startMs: round(issue.start),
      endMs: round(issue.end),
      page: issue.page,
      recording: {
        path: 'recording.webm',
        startSeconds: seconds(issue.start),
        endSeconds: seconds(issue.end),
        link: `recording.webm#t=${seconds(issue.start)}${issue.end > issue.start ? `,${seconds(issue.end)}` : ''}`,
      },
      statements: issue.quoteIds.flatMap((id) => {
        const quote = session.transcript.find((item) => item.id === id);
        return quote
          ? [
              {
                id: quote.id,
                startMs: quote.start,
                endMs: quote.end,
                text: quote.text.trim(),
              },
            ]
          : [];
      }),
      expectedBehavior: issue.expectedBehavior,
      reproduction: issue.reproduction,
      hypotheses: issue.hypotheses,
      markers: cited
        .filter(isMarker)
        .map((event) => marker(event, session.frames)),
      images: resolveFrameAssociations(issue, session.frames, sorted).map(
        ({ frame, provenance, anchorId }) => {
          const own = issueAnnotations.filter(
            (item) => item.frameId === frame.id,
          );
          return {
            frameId: frame.id,
            timeMs: frame.time,
            provenance,
            capture:
              frame.trigger === 'marker'
                ? 'marker'
                : frame.trigger === 'marker-intent'
                  ? 'before-drawing'
                  : 'sampled',
            anchorId: anchorId ?? null,
            capturedForMarkers: [...frame.eventIds],
            original: frame.path,
            markings: own.flatMap((item) =>
              item.path
                ? [
                    {
                      markerId: item.markerId,
                      annotated: item.path,
                      ...(item.detailPath ? { detail: item.detailPath } : {}),
                    },
                  ]
                : [],
            ),
            notDrawn: own
              .filter((item) => item.status === 'skipped')
              .map((item) => ({
                markerId: item.markerId,
                reason: item.reason ?? 'Not drawn.',
              })),
          };
        },
      ),
      citedEvents: cited
        .filter((event) => !isMarker(event))
        .map(({ id, type, time, url, data }) => ({
          id,
          type,
          timeMs: time,
          url,
          data,
        })),
      ...nearby(sorted, issue, citedIds),
    };
  });
  const citedIds = new Set(
    session.findings.flatMap((item) => item.evidenceIds),
  );
  const problems = sorted.filter(isProblem);
  return {
    schemaVersion: 2,
    generated: true,
    reviewed: false,
    session: {
      url: session.url,
      recordedAt: session.startedAt,
      durationMs: Math.round(session.duration),
      findingCount: session.findings.length,
      frameCount: session.frames.length,
      diagnostics: session.diagnostics,
      models: session.models,
      notes: session.notes,
    },
    diagnostics: {
      items: problems
        .slice(0, MAX_SESSION_DIAGNOSTICS)
        .map((event) => withoutOffset(diagnostic(event, 0))),
      omitted: Math.max(0, problems.length - MAX_SESSION_DIAGNOSTICS),
    },
    findings,
    otherMarkers: sorted
      .filter((event) => isMarker(event) && !citedIds.has(event.id))
      .map((event) => marker(event, session.frames)),
    gaps: sorted
      .filter((event) => event.type === 'gap')
      .map((event) => ({
        id: event.id,
        timeMs: event.time,
        reason: text(event.data.reason),
        url: event.url,
      })),
    analysisLimits: sorted
      .filter(
        (event) =>
          event.type === 'status' &&
          event.data.kind === 'analysis-context-limit',
      )
      .map((event) => ({ id: event.id, timeMs: event.time, data: event.data })),
    transcript: session.transcript.map((quote) => ({
      id: quote.id,
      startMs: quote.start,
      endMs: quote.end,
      text: quote.text.trim(),
    })),
  };
}
