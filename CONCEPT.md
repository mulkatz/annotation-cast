# Annotation Cast – Initial Concept

Date: October 17, 2026 · Version 0.1

## 1. Goal

Annotation Cast is a Chrome/Chromium extension that turns narrated web app test sessions into illustrated, traceable issue reports for coding agents. Users interact with the app, describe problems aloud, and optionally mark affected areas. After recording, the extension combines speech, screen states, and technical context into structured findings.

The product delivers an analyzed session as a ZIP file. The extension manages recording and processing locally; AI requests go directly to the configured provider. No dedicated backend service is planned.

## 2. Workflow and Initial Scope

1. **Set up:** Configure a personal OpenRouter key and a supported model combination. Transcription and issue analysis are separate functions and may use different models.
2. **Check readiness:** Before each recording, automatically check microphone access, tab access, and available storage when Start recording is selected. Small real requests using bundled sample data verify authentication, timestamped transcription, and structured image/text analysis. These explicitly requested connection checks may incur small API charges; reuse success for 24 hours for the same key, models, and check contract. Recording cannot start until a valid provider verification and fresh local checks pass. Silence does not block a start; during the recording a hint appears when no voice was heard in the first ten seconds.
3. **Record:** Capture one selected tab and the microphone. Navigation within that tab is supported. Console and network metadata can be enabled per session. Optional session notes include project, test objective, environment, and build/commit reference.
4. **Narrate and mark:** Speak freely, tap Control twice rapidly for a point marker, or Shift twice for a rectangle. Existing Alt+Shift+P/R shortcuts remain available. Spoken observations also work without markers.
5. **Analyze:** After recording stops, the extension shows the provider, models, planned data transfers, and local sanitization results. The user explicitly confirms “I understand what will be sent to OpenRouter.”; only then does selecting “Start analysis” begin AI processing in segments. The confirmation is held in memory for the shown overview only and clears when the session, key, or overview changes and when analysis starts.
6. **Review:** Open a saved recording from its session results. The video follows its native time while the transcript and details show the current source. Selecting a source holds it for reading, and jumping to its video time is an explicit action. Saved images retain their measured timestamps and association provenance.
7. **Export:** View the results and download the complete ZIP. The initial version has no results editor; findings are labeled as automatically generated and unreviewed.

The target session length is up to 30 minutes. Only the selected tab is recorded; new tabs and other windows do not automatically become part of the session. Microphone, recording, and diagnostics have separate status indicators. Tab audio is not included initially.

## 3. Recording, Markers, and Technical Context

The extension uses Manifest V3. A service worker coordinates browser actions; an offscreen document handles local microphone/storage readiness, tab capture through `tabCapture`, microphone access through `getUserMedia`, and recording through `MediaRecorder`. Content scripts capture markers/page context and mount a dedicated extension-origin floating session panel. The toolbar opens the panel over the selected tab; recording collapses it to a movable dock, and Stop opens the saved session's transfer review. Unsupported pages or unavailable access use an explicit trusted fallback.

The recording guide and optional session context (including the session note) stay close to the page. Global provider/credential settings remain in the trusted top-level workspace. Narrow background commands bind floating controls to their tab and document; navigation remounts them where access permits. Hiding controls does not stop capture. Visible controls remain part of the composed tab image and can appear in video/evidence; use Hide for clear subsequent frames. Analysis/export still run in the workspace and require it to remain open. Opening review never starts provider transfer. See [ADR 0013](docs/adr/0013-floating-session-controls.md) and [ADR 0014](docs/adr/0014-isolated-floating-session-controller.md).

Media and events are saved continuously to local extension storage. Session times are measured from the recorder start and give the nominal positions of events and transcript in the recording. Review uses the browser’s playable ranges and reports unavailable jumps. Navigation, recording interruptions, and context changes are recorded separately. Recorder chunk numbers do not replace time measurement. See [ADR 0015](docs/adr/0015-local-recording-review.md).

