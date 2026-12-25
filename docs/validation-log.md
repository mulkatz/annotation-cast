# Validation log

What was actually run, when, and what it does not prove. Newer runs are at the end; how
to repeat the checks is described in [testing](testing.md). Entries describe the product
as it was on that date.

## Observed limitations

Two intermittent recording setup failures occurred during initial lifecycle
development, without an exposed native cause. Subsequent diagnostic batches passed
five fresh-profile starts and eight immediate Stop/Start cycles in one unchanged
offscreen document. Those passes do not establish the earlier failure's cause;
retain a synthetic diagnostic trace if setup fails again. Tests never retry failed
recording setup silently or turn a partial provider check into a passing full journey.

## Verified reference runs

Observed locally on 2026-10-17 with Chromium 156.0.8078.4:

| Check                         | Observed result                                                                                                                                      | Boundary                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Integrated gate               | 118 tests in 15 suites; formatting, lint, strict types, build, secret scanning pass                                                                  | Providers blocked                                                      |
| Trusted input and DOM         | Double/triple Shift, immutable point context, native editing, focus, selection privacy pass                                                          | Synthetic session context                                              |
| Real 65-second capture/export | 2 overlapping audio segments, 33 frames; video/image hashes and every ZIP checksum match                                                             | Actual tab media; mocked processing                                    |
| Live user journey             | Actual toolbar/readiness/recording/markers/navigation/analysis/download pass; 2 timed statements, 1 grounded reference finding                       | 4 real provider requests in the final run                              |
| Lifecycle and actual crash    | Controls-independent recording, origin gap/restoration, clean tab close, retained bytes/frames and explicit recovery gap pass                        | Fake microphone; no crash-media playability guarantee                  |
| Full-duration capture         | Automatic stop at 1,799,997 ms; 31 independent audio files cover the full timeline with every boundary overlapping; 900 frames, maximum gap 2,002 ms | Actual tab video; synthetic microphone                                 |
| Full-duration export          | 30,359,181-byte ZIP; original 19,568,467-byte video and all 900 images match SHA256, every entry passes CRC                                          | 31 mocked transcriptions and 15 mocked analysis batches; no paid calls |

The long capture's offscreen JavaScript heap was 15.9 MiB initially (also the
highest sampled value) and
5.6 MiB at the final sample. This is not total native, media, GPU, or process memory.
Live compatibility and the reference finding were checked separately from the
long fixture's mocked provider output. These results do not establish general AI
accuracy, hardware microphone behavior, or semantic audio/video synchronization.

FFmpeg also decoded both tracks of the complete thirty-minute WebM to null with
`-v error -xerror` and no errors. This validates the full stream, rather than only
the browser's initial loaded-data event. Packet timestamps were inspected, but
variable-rate video packets can omit duration; this is not a semantic sync test.
For a retained synthetic recording, this optional local check can be repeated with:

```sh
ffmpeg -v error -xerror -i .local/browser/run-<id>/export-check/original.webm -map 0 -f null -
```

On 2026-10-18, the disjoint double Control/Shift mapping passed trusted Chromium
input checks, including immediate frozen points and a late third Shift without a
point. The canvas/microphone integration passed marker-only finding previews,
labeled contextual images in Markdown, machine-readable association provenance,
text sanitation, and streamed ZIP checks with mocked providers. A fresh 65-second
actual-tab run produced 33 frames and two audio segments; exported video/images
matched hashes and every ZIP entry passed CRC. These checks made no live provider
requests and do not revalidate model behavior after the prompt clarification.

The UX/reliability revision on 2026-10-18 passed 180 tests in 18 suites plus the
format/lint/type/build/secret gate. Latest-build Chromium checked cached provider
verification across same-key save/reopen, mocked HTTP 401 recheck invalidation, two-tab
target safety, local setup cancellation, and trusted in-tab notices without layout
or focus changes. An eight-second actual-tab capture used a fake microphone.
The lifecycle runner also closed all controls during real capture and then injected
a test-only ended event on the captured microphone track: it required interrupted
status, retained failure history, cleared active capture, ERR badge, a page notice
visible to the browser accessibility tree, and visible details after reopening.
This is simulated track loss, not a hardware-disconnection claim. The media runner
checked successful export retry clearing its current error while retaining history,
and code/count-only diagnostic copying. All these checks used blocked or mocked
providers; no live compatibility or paid requests were involved in this revision.
The user's earlier failure without visible text cannot be reconstructed from code
inspection alone. Its historical cause remains unknown.

