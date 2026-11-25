import { resolveFrameAssociations } from '../core/frame-associations';
import { sanitize } from '../core/sanitize';
import type { Finding, Frame, Session, SessionEvent } from '../core/schema';

interface SourceBase {
  key: string;
  id: string;
  time: number;
}
export type ReviewSource = SourceBase &
  (
    | { kind: 'transcript'; end: number; text: string }
    | { kind: 'marker'; label: 'Point mark' | 'Area mark'; page: string }
    | { kind: 'frame'; frame: Frame }
    | {
        kind: 'gap';
        label: 'Page details unavailable' | 'Capture gap';
        reason: string;
      }
  );

export interface ReviewImage {
  frame: Frame;
  provenance:
    'saved' | 'event-reference' | 'model-cited' | 'temporal-candidate';
  findingId?: string;
}

export type ReviewPage =
  | { kind: 'known'; url: string }
  | { kind: 'unknown' }
  | { kind: 'gap'; source: ReviewSource };

const unknownPage: ReviewPage = { kind: 'unknown' };
const pageGapReason =
  'Page context is unavailable. An origin change may require renewed site permission; video and microphone capture continue.';
const pageEvidence = new Set<SessionEvent['type']>([
  'context',
  'navigation',
  'point',
  'rectangle',
  'pointer',
  'click',
  'scroll',
]);
// Chromium's native clock can land a microsecond below a requested source time.
const mediaPrecisionMs = 0.002;
/**
 * Stored marks remain instants. Following shows one for a fixed review-only
 * window [time, time + markDisplayMs); this is not a derived mark duration.
 */
export const markDisplayMs = 2000;

function compareTime(
  a: SourceBase | SessionEvent,
  b: SourceBase | SessionEvent,
) {
  return a.time - b.time || a.id.localeCompare(b.id);
}