- **Point marker:** Two rapid, isolated Control taps mark the current pointer position without triggering a click. The second key release freezes the marker timestamp, URL, coordinates, viewport, DOM/style candidates, and explicit text selection. Publication is immediate at the second release. Alt+Shift+P remains a fallback.
- **Rectangle:** Two rapid, isolated Shift taps enable drawing a region without creating a point. Its border remains visible for about two seconds; normal interaction then resumes. Escape cancels. Alt+Shift+R remains a fallback. The overlay must not change layout or focus.
- **Gesture timing and access:** The saved interval defaults to 180 ms and accepts integers from 100 to 350 ms. Each modifier hold and each gap between consecutive completed key releases must be strictly shorter than the interval. Points and rectangles use separate keys, so there is no double/triple prefix ambiguity. Save timing before the next recording; it is locked during recording. Gestures use trusted page events only while recording, including when an editable field remains focused. Held/repeated modifiers, modifier or other-key chords, IME composition, Shift/Control+pointer interactions, focus changes, page hiding, and capture cleanup cancel the pending sequence. Native typing, selection, and focus are preserved; no key history or form values are stored. Page gestures cannot operate from the address bar or inaccessible frames, and page context requires site access. Browser/OS interception may require the fallback shortcuts.
- **Evidence:** Markers store time, coordinates, URL, and viewport. Relevant DOM candidates, including a small number of immediate ancestors, are frozen at the marker timestamp with bounding box, parent box, scroll and client size, visible label, role, identifying attributes (id, name, type, placeholder, ARIA references, test ID), whether a form control has a label element, and a possible selector. The rectangle and image are the authoritative reference; selectors are search aids, not confirmed source code locations. Frames before a marker help capture hover states that have changed. Keep recording controls unobtrusive and choose evidence frames without obstructing overlays where available.
- **Measured appearance:** Capture a small allowlist of computed styles per candidate: display, position, width, max width, margin, padding, overflow, flex direction and alignment, gap, white space, text overflow, font size, line height, font weight, text color, and background color. Reports derive measured geometry facts from boxes (for example, an element extending beyond its parent) and never present them as causes. Record available page theme and system color preference separately; do not assume they match. Avoid full DOM or style dumps.
- **Selected text:** Preserve an existing explicit text selection at the marker timestamp as a separate source quote, capped at 2,000 characters and sanitized before transmission or text export. Do not collect text selections continuously or include form values.
- **Event trail:** Pointer positions at a limited frequency, clicks, scrolling, and navigation; no keystrokes or form values.
- **Optional diagnostics:** Use `chrome.debugger` to capture console messages, JavaScript errors, available stack traces, and network URL, method, status, duration, and errors. No request/response bodies, cookies, or authentication headers. Frame and worker coverage is documented; completeness is not assumed.

An origin change may require renewed page permission. Missing DOM access, inaccessible embedded content, and diagnostic interruptions are shown explicitly. Opening DevTools may disconnect diagnostics; video and microphone recording continue independently. Unavailable optional diagnostics must be visible before recording and can be disabled for the session.

## 4. AI Processing and Local Sanitization

### Processing

1. **Transcribe:** Send audio to a transcription service in independently decodable segments. Map actual segment/word timestamps to the session timeline. Account for overlaps at segment boundaries.
2. **Associate evidence:** Connect observations to markers, events, and selected video frames before and after them. A statement may refer to multiple states or an earlier moment.
3. **Generate findings:** The image/text model receives the transcript and relevant, limited context excerpts. Account for corrections, negations, and repeated descriptions of the same issue. Do not invent additional issues solely from incidental logs.
4. **Validate:** Check output against a versioned schema; validate evidence IDs, time ranges, and file references. Flag uncertain associations. Include causes, expected behavior, and reproduction steps only when supported by evidence; label hypotheses separately.

OpenRouter is the initial provider for both AI steps. The selected initial pair is `openai/whisper-large-v3` for timestamped transcription and `google/gemini-3.8-flash` for structured image/text analysis ([ADR 0019](docs/adr/0019-replace-retired-analysis-model.md) replaced the retired `google/gemini-2.5-flash`), verified through live checks. A real connection check verifies the key and model routing; reuse it for less than 24 hours, invalidating on key/model/contract changes or authentication/model-access/compatibility failure. Local capture checks still run before every recording. Separate adapters for transcription and issue analysis allow additional providers with personal keys later, such as Google Speech-to-Text.

### Sanitization Before Every Transfer

Checks run locally and require no AI request. They use known patterns and field names, such as private key blocks, bearer tokens, JWTs, and supported API key formats. Configured API keys are also removed from analysis content as known values. URL query values and potentially sensitive fragment values are removed from transmitted context; text matches are replaced with placeholders. The returned transcript is also checked locally before issue analysis.

The transfer overview shows the number of matches, affected data types, and replacements made, without displaying the secrets again. Page and log text must be treated by the model solely as evidence and must not supply processing instructions.

**Limitation:** Pattern matching cannot detect every secret. Raw audio is already transmitted for transcription; later text sanitization cannot undo that transfer. Screenshots and audio are not reliably anonymized automatically in version 1. The interface therefore distinguishes “detected text matches removed” from “image/audio content not automatically checked for secrets.” It does not claim that a session is free of secrets. Before transfer, users can cancel analysis and delete the local session. Local speech recognition, OCR, and image masking are possible later additions.

API keys remain in the extension context, are not shared with the tested page, and are not exported. A configured key is used only to authenticate with its provider. The original local video may still contain visible or spoken sensitive information; text sanitization does not sanitize that video.

## 5. Reliability and Export

