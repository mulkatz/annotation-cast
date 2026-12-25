# User guide

[Back to Annotation Cast](../README.md) · [All documentation](README.md)

Annotation Cast records one selected tab and your microphone, then combines your
narration and captured evidence into an illustrated report. Processing runs through
your personal OpenRouter account. The extension needs no custom backend.

## First recording

Build and load the extension using the [install steps](../README.md#install).
Node.js 22.12+ and Chrome/Chromium 120+ are required.

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select this repository's `dist` directory.
3. Pin **Annotation Cast** to the toolbar. Open the web app you want to test and
   click the extension button on that tab. A compact floating panel opens.
4. Choose **Set up connection** to open trusted **Settings**. Enter and save your
   personal OpenRouter key. If needed, save a marker tap interval between 100 and
   350 ms; the default is 180 ms. Timing is locked while recording.
5. Select **Verify connection**. The bundled synthetic audio/image requests may
   incur small API charges. Success is reused for strictly less than 24 hours for
   the same key, models, and probe contract. Verification is always explicit.
   Once a key is saved, later checks start with **Check connection** in the panel itself.
   If Chrome has not granted microphone access yet, the panel offers **Allow microphone**.
6. Select **Back to your app** to return to the target page; the panel is still open
   there (the toolbar reopens it if you closed it). It shows how to point
   and frame issues while you speak. Optionally select **Record console messages
   and network requests**, or open **Session context** to add a session note, build, project,
   and environment. Select **Start recording** and speak once the
   timer runs. If the microphone hears nothing in the first ten seconds, the dock says so
   and the recording continues. If the recording cannot start, the reason appears directly
   above the button. Tab access, storage, and optional diagnostics are
   checked too. The panel collapses to a recording dock at the bottom center after
   capture starts, so page headers stay free. If you moved the panel, the dock stays there.
7. Drag the panel/dock by its handle, or focus the handle and use arrow keys
   (Shift moves further; Home returns to the default position). **Hide** removes the
   visible overlay while recording continues. The toolbar reopens the controls.
8. Select **Stop & review** in the dock or in its **Details** view. The saved
   session's transfer review opens in the trusted workspace. No analysis starts
   automatically. Review the three chapters (your session, what will be sent,
   where it goes), check **I understand what will be sent to OpenRouter.**,
   choose **Start analysis**, then **Download ZIP**. After the download, the workspace
   shows a prompt for your coding agent that you can copy. The confirmation covers one
   start: it clears when the overview, session or key changes and after each
   start, and is never saved. Keep the workspace open during analysis/export;
   completed checkpoints remain available if you must reopen and retry. A finished
   session shows its findings first; what was sent stays available below them in
   **Transfer overview · what was sent**.

A restricted page or lost access uses an explicit trusted fallback. It does not
silently select a different tab. If an origin change removes the floating dock,
return to the recorded tab and click the toolbar to restore access; video and
microphone continue independently. The fallback also provides Stop when the panel
cannot be displayed. Global settings and credentials never appear in the on-page
session form.

Rebuild after changing code and click **Reload** on the extension card. Reloading
or uninstalling during capture interrupts it. Uninstalling removes local data.

## Recording and evidence

- Only the selected tab's video and microphone are captured; tab audio is excluded.
  Closing the control page does not stop recording. Closing the selected tab finalizes it.
- Sessions stop automatically after 30 minutes. Readiness requires 1.5 GB available
  local quota; actual requirements depend on page content and browser encoding.
- **Double Control** marks the current pointer without clicking. The second release
  immediately freezes and publishes the timestamp, position, and page evidence.
- **Double Shift** enters rectangle mode without creating a point. Drag and release
  to draw; press Escape to cancel. A late third Shift cannot create a point.
- Each modifier hold and the gap between consecutive completed key releases must be
  strictly shorter than the saved interval (default 180 ms, integer range 100–350 ms).
  Held/repeated keys, chords, IME composition, Shift/Control+pointer interaction,
  and focus/visibility changes reset the gesture. Native typing and focus are preserved.
  Isolated taps also work while an editable field remains focused; form values
  and key histories are not recorded.
- **Alt+Shift+P** and **Alt+Shift+R** remain fallback shortcuts; configure conflicts
  at `chrome://extensions/shortcuts`. Page gestures require recording, trusted page
  events, and available site access. They do not work from the address bar or
  inaccessible frames; the browser or OS may also intercept repeated modifier taps.
  Taps also work while the floating controls have keyboard focus (for example right
  after Start); text fields in the controls are ignored. A rectangle started this
  way moves keyboard focus to the page, so Escape cancels it.
- DOM candidates (box, parent box, scroll size, identifying attributes such as id,
  name, placeholder, and ARIA references), their small style allowlist, viewport,
  page and system color scheme, and explicit text selection are frozen with markers.
  Keystrokes are not logged and form field values are not read from the page, but
  anything typed or shown on screen is visible in the tab video and in frames sent
  for analysis. Extracted page text comes only from elements under a marker,
  explicit selections, page titles, and optional console messages. Selectors help search; they do not identify confirmed source files.
  Selection traversal is bounded to 2,000 characters and 500 nodes, omits hidden
  and editable content, and records when the quote was shortened or content omitted.
- Visible controls can appear in both video and sampled evidence images. Moving
  controls only changes where they obstruct the page. Hide them before inspecting
  evidence that must remain clear; previously captured overlays remain in the media.
- The panel is an isolated extension frame that the page cannot read. Before
  recording, it shows only the tab's title and origin; nothing from the page is
  stored in a session or sent. Its files are web-accessible extension resources, so
  a website can detect that Annotation Cast is installed.
- When recording starts, Annotation Cast adds one transparent 1-pixel element at the
  bottom-right corner for about 12 seconds. Chrome delivers tab video only when the
  page paints, so a static page could otherwise fail to start with "did not produce
  video frames". The element ignores pointer input and removes itself; page code that
  watches DOM changes can notice it.
- Evidence frames are extracted from the captured stream every two seconds, up to
  960 px wide, and tagged with measured timestamps. Pre/post-marker frames help
  avoid overlays. Sampling can miss a brief tooltip or state; associations may
  remain uncertain. Images are reduced samples, not pixel-perfect measurements.
- Each point or rectangle marker also saves a full-resolution frame at the marker.
  Starting a rectangle first saves the unchanged page, so hover states survive the
  drawing. You can drag right away; the tested page does not receive the drag. Markers are drawn
  on copies from their recorded coordinates, never by relying on the brief in-page
  outline. Drawing is skipped with a stated reason when the page scrolled, resized,
  navigated, or was pinch-zoomed in between.
- Same-tab navigation continues video and microphone capture. An origin change may
  revoke DOM permission: return to the recorded tab and click the toolbar button
  to restore temporary access. **Restore page access** in the workspace's Record
  view can request ongoing access for an origin when its URL is available.
  Cross-origin iframe internals, browser pages, and some protected pages are inaccessible.
- Optional diagnostics need no further permission; Chrome shows a debugging notice while
  they record. They collect bounded console messages (level and text),
  errors with stack locations, and network URL/method/status/timing/error text.
  URLs can contain query parameters; their values are replaced before transfer and
  export. No headers, cookies, or request or
  response bodies are exported. Only the attached main target and available in-process
  frames are covered; separate frame/worker targets are not automatically attached.
  DevTools can disconnect diagnostics independently of recording. Limits and gaps
  appear in status/event evidence.

## Review a saved recording

1. Open **Sessions**, choose a session under **Saved sessions**, and select
   **Review recording**.
2. Use the video controls to watch the local recording. The detail card follows
   the video while the transcript stays in view in its own scroll area. A mark
   stays in the card for up to two seconds after its time, until a newer
   statement begins; the mark itself keeps its single recorded time.
3. Select an earlier transcript entry, mark, or saved image to hold it in the
   detail card. Open an available image to switch between **Fit to window** and
   **Original size**. Use **Close** or Escape to return to the same source.
4. Choose **Jump to video time** to revisit the selected source in the video.
   The jump preserves whether the video is playing or paused; if the time cannot
   be reached, the video returns to its previous position. Choose **Follow
   video** to make the card and transcript follow the player again.
5. Choose **Back to results** to return to the selected session.

Video position, source time, and image capture time are shown separately.
Images cited by a finding, marker frames, and nearby temporal candidates have their
own labels. The results view shows markers drawn in red with a link to the original.
Red markings are drawn from recorded page coordinates. DevTools device emulation
renders a viewport that differs from the captured tab, so markings can be offset;
close device emulation while recording.
Saved text and images remain available to inspect when local video is missing
or incomplete. A recording may play before the browser knows its duration,
and some source times may fall outside the playable portion.

## Providers and privacy

The initial combination is `openai/whisper-large-v3` for transcription and
`google/gemini-3.8-flash` (low reasoning effort) for image/text analysis. It follows the current official
[OpenRouter STT](https://openrouter.ai/docs/guides/overview/multimodal/stt),
[image input](https://openrouter.ai/docs/guides/overview/multimodal/image-understanding),
and [structured output](https://openrouter.ai/docs/guides/features/structured-outputs)
contracts. The pair is usable only after the real readiness probe passes for
your key and current provider routing. Documentation and synthetic tests do not
establish live compatibility.

Keys stay in trusted extension storage. They are never sent to the tested page
or included in exports. Requests go directly to OpenRouter and its routed model
providers; their retention and billing policies apply. Do not use sensitive data
without understanding those policies.

Before text transmission and export, supported secret patterns, sensitive fields,
configured key values, URL credentials/query values/fragments are replaced or
removed locally. The returned transcript is sanitized again before image/text
analysis. The overview lists replacement counts and data types without showing
matched values. Sanitization is pattern based and cannot detect every secret.
**Audio, images, and the original video are not automatically anonymized.** Later
transcript sanitation cannot undo the audio already transferred for transcription.
You can cancel analysis and explicitly delete the local session.

## Processing, recovery, and ZIP format

Video is appended to an OPFS file and flushed every recorder chunk. Audio uses
independent, playable 60-second recordings starting every 59 seconds, preserving
one second of overlap. Segment timestamps map to the recording timeline; recorder
chunk numbers are not timestamps. Metadata/events and completed provider steps
are persisted locally. Analysis runs in two-minute batches with up to 12 images (marker frames at full
capture resolution, with the marker drawn) plus up to 6 detail crops around markers,
160 events / 48 KiB of event context, and 256 complete transcript statements /
64 KiB of transcript context per request. Omission counts appear in exported status
events; complete original evidence remains available in the sanitized export.
Frames are distributed across narration and markers throughout the batch.

Narration from 30 seconds before and after a batch supplies nearby context and
corrections. Findings belong to the batch of their supporting source statement;
their visual timestamps may describe an earlier moment. More distant corrections
do not automatically revise earlier findings and require manual review. A missing
statement or ambiguous association must not be interpreted as complete coverage.
Findings need narration: markers alone do not create any. If no speech was recognized, the
session says so instead of reporting that nothing was found.

Transient provider failures retry at most twice; authentication/schema errors and
long rate-limit waits fail explicitly. Retry resumes saved transcription and
analysis checkpoints. Closing the control page cancels its in-flight processing;
reopen and retry to continue. The session then says that its analysis was interrupted, and
the step that was running is sent again. Separate control pages cannot process/delete/export
the same session simultaneously. After a browser crash, completed audio segments,
flushed video, and saved frames are retained best effort and interruptions marked.
An unfinished segment may be lost and a recovered recording may not be playable.

The normal export requires successful analysis; there is no standalone raw export,
results editor, or automatic code-fixing integration. Sessions persist until
explicit deletion. ZIP writing streams media from disk back to disk, without
building multiple full in-memory copies of the recording. Preparing a ZIP requires
additional local space roughly equal to the recording and images.

| Path                          | Contents                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `README.md`                   | Which file serves whom, and evidence/privacy limitations                       |
| `recording.webm`              | Selected tab video with synchronized microphone                                |
| `report.html`                 | Report for people: overview, statements, marked screenshots, details on demand |
| `report.md`                   | Report for coding agents: self-contained findings with exact values and paths  |
| `findings.json`               | Same content as `report.md` as structured data (schema version 2)              |
| `issues.json`                 | Versioned findings with stable IDs and evidence references                     |
| `transcript.json`             | Sanitized timestamped source statements                                        |
| `events.json`                 | Sanitized markers, interactions, diagnostics, gaps                             |
| `session.json`                | Version, measured recording timeline, notes, models, processing state, frames  |
| `screenshots/*.jpg`           | Timestamped evidence samples and marker frames, unchanged                      |
| `screenshots/annotated/*.jpg` | Copies with the marker drawn in red, plus detail crops                         |

Times are milliseconds from recording start; media time zero maps to session time
zero. Frames and speech use measured times rather than indices. WebM is recorded
as a continuous stream; some players may show an unknown duration until playback.
Use `session.json` for the measured timeline. Findings are automatically generated
and unreviewed. Observations and tentative AI causes are separate; unsupported
expected behavior and reproduction steps stay absent. Validate statements and
images before deciding a code change is required, and verify any later fix separately.

People open `report.html`; coding agents start with `report.md` or `findings.json`.
Keep them beside the `screenshots/` folder. Each finding carries its verbatim source
statements, cited markers with region and the DOM elements under them, relevant images,
and console errors or failed requests within 5 s, which are listed as nearby context and
never as evidence. Images explicitly cited
by the model are labeled separately from marker frames (captured at the marker) and
automatically selected temporal candidates; proximity does not prove visual support.
Where a marker could be placed safely, the report shows the annotated copy and its
detail, links the unchanged original, and otherwise states why it was not drawn. `issues.json` includes derived frame
associations without changing the original model evidence IDs. Passive `pointer`
events are the sampled movement trail, distinct from explicit `point` markers.

Session details show retained media counts, completed processing steps, and a bounded
failure history with actionable reasons. **Copy diagnostic summary** copies codes
and progress counts without page text, error messages, URLs, media, or API keys.
Critical capture interruptions also show a static notice in the recorded tab; if
page access is unavailable, inspect the toolbar error badge and extension controls.
Stopping before the browser produces any video can leave only audio and screenshots.
That session is marked interrupted with instructions to record again; it cannot be
repaired by retrying analysis.

## Further reading

- [Testing and manual acceptance](testing.md): commands and coverage; dated results are in the [validation log](validation-log.md).
- [Product concept](../CONCEPT.md): agreed behavior and scope.
- [Architecture decisions](adr/): accepted decisions and their consequences.
