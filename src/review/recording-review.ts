import { sanitize } from '../core/sanitize';
import type { Session } from '../core/schema';
import { getEvents, getMedia } from '../core/store';
import { bindMediaClock } from './media-clock';
import {
  makeReviewModel,
  missingTranscriptNote,
  transcriptionPending,
  videoSeekTarget,
  type ReviewImage,
  type ReviewSource,
} from './model';

function node<T extends HTMLElement>(
  id: string,
  type: { new (...args: never[]): T },
): T {
  const result = document.getElementById(id);
  if (!(result instanceof type))
    throw new Error(`Missing interface element: ${id}`);
  return result;
}

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function timeLabel(ms: number, precise = false): string {
  const whole = Math.floor(ms);
  const minutes = Math.floor(whole / 60_000);
  const seconds = Math.floor((whole % 60_000) / 1000);
  const time = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return precise ? `${time}.${String(whole % 1000).padStart(3, '0')}` : time;
}

function sourceTime(source: ReviewSource): string {
  const start = timeLabel(source.time, true);
  return source.kind === 'transcript' && source.end > source.time
    ? `${start}–${timeLabel(source.end, true)}`
    : start;
}

function sourceLabel(source: ReviewSource): string {
  if (source.kind === 'transcript') return 'Statement';
  if (source.kind === 'frame') return 'Saved image';
  return source.label;
}

function imageLabel(image: ReviewImage): string {
  return `Image · ${timeLabel(image.frame.time, true)}`;
}

function imageProvenance(image: ReviewImage): string {
  switch (image.provenance) {
    case 'saved':
      return 'Recorded image sample.';
    case 'event-reference':
      return 'The saved image references this mark.';
    case 'model-cited':
      return `Model-cited image for ${image.findingId}. The finding links this image and statement.`;
    case 'temporal-candidate':
      return `Temporal candidate for ${image.findingId}. Visual support is unconfirmed.`;
  }
}

function reviewStatus(session: Session): string {
  const partial =
    session.status === 'interrupted' ||
    session.failures?.some((failure) =>
      ['setup', 'capture', 'finalization'].includes(failure.phase),
    );
  const processing =
    session.status === 'processing' || session.status === 'failed'
      ? transcriptionPending(session)
        ? 'Analysis is incomplete and transcription is not complete yet. You can inspect any retained sources.'
        : 'Analysis is incomplete. You can inspect any retained sources.'
      : session.status === 'stopped'
        ? 'Analysis has not started.'
        : session.status === 'interrupted'
          ? 'Transcription may be incomplete.'
          : '';
  return [partial ? 'This recording may be incomplete.' : '', processing]
    .filter(Boolean)
    .join(' ');
}

interface PendingJump {
  time: number;
  target: number;
  /** Native position before the jump, restored if the jump fails. */
  previous: number;
  /** Whether playback was running and should resume after a restore. */
  resume: boolean;
  stage: 'jump' | 'awaiting-end' | 'restore' | 'resume';
  showStatus: boolean;
  timer: ReturnType<typeof setTimeout>;
}