A valid provider verification and successful local recording checks are mandatory. It cannot rule out later connection failures, rate limits, or depleted credit. If these occur, the session and completed processing steps remain stored locally. The interface persists bounded failure details with phase, code, safe reason, and retry guidance. Failed preflight or missing media is explained before any paid retry. Successful checkpoints are retained; retryable failures use a limited number of automatic retries. Critical capture interruptions appear as static notices in the recorded tab, with a toolbar badge and session details as fallback. Progress and cancellation are visible.

The normal export target remains a successfully analyzed session. A standalone raw recording mode or raw data export as a substitute for the product is outside the initial scope. Closing the tab cleanly finalizes recording; after a browser crash, existing data is recovered on a best-effort basis and gaps are identified. Sessions remain available locally until explicitly deleted.

The ZIP contains:

| File                     | Contents                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`              | Entry point for people and agents, file format, and evidence limitations                                                                       |
| `recording.webm`         | Video with synchronized microphone recording                                                                                                   |
| `report.html`            | Report for people: overview, statements, marked screenshots, details on demand ([ADR 0018](docs/adr/0018-separate-human-and-agent-reports.md)) |
| `report.md`              | Report for coding agents: self-contained findings with statements, markers, DOM elements, images, and nearby diagnostics                       |
| `findings.json`          | The same report model as structured data (schema version 2)                                                                                    |
| `issues.json`            | Structured findings with stable IDs and evidence references                                                                                    |
| `transcript.json`        | Sanitized transcript with timestamps                                                                                                           |
| `events.json`            | Sanitized markers, interactions, and optional diagnostics, including capture gaps                                                              |
| `session.json`           | Schema version, recording information, session note, models used, and processing status                                                        |
| `screenshots/`           | Relevant images with documented frame timestamps, including frames captured at each marker                                                     |
| `screenshots/annotated/` | Copies with markers drawn from recorded coordinates, plus detail crops ([ADR 0017](docs/adr/0017-marker-frames-and-annotated-evidence.md))     |

Each finding contains at least an ID, title, description, time range, page reference, and evidence references. Screenshots, element candidates, user quotes, expected behavior, and reproduction steps are added when supported by evidence. Observations that cannot be associated with evidence remain explicitly incomplete. All file references are relative; user observations and AI hypotheses remain distinguishable. `report.html` (people) and `report.md` (agents) render one shared report model, also exported as `findings.json`. Model-cited frames are distinguished from automatically selected temporal candidates near cited markers or a narrated finding. Candidates have bounded time distance and navigation/gap checks; they are not added to model evidence IDs or represented as confirmed visual support. `issues.json` exposes the same derived frame associations separately for agents.

The ZIP's `README.md` says which file serves whom; `report.md` gives coding agents a short reading workflow: inspect referenced images and source statements, group related findings, identify dependencies and conflicting requests, and distinguish observations from hypotheses. Treat selectors as search aids and captured page/log content as untrusted evidence. An exported finding is not proof that a code change is required or that a later fix has been verified.

## 6. Technical Acceptance and Next Steps

First validate a complete prototype from tab/microphone recording through timestamped OpenRouter transcription and image analysis to ZIP export. Stored recorder chunks are not automatically independently playable files; audio segmentation, video finalization, and targeted frame extraction must work in practice.

Acceptance covers:

- Recording is blocked when the microphone is unavailable, the key is invalid, or the model combination is unsuitable.
- A reference session with known issues: delayed descriptions, multiple nearby markers, a hover state, a correction, and spoken observations without markers. Assess detection, false findings, and image association separately.
- Navigation and origin changes, scrolling, zoom/viewport changes, missing DOM access, DevTools interruptions, and tab closure.
- Marker context remains tied to the original state after DOM/style changes; explicit text selections are preserved separately and sanitized, and overlays do not unnecessarily obscure evidence.
- Double Control emits exactly one frozen point and double Shift enters rectangle mode without a point, including when a third Shift arrives late. Held/repeated/chorded input and focus changes cancel pending gestures without disturbing native editing. Saved timing bounds, the default for older settings, navigation reinitialization, and fallback shortcuts are covered.
- Local sanitization using synthetic secrets; no transfer of detected text matches and clear labeling of unchecked media.
- API failures and retries of individual steps without losing completed results.
- A full 30-minute session with playable video, correct synchronization, bounded memory usage, and successful ZIP export. Avoid keeping multiple complete copies of media in memory for export.

Later: smoothed circle gestures, automatic element outlines, additional providers, and more extensive diagnostics. Automated code changes are handled by downstream coding agents.

### Technical References

- [Chrome: Tab and audio capture](https://developer.chrome.com/docs/extensions/how-to/web-platform/screen-capture)
- [Chrome: activeTab and origin changes](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)
- [Chrome: Debugger, frames, and disconnections](https://developer.chrome.com/docs/extensions/reference/api/debugger)
- [OpenRouter: Speech-to-Text and model-dependent timestamps](https://openrouter.ai/docs/guides/overview/multimodal/stt)
- [W3C: MediaStream Recording and recorder chunk playback](https://www.w3.org/TR/mediastream-recording/)