A new browser-fixture race was reproduced with safe write-order tracing: the fixture
published a synthetic verification before its queued key save cleared the prior
receipt. Production verification already uses the provider settings lock. The
fixture now waits for the completed save notice and publishes under that same lock.
Two fresh parallel Chromium runs passed afterward without retries or weaker checks.

On 2026-10-19, a fresh baseline gate passed 180 tests in 18 suites plus formatting,
lint, strict types, build, and secret scanning. Chromium 156.0.8078.4 passed the
existing browser, media, selection, trusted-marker, and crash-inclusive lifecycle
checks. These provider-free checks used isolated profiles and synthetic microphone
input; the lifecycle interruption was a simulated track-ended event.

One explicitly enabled bounded live run then passed the actual toolbar, paid
connection verification, selected-tab recording, markers, navigation, analysis,
and ZIP download. It made four provider requests and reported $0.002242 usage
(not a billing cap). The isolated credential-bearing profile was removed. The
6,888 ms recording yielded two transcript statements, four frames, and one finding.
Separate inspection of the exported report and cited screenshot confirmed the
expected missing-blue-button observation, a resolving source statement, an existing
relative image path, and matching model-cited provenance in `issues.json`. The finding
invented no expected workflow action, reproduction steps, or blocking impact. No
additional findings were returned for this fixture. This narrow semantic check does
not establish delayed/corrected narration quality or general model accuracy.

The new immediate-Stop journey reproduced a product defect twice: stopping roughly
100 ms after completed Start could save status `stopped` with audio and a screenshot,
but no combined-video file. Empty recorder payloads were ignored and closing an
unopened media handle succeeded, so finalization never checked for actual video.
Finalization now counts successfully persisted video bytes and records an actionable,
nonretryable `recording-empty` interruption when none exist. Available audio and
frames remain local, streams are released, and an existing setup/storage cause is
preserved. Synthetic recorder tests cover both empty and absent final payloads.

The live run above preceded this finalization fix. The provider adapters and prompts
were unchanged; checks of the fixed build use blocked or mocked providers. The
synthetic report fixture preserves an unmarked observation, delayed source statement,
correction, direct versus contextual images, unchanged model evidence IDs, and an
explicit incomplete association. Predetermined findings test report/source integrity,
not provider interpretation of corrections.

The fixed build passed `npm run verify` with 184 tests in 18 suites and all
format/lint/type/build/secret checks. Updated browser acceptance passed exact
24-hour cache expiry (including the specific background rejection), changed-key
invalidation, same-key reuse, setup cancellation, HTTP401 invalidation, and target
safety. Media acceptance showed two visible HTTP402 analysis failures across
controls reopening, followed by recovery with exactly one transcription and three
analysis calls, preserved checkpoints, and retained failure history. Lifecycle
acceptance with `LIFECYCLE_CRASH=1` observed immediate Stop at 106 ms with zero video
bytes and a visible retained failure, then three playable production Start/Stop
cycles, simulated microphone loss, interruption notices, and crash recovery; all
provider requests were blocked. These results establish the new failure path, not
the unknown historical cause of the user's silent failures.

A fresh fixed-build 65-second actual-tab capture/export passed: 65,066 ms, 33 frames,
two independently finalized audio segments, 616,145 video bytes, and a 1,029,814-byte
ZIP. Video and every image matched their original hashes, and all ZIP entry checksums
passed. Processing used two mocked transcriptions and one mocked analysis; no paid
requests occurred. Offscreen JavaScript heap samples were 20.0 MiB initially/peak and
11.9 MiB finally, not total native/media/GPU/process memory. The 30-minute soak was
not repeated because duration, storage format, and export behavior were unchanged.

During harness development, assertions initially raced unfinished Start and restored
an assumed synthetic key instead of the stored key. Waiting for completed setup
and restoring the actual original key/receipt resolved those fixture failures; they
were distinct from the reproduced zero-video finalization defect.

## Walkthrough launcher probe — November 12, 2026

The prepared launcher passed headed, native-window ad hoc probes on November 12,
2026: actual captured frames, Hide/reopen, same-origin and changed-origin recovery,
and Stop to the exact session's review. Worker provider requests and requests to an
unrelated loopback server were blocked; the latter received zero requests. Closing
through the launcher during capture finalized it as stopped, cleared active capture,
and removed the temporary directory. Independent review also checked cleanup after
startup SIGINT and a missing build. These ignored scratch probes are not a permanent
test suite or human study. Fresh `verify` passed 204 tests in 19 suites and all gate
checks; `test:ui` passed 22 accessibility states and `test:floating` nine scans with
actual tab capture. No live provider calls or hardware-microphone checks were made.