export function openRecordingReview(
  host: HTMLElement,
  session: Session,
  knownSecrets: string[],
  back: () => void,
): () => void {
  const template = node('recording-review-template', HTMLTemplateElement);
  host.append(template.content.cloneNode(true));
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const heading = node('review-heading', HTMLHeadingElement);
  const title = node('review-session-title', HTMLParagraphElement);
  const sessionStatus = node('review-session-state', HTMLParagraphElement);
  const video = node('review-video', HTMLVideoElement);
  const videoClock = node('review-video-clock', HTMLSpanElement);
  const videoPlaceholder = node('review-video-placeholder', HTMLDivElement);
  const videoStatus = node('review-video-state', HTMLParagraphElement);
  const pageContext = node('review-page-context', HTMLParagraphElement);
  const list = node('review-transcript', HTMLDivElement);
  const listHeading = node('review-transcript-title', HTMLHeadingElement);
  const images = node('review-images', HTMLButtonElement);
  const contextHeading = node('review-context-heading', HTMLDivElement);
  const contextTitle = node('review-source-title', HTMLHeadingElement);
  const mode = node('review-mode', HTMLParagraphElement);
  const follow = node('review-follow', HTMLButtonElement);
  const jump = node('review-jump', HTMLButtonElement);
  const jumpStatus = node('review-jump-status', HTMLParagraphElement);
  const jumpRow = node('review-jump-row', HTMLDivElement);
  const detail = node('review-detail', HTMLDivElement);
  const viewer = node('review-viewer', HTMLDialogElement);
  const viewerTitle = node('review-viewer-title', HTMLHeadingElement);
  const viewerCaption = node('review-viewer-caption', HTMLParagraphElement);
  const viewerImage = node('review-viewer-image', HTMLImageElement);
  const viewerFit = node('review-viewer-fit', HTMLButtonElement);
  const viewerOriginal = node('review-viewer-original', HTMLButtonElement);
  const viewerStage = node('review-viewer-stage', HTMLDivElement);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 760px)');
  let model: ReturnType<typeof makeReviewModel> | undefined;
  let showImages = false;
  let rows = new Map<string, HTMLButtonElement>();
  let position = 0;
  let following = true;
  let automaticListScroll = 0;
  let selectedSource: ReviewSource | undefined;
  let activeRow: HTMLButtonElement | undefined;
  let selectedRow: HTMLButtonElement | undefined;
  let detailKey = '';
  let gapTranscript: HTMLParagraphElement | undefined;
  let imageUrl: string | undefined;
  let imageVersion = 0;
  let videoUrl: string | undefined;
  let videoUnavailable = false;
  let animation: Animation | undefined;
  let viewerReading:
    | { trigger: HTMLButtonElement; y: number; detail: number; list: number }
    | undefined;
  let pendingSeek: PendingJump | undefined;

  const project = sanitize(session.notes.project, knownSecrets).value.trim();
  title.textContent = project || 'Saved session';
  sessionStatus.textContent = reviewStatus(session);
  sessionStatus.hidden = !sessionStatus.textContent;
  heading.focus({ preventScroll: true });

  function paragraph(text: string): HTMLParagraphElement {
    const element = document.createElement('p');
    element.textContent = text;
    return element;
  }

  function clearAnimation(): void {
    animation?.cancel();
    animation = undefined;
  }

  function updateMode(): void {
    setText(mode, following ? 'Following video' : 'Reading selection');
    follow.hidden = following;
    jumpRow.hidden = following || !selectedSource;
    if (gapTranscript) gapTranscript.hidden = !following;
    if (selectedSource)
      jump.setAttribute(
        'aria-label',
        `Jump to video time ${timeLabel(selectedSource.time, true)}`,
      );
  }

  function holdSelection(): void {
    if (!following) return;
    following = false;
    clearAnimation();
    updateMode();
  }

  function updateRows(statement?: ReviewSource, scroll = false): void {
    const next = statement ? rows.get(statement.key) : undefined;
    if (next !== activeRow) {
      activeRow?.removeAttribute('aria-current');
      next?.setAttribute('aria-current', 'time');
      activeRow = next;
    }
    const choice =
      !following && selectedSource ? rows.get(selectedSource.key) : undefined;
    if (choice !== selectedRow) {
      selectedRow?.setAttribute('aria-pressed', 'false');
      choice?.setAttribute('aria-pressed', 'true');
      selectedRow = choice;
    }
    if (scroll && next) {
      const row = next.getBoundingClientRect();
      const viewport = list.getBoundingClientRect();
      if (row.top < viewport.top || row.bottom > viewport.bottom) {
        list.scrollTop += row.top - viewport.top;
        automaticListScroll = list.scrollTop;
      }
    }
  }

  function renderRows(): void {
    setText(listHeading, showImages ? 'Saved images' : 'Transcript & marks');
    setText(images, showImages ? 'Transcript' : 'Saved images');
    images.hidden = !session.frames.length;
    const fragment = document.createDocumentFragment();
    rows = new Map();
    if (!showImages && !model?.speech.length) {
      const noText = paragraph(missingTranscriptNote(session));
      noText.className = 'review-list-note';
      fragment.append(noText);
    }
    for (const source of model?.sources ?? []) {
      if ((source.kind === 'frame') !== showImages) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'review-source';
      button.dataset.sourceKey = source.key;
      button.setAttribute('aria-pressed', 'false');
      const timestamp = document.createElement('span');
      timestamp.className = 'review-source-time';
      timestamp.textContent = sourceTime(source);
      button.append(
        timestamp,
        source.kind === 'transcript' ? source.text : sourceLabel(source),
      );
      rows.set(source.key, button);
      fragment.append(button);
    }
    list.replaceChildren(fragment);
    list.scrollTop = 0;
    automaticListScroll = list.scrollTop;
    updateRows(currentStatement(), following);
  }

  function clearImage(): void {
    imageVersion++;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = undefined;
  }

  function imagePreview(container: HTMLElement, image: ReviewImage): void {
    clearImage();
    const version = imageVersion;
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    caption.textContent = `${imageLabel(image)} · ${imageProvenance(image)}`;
    const status = paragraph('Loading saved image…');
    status.className = 'review-note';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'review-image';
    open.dataset.frameId = image.frame.id;
    open.setAttribute(
      'aria-label',
      `View image at ${timeLabel(image.frame.time, true)}`,
    );
    open.hidden = true;
    const preview = document.createElement('img');
    preview.alt = '';
    const label = document.createElement('span');
    label.textContent = 'View image';
    open.append(preview, label);
    figure.append(caption, status, open);
    container.replaceChildren(figure);

    const isCurrent = () => !signal.aborted && version === imageVersion;
    const missing = () => {
      if (!isCurrent()) return;
      clearImage();
      open.hidden = true;
      status.hidden = false;
      status.textContent = 'Image unavailable.';
    };

    open.addEventListener('click', () => {
      if (!isCurrent() || !imageUrl) return;
      holdSelection();
      viewerReading = {
        trigger: open,
        y: window.scrollY,
        detail: detail.scrollTop,
        list: list.scrollTop,
      };
      viewerTitle.textContent = imageLabel(image);
      viewerCaption.textContent = `${image.frame.id} · ${imageProvenance(image)}`;
      viewerImage.src = imageUrl;
      viewerImage.alt = `Saved screen image at ${timeLabel(image.frame.time, true)}`;
      setViewerFit(true);
      viewer.showModal();
    });

    // Loads are independent: a stalled read must not block later previews.
    void (async () => {
      try {
        const file = await getMedia(`${session.id}/${image.frame.path}`);
        if (!isCurrent()) return;
        if (!file.size) {
          missing();
          return;
        }
        imageUrl = URL.createObjectURL(file);
        preview.addEventListener(
          'load',
          () => {
            if (!isCurrent()) return;
            open.hidden = false;
            status.hidden = true;
          },
          { once: true },
        );
        preview.addEventListener('error', missing, { once: true });
        preview.src = imageUrl;
      } catch {
        missing();
      }
    })();
  }

  function addImages(source: ReviewSource): void {
    const choices = model?.imagesFor(source) ?? [];
    const first = choices[0];
    if (!first) {
      const missing = paragraph('No image for this item.');
      missing.className = 'review-note';
      detail.append(missing);
      return;
    }
    const preview = document.createElement('div');
    if (choices.length > 1) {
      const label = document.createElement('label');
      label.textContent = 'Image';
      const select = document.createElement('select');
      for (const [index, image] of choices.entries())
        select.add(
          new Option(`${imageLabel(image)} · ${image.frame.id}`, String(index)),
        );
      select.addEventListener('change', () => {
        holdSelection();
        const choice = choices[select.selectedIndex];
        if (choice) imagePreview(preview, choice);
      });
      label.append(select);
      detail.append(label);
    }
    detail.append(preview);
    imagePreview(preview, first);
  }

  function renderContext(
    source: ReviewSource | undefined,
    animate = false,
  ): void {
    const emptyTitle = !model
      ? 'Loading sources…'
      : videoUnavailable
        ? 'Video unavailable'
        : video.ended
          ? 'End of recording'
          : video.readyState < HTMLMediaElement.HAVE_METADATA
            ? 'Waiting for video'
            : 'No text at this time';
    const identity = source?.key ?? emptyTitle;
    if (identity === detailKey) return;
    selectedSource = source;
    detailKey = identity;
    detail.dataset.sourceKey = identity;
    clearAnimation();
    clearImage();
    dismissJumpStatus();
    detail.replaceChildren();
    detail.scrollTop = 0;
    gapTranscript = undefined;
    updateMode();

    if (!source) {
      contextTitle.textContent = emptyTitle;
      if (videoUnavailable)
        detail.append(paragraph('Choose a saved source to read its details.'));
      else if (video.ended)
        detail.append(
          paragraph('Choose a source or move the video to continue reviewing.'),
        );
      return;
    }
    contextTitle.textContent = `${sourceLabel(source)} · ${sourceTime(source)}`;
    if (source.kind === 'transcript') {
      const quote = document.createElement('blockquote');
      quote.textContent = source.text;
      detail.append(quote);
    } else if (source.kind === 'marker')
      detail.append(paragraph('No linked text.'));
    else if (source.kind === 'gap') {
      gapTranscript = paragraph('No text at this video time.');
      gapTranscript.className = 'review-note';
      gapTranscript.hidden = !following;
      detail.append(paragraph(source.reason), gapTranscript);
    }
    if (source.kind !== 'gap') addImages(source);

    const disclosure = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Details';
    const id = sanitize(source.id, knownSecrets).value;
    const sourcePage = model?.pageAt(source.time);
    const url =
      source.kind === 'marker' && source.page
        ? source.page
        : sourcePage?.kind === 'known'
          ? sourcePage.url
          : undefined;
    disclosure.append(
      summary,
      paragraph(`Source ID · ${id}`),
      paragraph(
        url
          ? `Captured page · ${url}`
          : 'Page details unavailable at this time.',
      ),
    );
    detail.append(disclosure);
    if (animate && !reduced.matches)
      animation = detail.animate([{ opacity: 0.62 }, { opacity: 1 }], {
        duration: 110,
        easing: 'ease-out',
      });
  }

  function clearPendingSeek(): void {
    if (pendingSeek) clearTimeout(pendingSeek.timer);
    pendingSeek = undefined;
  }

  function dismissJumpStatus(): void {
    if (pendingSeek) pendingSeek.showStatus = false;
    setText(jumpStatus, '');
  }

  function reportJump(attempt: PendingJump, text: string): void {
    if (attempt.showStatus) setText(jumpStatus, text);
  }

  function interruptJump(): void {
    if (!pendingSeek) return;
    reportJump(pendingSeek, 'The jump was interrupted.');
    clearPendingSeek();
  }

  function playableTime(time: number): number | undefined {
    return videoSeekTarget(
      time,
      video.duration,
      video.seekable,
      session.duration,
    );
  }

  function restorePrevious(attempt: PendingJump): void {
    const { previous } = attempt;
    if (
      (attempt.resume && (!video.paused || !video.ended)) ||
      playableTime(previous * 1000) === undefined
    ) {
      clearPendingSeek();
      return;
    }
    attempt.stage = 'restore';
    try {
      video.currentTime = previous;
    } catch {
      clearPendingSeek();
      reportJump(
        attempt,
        'Could not reach the source time or restore the previous position.',
      );
    }
  }

  function settleJump(): void {
    const attempt = pendingSeek;
    if (!attempt) return;
    if (attempt.stage === 'restore') {
      if (
        Math.abs(video.currentTime - attempt.previous) > 0.05 ||
        video.ended
      ) {
        clearPendingSeek();
        reportJump(
          attempt,
          'Could not reach the source time or restore the previous position.',
        );
        return;
      }
      if (!attempt.resume) {
        clearPendingSeek();
        reportJump(
          attempt,
          'Could not reach the source time. The video returned to the previous position.',
        );
        return;
      }
      attempt.stage = 'resume';
      void video.play().then(
        () => {
          if (pendingSeek !== attempt) return;
          clearPendingSeek();
          reportJump(
            attempt,
            'Could not reach the source time. Playback resumed from the previous position.',
          );
        },
        () => {
          if (pendingSeek !== attempt) return;
          clearPendingSeek();
          reportJump(
            attempt,
            'Could not reach the source time. Playback could not resume.',
          );
        },
      );
      return;
    }
    if (attempt.stage !== 'jump') return;
    if (
      playableTime(attempt.time) !== undefined &&
      Math.abs(video.currentTime - attempt.target) <= 0.05
    ) {
      clearPendingSeek();
      reportJump(attempt, `Moved to ${timeLabel(attempt.time, true)}.`);
      return;
    }
    reportJump(
      attempt,
      `Could not reach the source time. Video is at ${timeLabel(video.currentTime * 1000, true)}.`,
    );
    if (!attempt.resume) restorePrevious(attempt);
    else if (
      Number.isFinite(video.duration) &&
      attempt.target >= video.duration &&
      Math.abs(video.currentTime - video.duration) <= 0.002
    ) {
      // Chromium can report the clamped seek before its automatic EOF pause.
      attempt.stage = 'awaiting-end';
      if (video.ended) restorePrevious(attempt);
    } else clearPendingSeek();
  }

  function hasVideoTime(): boolean {
    return (
      !videoUnavailable && video.readyState >= HTMLMediaElement.HAVE_METADATA
    );
  }

  /** Transcript or mark row that matches the current video time. */
  function currentStatement(): ReviewSource | undefined {
    return hasVideoTime() && !video.ended
      ? model?.currentAt(position)
      : undefined;
  }

  function sample(scrubbing: boolean, forceTranscriptScroll = false): void {
    if (document.hidden) return;
    if (scrubbing) clearAnimation();
    const hasTime = hasVideoTime();
    const previous = position;
    position = hasTime ? video.currentTime * 1000 : 0;
    setText(
      videoClock,
      hasTime
        ? `${timeLabel(position)} / ${Number.isFinite(video.duration) ? timeLabel(video.duration * 1000) : '—'}`
        : '—',
    );
    setText(
      videoStatus,
      videoUnavailable
        ? 'Video unavailable. Saved sources can still be inspected.'
        : !hasTime
          ? ''
          : video.ended
            ? 'Ended'
            : video.paused
              ? 'Paused'
              : 'Playing',
    );
    const page = hasTime ? model?.pageAt(position) : undefined;
    setText(
      pageContext,
      page && page.kind !== 'known'
        ? 'Page details unavailable at this video time.'
        : '',
    );
    const statement = currentStatement();
    const statementChanged = statement?.key !== activeRow?.dataset.sourceKey;
    if (following)
      renderContext(
        hasTime && !video.ended ? model?.sourceAt(position) : undefined,
        hasTime &&
          !scrubbing &&
          !video.paused &&
          !video.ended &&
          position > previous &&
          position - previous < 500,
      );
    updateRows(
      statement,
      following && (statementChanged || forceTranscriptScroll),
    );
  }

  function releaseVideo(): void {
    if (!videoUrl) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(videoUrl);
    videoUrl = undefined;
  }

  function unavailable(): void {
    videoUnavailable = true;
    if (pendingSeek)
      reportJump(
        pendingSeek,
        'The jump could not finish because the video became unavailable.',
      );
    else if (jumpStatus.textContent)
      setText(
        jumpStatus,
        'Video unavailable. There is no video time to jump to.',
      );
    clearPendingSeek();
    const hadFocus = video.contains(document.activeElement);
    video.hidden = true;
    videoPlaceholder.hidden = false;
    videoPlaceholder.replaceChildren(
      paragraph('No playable video is available.'),
    );
    // Keep keyboard focus in the player area instead of losing it to the body.
    if (hadFocus) {
      videoPlaceholder.tabIndex = -1;
      videoPlaceholder.focus({ preventScroll: true });
    }
    releaseVideo();
    sample(false);
  }

  function setViewerFit(fit: boolean): void {
    viewerStage.classList.toggle('is-fit', fit);
    viewerFit.setAttribute('aria-pressed', String(fit));
    viewerOriginal.setAttribute('aria-pressed', String(!fit));
    viewerStage.scrollTo(0, 0);
  }

  node('review-back', HTMLButtonElement).addEventListener('click', back, {
    signal,
  });
  for (const name of [
    'pointerdown',
    'wheel',
    'touchmove',
    'keydown',
  ] as const) {
    detail.addEventListener(name, holdSelection, { passive: true, signal });
    list.addEventListener(name, holdSelection, { passive: true, signal });
  }
  list.addEventListener('focusin', holdSelection, { signal });
  contextHeading.parentElement?.addEventListener('focusin', holdSelection, {
    signal,
  });
  detail.addEventListener(
    'scroll',
    () => {
      if (detail.scrollTop > 0) holdSelection();
    },
    { passive: true, signal },
  );
  list.addEventListener(
    'scroll',
    () => {
      if (Math.abs(list.scrollTop - automaticListScroll) > 1) holdSelection();
    },
    { passive: true, signal },
  );
  list.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest('button[data-source-key]');
      if (!(button instanceof HTMLButtonElement)) return;
      const source = model?.sources.find(
        (entry) => entry.key === button.dataset.sourceKey,
      );
      if (!source) return;
      dismissJumpStatus();
      holdSelection();
      renderContext(source);
      updateRows(currentStatement());
      contextHeading.focus({ preventScroll: true });
      if (narrow.matches) contextHeading.scrollIntoView({ block: 'start' });
    },
    { signal },
  );
  images.addEventListener(
    'click',
    () => {
      holdSelection();
      showImages = !showImages;
      renderRows();
    },
    { signal },
  );
  follow.addEventListener(
    'click',
    () => {
      contextHeading.focus({ preventScroll: true });
      // A held reading offset must not re-hold the selection when the current
      // context is the same source and is therefore not re-rendered.
      detail.scrollTop = 0;
      following = true;
      dismissJumpStatus();
      if (showImages) {
        showImages = false;
        renderRows();
      }
      updateMode();
      sample(true, true);
    },
    { signal },
  );
  jump.addEventListener(
    'click',
    () => {
      if (!selectedSource) return;
      clearPendingSeek();
      if (videoUnavailable) {
        setText(
          jumpStatus,
          'Video unavailable. There is no video time to jump to.',
        );
        return;
      }
      if (!hasVideoTime()) {
        setText(
          jumpStatus,
          'Video is still loading. Try again when it is ready.',
        );
        return;
      }
      const { time } = selectedSource;
      const target = playableTime(time);
      if (target === undefined) {
        setText(jumpStatus, 'This source time is outside the seekable video.');
        return;
      }
      if (!video.seeking && Math.abs(video.currentTime - target) < 0.001) {
        setText(jumpStatus, `Moved to ${timeLabel(time, true)}.`);
        return;
      }
      try {
        const previous = video.currentTime;
        const resume = !video.paused && !video.ended;
        video.currentTime = target;
        pendingSeek = {
          time,
          target,
          previous,
          resume,
          stage: 'jump',
          showStatus: true,
          timer: setTimeout(() => {
            if (!pendingSeek) return;
            reportJump(
              pendingSeek,
              pendingSeek.stage === 'jump'
                ? 'The video could not finish jumping to this source time.'
                : pendingSeek.resume
                  ? 'Could not reach the source time. Playback could not resume.'
                  : 'Could not reach the source time or restore the previous position.',
            );
            pendingSeek = undefined;
          }, 5000),
        };
        setText(jumpStatus, 'Moving to the source time…');
      } catch {
        setText(jumpStatus, 'The video could not jump to this source time.');
      }
    },
    { signal },
  );
  video.addEventListener('seeked', settleJump, { signal });
  video.addEventListener(
    'ended',
    () => {
      if (pendingSeek?.stage === 'awaiting-end') restorePrevious(pendingSeek);
    },
    { signal },
  );
  video.addEventListener(
    'pause',
    () => {
      if (!video.ended && pendingSeek?.stage !== 'restore') interruptJump();
    },
    { signal },
  );
  const mediaInput = { capture: true, passive: true, signal };
  video.addEventListener('pointerdown', interruptJump, mediaInput);
  video.addEventListener('keydown', interruptJump, mediaInput);
  video.addEventListener(
    'pointermove',
    (event) => {
      if (event.buttons !== 0) interruptJump();
    },
    mediaInput,
  );
  video.addEventListener(
    'loadedmetadata',
    () => {
      videoPlaceholder.hidden = true;
      video.hidden = false;
      if (!pendingSeek) setText(jumpStatus, '');
    },
    { signal },
  );
  video.addEventListener('error', unavailable, { signal });

  reduced.addEventListener('change', clearAnimation, { signal });
  viewerFit.addEventListener('click', () => setViewerFit(true), { signal });
  viewerOriginal.addEventListener('click', () => setViewerFit(false), {
    signal,
  });
  node('review-viewer-close', HTMLButtonElement).addEventListener(
    'click',
    () => viewer.close(),
    { signal },
  );
  viewer.addEventListener(
    'close',
    () => {
      viewerImage.removeAttribute('src');
      if (!viewerReading) return;
      detail.scrollTop = viewerReading.detail;
      list.scrollTop = viewerReading.list;
      window.scrollTo({ top: viewerReading.y, behavior: 'instant' });
      viewerReading.trigger.focus({ preventScroll: true });
      viewerReading = undefined;
    },
    { signal },
  );

  bindMediaClock(video, sample, signal);
  void getEvents(session.id)
    .catch(() => {
      if (signal.aborted) return [];
      setText(
        sessionStatus,
        [reviewStatus(session), 'Saved page events could not be read.']
          .filter(Boolean)
          .join(' '),
      );
      sessionStatus.hidden = false;
      return [];
    })
    .then((events) => {
      if (signal.aborted) return;
      model = makeReviewModel(session, events, knownSecrets);
      renderRows();
      if (!following && !selectedSource) renderContext(undefined);
      sample(false);
    });
  if (session.recordingPath !== `${session.id}/recording.webm`) unavailable();
  else
    void getMedia(session.recordingPath)
      .then((file) => {
        if (signal.aborted) return;
        if (!file.size) {
          unavailable();
          return;
        }
        videoUrl = URL.createObjectURL(file);
        video.src = videoUrl;
      })
      .catch(() => {
        if (!signal.aborted) unavailable();
      });

  return () => {
    lifecycle.abort();
    clearPendingSeek();
    clearAnimation();
    if (viewer.open) viewer.close();
    viewerImage.removeAttribute('src');
    clearImage();
    releaseVideo();
    host.replaceChildren();
  };
}
