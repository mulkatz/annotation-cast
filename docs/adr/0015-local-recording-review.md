# 0015: local recording review with native media time

- Status: accepted
- Date: 2026-11-20

## Context

Existing sessions contain one continuously recorded WebM, measured session times,
transcript segments, marker events, saved images and sometimes model findings.
Capture writes the WebM incrementally without building a duration or cue index.
The session wall clock and a browser’s playable range can differ, especially after
interruption. Stored marks have instant timestamps and tab video can already show
the capture overlay.

## Decision

- Open a session-specific review from results. Use OPFS files through object URLs
  and native video controls. Release media, URLs and listeners when the view closes.
- Align stored session milliseconds nominally to native video seconds. Follow
  native currentTime without rescaling by session duration. An explicit jump
  preserves play/pause and requires a native seekable range. For an open-ended
  native range, use the retained session duration as a guard and confirm the
  landing after the seek. Report a clamped or unsuccessful jump.
- Use measured, half-open transcript ranges. The latest starting segment takes
  precedence during overlap; every segment stays independently selectable.
  Marks remain stored instants, selectable and labeled with their instant, with
  no new overlay. While following, a mark is the current context for a fixed,
  review-only 2 s display window [instant, instant + 2 s). The latest start
  wins: a mark overrides statements already running at its instant, and a
  statement starting later in the window ends the mark's display. Page gaps
  have lowest precedence. The window is not a stored range and creates no
  mark-speech links. Show page-context gaps separately from
  transcript and media availability.
- Browse saved images independently. Honor stored frame/event references and
  use the shared finding association resolver where findings link sources.
  Keep model citations and temporal candidates labeled with their finding.
  A finding that cites several marks does not assign its image to each mark.
- Follow video by default. Deliberate reading holds the details and transcript
  position. Follow video returns to the current context without a media action.

## Alternatives

- Remux or index every WebM to provide a seek range. That would add processing,
  storage and compatibility work to opening existing sessions.
- Derive statement grouping, corrections, mark intervals or image links from
  time proximity. These relationships are absent from the stored sources.

## Consequences

Missing or partial media still leaves retained text and images available. An
unindexed video may report unknown duration, and some sources may have no usable
video time or linked image. Session timestamps alone do not establish exact frame
synchronization. Review uses existing data and needs no provider calls or changes
to capture, storage, or export contracts.