## Floating-controller reference run — November 12, 2026

The integrated `npm run verify` gate passed 204 tests in 19 suites, formatting,
lint, strict types, extension/landing builds and repository secret scanning.
`test:ui` passed 22 accessibility states, including requested older/missing-session
routing. `test:floating` passed nine iframe accessibility states and the actual
native-window capture journey, with denied microphone/diagnostics recovery,
trusted settings permission recovery, document-bound authority, draft remounts,
keyboard/pointer movement, real 200% zoom, Hide/reopen, navigation/origin recovery,
markers, Stop to the exact session, and preparation of another session.

Actual captured frames were inspected: the visible dock appears in the image;
a later hidden-controls frame does not contain it. Two trusted point markers
retained page evidence. No provider requests occurred. This is an obstruction
check, not automatic removal of controls from existing media.

The existing browser, media, selection and trusted-marker suites passed. A fresh
native 65-second actual-tab capture/export produced 65,043 ms, 33 frames, 773,045
video bytes and a 1,615,706-byte ZIP. Video/image hashes matched and every ZIP
checksum passed. Processing used two mocked transcriptions and one mocked analysis.
The sampled offscreen JavaScript heap was 24.5 MiB initially/peak and 13.6 MiB
finally; native/media/GPU/process memory was not measured.

Crash-inclusive lifecycle acceptance passed after destroying both the workspace
and floating control document: origin-gap/restoration, clean tab closure,
three playable Start/Stop cycles, simulated microphone loss, visible retained
failure and browser-crash recovery. Immediate Stop at 98 ms retained an explicit
zero-video interruption rather than claiming a usable recording. Crash-interrupted
media playability and physical microphone disconnection were not asserted.

Independent Elephant and fresh-context Goldfish reviews kept their initial
findings separate. They verified fixes for Workspace Start/floating Stop binding
and pending-setup Cancel reachability. Native pointer/keyboard/zoom rechecks
resolved the emulated-viewport finding as a testing boundary; no speculative CSS
fix was applied. A new full-workspace footer contrast failure was corrected and
independently rechecked at 5.43:1. Human/assistive-technology validation, a new paid
provider check, and a repeated 30-minute soak were not performed. Neutral pilot
tasks are prepared; landing/demo alignment awaits observations.

## Prompt/output evaluation reference run — November 12, 2026

The fresh pre-change `npm run verify` baseline passed 204 tests in 19 suites. The
integrated evaluation foundation passed 231 tests in 20 suites, formatting, lint,
strict types, extension/landing builds and repository secret scanning on Node.js
22.22.0. `npm run test:quality` and `npm run eval:quality` each passed 27 checks;
the latter generated four ignored report/handoff comparisons. An independent
reviewer reran both commands, inspected the artifacts and actual changes, and found
no material open findings.

The 13 authored cases cover claim limits, negation/corrections, delayed narration,
repetition, uncertain causes/images, omissions, captured instructions and separate
exploratory requests. A schema/reference-valid invented-impact response passes the
adapter but fails the fixture annotation, demonstrating that reference validity
cannot establish semantic support. Actual pipeline request capture confirms a
151000 ms correction is absent from the first batch's 150000 ms narration window
and present in the next batch. Context selection separately omits a whole correction
statement with truthful omission metadata. Neither check measures interpretation.

Production ZIP replay passed entry CRC checks, media SHA256 comparisons, exact
report/findings checks and relative image resolution. The four compact outputs
retain quotes, source times, original evidence IDs, uncertainty and hypotheses;
temporal candidates remain separate from direct citations. Their lower word counts
are a structural observation, not evidence of better coding-agent performance.

All responses are predetermined. The baseline prompt is captured from a mocked
request; two candidate overlays remain unmeasured. Fixture-specific semantic checks
need manual review for paraphrases. The synthetic JPEG includes an answer cue and
is unsuitable for visual-accuracy scoring; the video is non-playable placeholder
data. Capture, decoding and synchronization were not tested in this exploration.
Production prompts/schema/export, BYOK, direction B and prototype A were unchanged.
No paid/provider calls, browser/capture suites, owner UI test or duration soak ran.

## Neutral visual inputs and comparison preparation — November 12, 2026

The follow-up replaces the answer-cued JPEG with six distinct synthetic UI states
rendered from tracked local HTML/CSS. `npm run fixtures:quality` passed on Chromium
156.0.8078.4; regenerating all six images produced identical SHA256 hashes on this
platform. Cross-platform font/browser byte identity is not guaranteed. The renderer
uses an isolated headless browser, blocks page network routes and loads no credentials.
Both the coordinator and independent reviewer visually inspected the six JPEGs.