/** First entry strictly after the requested session time. */
function afterTime(entries: readonly { time: number }[], time: number): number {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if ((entries[middle]?.time ?? Infinity) <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}

function indexFindings(
  findings: Finding[],
  ids: (finding: Finding) => string[],
) {
  const index = new Map<string, Finding[]>();
  for (const finding of findings) {
    for (const id of new Set(ids(finding))) {
      const list = index.get(id);
      if (list) list.push(finding);
      else index.set(id, [finding]);
    }
  }
  return index;
}

export function makeReviewModel(
  session: Session,
  storedEvents: SessionEvent[],
  knownSecrets: string[] = [],
) {
  const cleanUrls = new Map<string, string>();
  function cleanUrl(url: string): string {
    const cached = cleanUrls.get(url);
    if (cached !== undefined) return cached;
    const cleaned = sanitize({ url }, knownSecrets).value.url;
    cleanUrls.set(url, cleaned);
    return cleaned;
  }
  const events: SessionEvent[] = storedEvents
    .filter(
      (event) =>
        event.sessionId === session.id &&
        (event.type === 'gap' || pageEvidence.has(event.type)),
    )
    .map((event) => {
      const { reason, navigation } = event.data;
      return {
        ...event,
        url: cleanUrl(event.url),
        data: { reason: reason ?? null, navigation: navigation ?? null },
      };
    })
    .sort(compareTime);
  const record: ReviewSource[] = [];
  const speech: (ReviewSource & { kind: 'transcript' })[] = [];
  const pageChanges: { time: number; page: ReviewPage; priority: number }[] =
    [];
  const pointSources: ReviewSource[] = [];
  const byEvent = new Map<string, Frame[]>();
  const quotes = indexFindings(session.findings, (finding) => finding.quoteIds);
  const citedEvents = indexFindings(
    session.findings,
    (finding) => finding.evidenceIds,
  );
  const associations = new Map<
    Finding,
    ReturnType<typeof resolveFrameAssociations>
  >();

  function changePage(time: number, page: ReviewPage, priority: number): void {
    const previous = pageChanges.at(-1);
    if (previous?.time !== time) {
      pageChanges.push({ time, page, priority });
      return;
    }
    if (priority > previous.priority) {
      previous.page = page;
      previous.priority = priority;
    } else if (
      priority === previous.priority &&
      previous.page.kind === 'known' &&
      page.kind === 'known' &&
      previous.page.url !== page.url
    ) {
      previous.page = unknownPage;
    }
  }

  for (const quote of session.transcript) {
    const text = sanitize(quote.text, knownSecrets).value;
    if (!text.trim()) continue;
    speech.push({
      key: `transcript:${quote.id}`,
      id: quote.id,
      kind: 'transcript',
      time: quote.start,
      end: quote.end,
      text,
    });
  }
  speech.sort(compareTime);
  let furthestEnd = -Infinity;
  const speechEnds = speech.map((entry) => {
    furthestEnd = Math.max(furthestEnd, entry.end);
    return furthestEnd;
  });

  for (const frame of session.frames) {
    record.push({
      key: `frame:${frame.id}`,
      id: frame.id,
      kind: 'frame',
      time: frame.time,
      frame,
    });
    for (const id of frame.eventIds) {
      const frames = byEvent.get(id);
      if (frames) frames.push(frame);
      else byEvent.set(id, [frame]);
    }
  }

  for (const event of events) {
    const base = { id: event.id, time: event.time };
    if (event.type === 'gap') {
      const pageGap = event.data.reason === pageGapReason;
      const source: ReviewSource = {
        ...base,
        key: `gap:${event.id}`,
        kind: 'gap',
        label: pageGap ? 'Page details unavailable' : 'Capture gap',
        reason:
          typeof event.data.reason === 'string'
            ? sanitize(event.data.reason, knownSecrets).value
            : 'A gap was recorded.',
      };
      record.push(source);
      if (pageGap) changePage(event.time, { kind: 'gap', source }, 3);
      continue;
    }
    if (event.type === 'point' || event.type === 'rectangle') {
      const source: ReviewSource = {
        ...base,
        key: `marker:${event.id}`,
        kind: 'marker',
        label: event.type === 'point' ? 'Point mark' : 'Area mark',
        page: event.url,
      };
      record.push(source);
      // Simultaneous marks share one display window; the first in order wins.
      if (pointSources.at(-1)?.time !== event.time) pointSources.push(source);
    }

    // Background navigation observes a URL but cannot establish page access.
    // Same-time content evidence can establish access while an explicit gap wins.
    if (
      event.type === 'navigation' &&
      typeof event.data.navigation !== 'string'
    )
      changePage(event.time, unknownPage, 0);
    else if (event.url)
      changePage(
        event.time,
        { kind: 'known', url: event.url },
        event.type === 'navigation' ||
          event.data.reason === 'page context initialized'
          ? 2
          : 1,
      );
  }

  function statementAt(time: number): ReviewSource | undefined {
    const lookup = time + mediaPrecisionMs;
    for (
      let index = afterTime(speech, lookup) - 1;
      index >= 0 && (speechEnds[index] ?? -Infinity) > lookup;
      index--
    ) {
      const entry = speech[index];
      if (entry && lookup < entry.end) return entry;
    }
    return undefined;
  }

  function pageAt(time: number): ReviewPage {
    return (
      pageChanges[afterTime(pageChanges, time + mediaPrecisionMs) - 1]?.page ??
      unknownPage
    );
  }

  /** Latest-starting mark whose fixed display window contains the time. */
  function markAt(time: number): ReviewSource | undefined {
    const lookup = time + mediaPrecisionMs;
    const point = pointSources[afterTime(pointSources, lookup) - 1];
    // Windows share one length, so an earlier mark cannot outlast a later one.
    return point && lookup < point.time + markDisplayMs ? point : undefined;
  }

  /**
   * Latest start wins: a mark overrides statements already running at its
   * instant until a later statement begins, which ends the mark's display.
   */
  function currentAt(time: number): ReviewSource | undefined {
    const mark = markAt(time);
    const latestStart =
      speech[afterTime(speech, time + mediaPrecisionMs) - 1]?.time ?? -Infinity;
    return mark && latestStart <= mark.time ? mark : statementAt(time);
  }

  function sourceAt(time: number): ReviewSource | undefined {
    const page = pageAt(time);
    return currentAt(time) ?? (page.kind === 'gap' ? page.source : undefined);
  }

  function imagesFor(source: ReviewSource): ReviewImage[] {
    if (source.kind === 'frame')
      return [{ frame: source.frame, provenance: 'saved' }];
    if (source.kind === 'gap') return [];

    const result = new Map<string, ReviewImage>();
    for (const frame of byEvent.get(source.id) ?? [])
      if (source.kind === 'marker')
        result.set(frame.id, { frame, provenance: 'event-reference' });
    const findings =
      (source.kind === 'transcript' ? quotes : citedEvents).get(source.id) ??
      [];
    for (const finding of findings) {
      let images = associations.get(finding);
      if (!images) {
        images = resolveFrameAssociations(
          { ...finding, page: cleanUrl(finding.page) },
          session.frames,
          events,
        );
        associations.set(finding, images);
      }
      for (const image of images) {
        // A finding can cite several independent marks. Only the matching anchor
        // or a directly stored event reference assigns an image to a specific mark.
        if (source.kind === 'marker' && image.anchorId !== source.id) continue;
        const previous = result.get(image.frame.id);
        if (
          previous &&
          !(
            previous.provenance === 'temporal-candidate' &&
            image.provenance === 'model-cited'
          )
        )
          continue;
        result.set(image.frame.id, {
          frame: image.frame,
          findingId: finding.id,
          provenance:
            image.provenance === 'model-cited'
              ? 'model-cited'
              : 'temporal-candidate',
        });
      }
    }
    return [...result.values()].sort(
      (a, b) =>
        Number(a.provenance === 'temporal-candidate') -
        Number(b.provenance === 'temporal-candidate'),
    );
  }

  const sources = [...speech, ...record].sort(compareTime);
  return {
    sources,
    speech,
    statementAt,
    markAt,
    currentAt,
    sourceAt,
    pageAt,
    imagesFor,
  };
}

export function transcriptionPending(session: Session): boolean {
  return session.audio.some(
    (segment) => !session.completedSegments.includes(segment.id),
  );
}

/** Truthful list note for a session without usable transcript text. */
export function missingTranscriptNote(session: Session): string {
  if (!session.audio.length)
    return 'No audio was saved for transcription in this session.';
  if (session.status === 'stopped')
    return 'The saved audio has not been transcribed yet.';
  if (transcriptionPending(session)) {
    if (session.status === 'processing')
      return 'Transcription is not complete yet. Text may appear when processing finishes.';
    if (session.status === 'failed')
      return 'Transcription did not complete. Saved audio may not be transcribed yet.';
  }
  return 'No transcript is available for this session.';
}

export function videoSeekTarget(
  sourceTime: number,
  nativeDuration: number,
  seekable: TimeRanges,
  retainedDuration: number,
): number | undefined {
  const seconds = sourceTime / 1000;
  if (!Number.isFinite(seconds) || seconds < 0 || Number.isNaN(nativeDuration))
    return undefined;
  if (Number.isFinite(nativeDuration) && seconds >= nativeDuration)
    return undefined;
  for (let index = 0; index < seekable.length; index++) {
    const end = seekable.end(index);
    // Recorder WebM can advertise [0, Infinity] even with a truncated tail.
    // Use the retained session duration only as a guard on such open-ended ranges.
    const limit = Number.isFinite(end) ? end : retainedDuration / 1000;
    if (seconds >= seekable.start(index) && seconds < limit) return seconds;
  }
  return undefined;
}