The corrected source explicitly retracts the missing-button claim, without an
unsupported scrolling explanation. Notifications now has matching visual context.
Delayed narration points between samples at 500 and 2000 ms, so its authored
association remains uncertain. The missing-image request contains no image blocks.
The truncation request uses the actual selected 256 statements and omission metadata;
the complete 257-statement source is retained only for the evaluator.

`npm run test:quality` and `npm run eval:quality` passed 29 checks. Generation writes
39 complete POST bodies (13 cases × three variants), separated from evaluator-only
oracles and blank scoring material. The full captured production request is retained;
only system text changes between variants. Tests and an independent artifact audit
checked equality outside that text, ordered image SHA256 hashes, schema/model
parameters, neutral frame paths and absence of evaluator data/credentials in inputs.
All 39 score rows remain unrun/null; six exploratory rows are excluded from defect
aggregates. Compact-handoff preservation criteria and future reader tasks are prepared,
not results of a reader study.

The final integrated `npm run verify` passed 233 tests in 20 suites, formatting,
lint, strict types, extension/landing builds and secret scanning (151 repository
files). An initial gate reached secret scanning after the other checks passed but
failed on the unstaged deletion of the old JPEG: the scanner still listed its
tracked path. Staging the task-owned replacement/removal corrected that inventory;
the complete gate then passed without a scanner change. Independent review found
no material open findings.

No provider/model calls, production prompt/schema/export/UI changes, owner UI test,
recording/capture suites or duration soak occurred. Request equality and synthetic
replay do not establish model accuracy or a prompt-quality gain. The video remains
non-playable placeholder data. BYOK, direction B and prototype A are preserved.

## Live provider and capture start runs — December 14, 2026

On 2026-12-14 the live journey first failed readiness with HTTP 404: OpenRouter had
retired `google/gemini-2.5-flash` ([ADR 0019](adr/0019-replace-retired-analysis-model.md)).
With `google/gemini-3.8-flash` the full journey passed twice (4 provider requests each,
reported 0.014 and 0.012 USD), with `referenceObservationLinked`. One earlier attempt
failed at tab setup ("did not produce video frames"), as the 65-second capture did
intermittently; this is a setup flake, not a provider failure. The live runner now uses
the real window size (`viewport: null`): with Playwright's emulated 1280×720 viewport the
captured surface was about 1280×635, so drawn markers sat about 40 CSS px too high. The
corrected run drew the point marker on the marked Cancel button.

The intermittent setup failure "The selected tab did not produce video frames" was
reproduced with 6-second actual-tab captures: 3 of 8 runs passed. Temporary
diagnostics showed a live video track and `readyState` 0 for the full 10-second wait,
so the static fixture page delivered no first frame. Repainting the page during start
made 8 of 8 pass. With the product fix (a transparent 1-pixel element repainted for
about four seconds before `record`), 10 of 10 runs passed without test help. Review
then extended the repaint to about 12 seconds, so it covers microphone acquisition plus
the full 10-second first-frame wait, and made the injection immediate and unawaited so
it cannot delay the short-lived tab stream ID. The revised build passed 10 of 10
short captures, the marker and lifecycle suites, and a 65-second capture/export.
Pages without script access still depend on natural repaints.

## Testbed and live runs — December 23, 2026

The seeded testbed shop ([`testbed/`](../testbed/README.md)) was recorded twice through the real
toolbar, panel, settings, tab capture, markers, diagnostics, analysis and ZIP download,
with synthesized German and English narration as the microphone input. Each run used four
provider requests (reported 0.037 and 0.038 USD). Both reports contained all eight seeded
bugs and did not report the intentionally sold-out product. The debugger permission was
granted in a test copy of the manifest, so its native prompt was not covered. Hardware
microphones and human speech were not tested.

The marker suite runs on a plain `http://` page that is not localhost, like an app on a
local network. Chrome withholds `crypto.randomUUID` there; before December 23, 2026 every
marker and click on such pages was lost. `scripts/create-store-assets.mjs` exercises the same
condition end to end, from capture to ZIP.

The lifecycle suite failed intermittently in CI because its first click after the controls
opened or expanded could land on the page behind them: for a moment Chromium still routes
input by the old frame area. The shared helper now clicks once the pointer demonstrably
reaches the button. Under the same CPU load on December 23, 2026, 2 of 180 reopen sequences
lost a click before the change and 0 of 401 after it.
