# Testing

Every default check uses synthetic data and blocks or mocks AI providers. Paid live
checks need an explicit opt-in. Dated results and their limits are recorded in the
[validation log](validation-log.md).

## Development commands

```sh
npm run verify          # formatting, lint, strict types, synthetic tests, build, secrets
npm run format          # apply formatting
npx playwright install chromium
npm run test:ui         # accessibility, keyboard, reflow, and UI state contracts
npm run test:floating   # actual floating-panel capture, remount, and transfer-review entry
npm run test:browser    # setup, microphone, toolbar, page access, provider cache
npm run test:media      # canvas/microphone, mocked AI, checkpoints, streamed ZIP
npm run test:review     # recording review on synthetic local sessions
npm run test:report     # synthetic bundle through pipeline/export; report.html rendered from disk
npm run test:selection  # DOM ranges, hidden/form text omission, traversal limits
npm run test:markers    # trusted gestures, frozen point context, rectangle and focus
npm run test:quality    # synthetic response replay, context boundaries, report/ZIP integrity
npm run eval:quality    # same checks plus ignored prompt/output comparison artifacts
npm run fixtures:quality # regenerate synthetic screen JPEGs locally with blocked network
LIFECYCLE_CRASH=1 npm run test:lifecycle
```

`tests/setup.ts` blocks real fetch by default. Provider tests use synthetic fixtures;
no credentials, private captures, or user sessions belong in the repository.
Browser artifacts, isolated profiles, and scratch work live in ignored `.local/`.

The [prompt/output evaluation guide](quality-evaluation.md) documents the annotated
synthetic corpus and scoring rubric. `eval:quality` writes comparisons under
`.local/quality-evaluation/`; it never loads `.env` or calls a provider. Replies are
predetermined fixtures. Passing replays establish contract, context and export
behavior, not model interpretation or prompt quality. Candidate prompts remain
unmeasured; the production prompt and export format are unchanged.

The local secret scan prints locations/types only. CI also runs pinned Gitleaks CLI
full-history scans for pushes and pull requests, including forks, without credentials,
license keys, or PR commenting. Before first publication, scan full Git history.
Repository scanning and runtime media sanitation are independent requirements.
CI runs the 65-second capture/export, crash-inclusive lifecycle, trusted gestures,
media, and DOM selection checks with blocked or mocked providers. Live APIs and
the half-hour soak remain opt-in.

See the [user guide](user-guide.md) for operating instructions.
For a visible, owner-operated synthetic extension session, build and run
`npm run walkthrough`; follow the [local walkthrough](walkthrough.md).
It blocks providers and deletes its temporary sessions on exit.

## Verification layers

- `npm run verify` checks strict types, formatting, lint, synthetic behavior, build,
  and secrets with real provider fetch blocked by default.
- `npm run test:browser`, `npm run test:selection`, and `npm run test:markers`
  exercise the actual extension UI, browser permissions, DOM evidence, trusted
  keyboard gestures, and focus behavior without paid requests.
- `npm run test:media` records synthetic canvas/microphone media and exercises
  production local storage, mocked provider contracts, and streamed ZIP integrity.
  It also drives analysis failure, reopening controls, another failed retry, and
  recovery through the production UI, asserting checkpoint reuse and visible history.
- `LIVE_API=1 npm run test:live` drives the real product journey with the synthetic
  reference app and actual provider calls. Its full-journey result must pass every
  stage; a successful partial canvas result cannot turn a failed tab journey green.

The runner drives the actual toolbar and production controls: save a key, run real
readiness, start the selected tab and synthetic microphone, place modifier markers,
navigate, stop, analyze, and download a ZIP. It uses a local synthetic app and the
bundled synthetic spoken WAV, never a personal page or hardware microphone.
The reference narration reports a missing blue primary button. The runner checks
that a finding cites the timestamped source statement containing that observation;
`referenceObservationLinked` establishes that link, not semantic correctness.
Inspect the synthetic ZIP report for correct descriptions, negations, false findings,
and visual association separately from timestamp, sanitation, and archive integrity.
The absence-only reference also requires null expected behavior, no invented
reproduction steps, and no workflow-blockage claim in its title or description.
These targeted checks caught an actual unsupported impact claim; they are not a
general semantic validator for arbitrary recordings.

Only the two production OpenRouter endpoints are allowed, with at most 12 request
attempts and an eight-minute deadline. The short fixture creates about ten seconds
of audio and two images in the partial path. Production request token/retry limits
still apply. Requests may incur charges; reported usage costs are aggregated when
the provider supplies them and are not a guaranteed hard billing cap. The runner
performs no arbitrary automatic reruns or additional model searches.

If actual tab capture fails, that stage stays failed and the command exits nonzero.
The runner then attempts a separate, explicitly labeled canvas-video session through
real transcription, real analysis, and the actual results/download UI. It seeds only
synthetic media through production local storage; it does not bypass recording
readiness, replace the failed tab path, or establish tab/microphone synchronization.
A failed readiness probe stops paid processing rather than retrying an unsuitable pair
through the partial path.

Ignored `.local/user-acceptance/run-*` contains synthetic ZIPs and a scrubbed summary.
The isolated browser profile, including its key, is deleted on completion. No HAR,
trace, request bodies, headers, key values, or provider response bodies are logged.
A cleanup failure is reported and must be resolved before sharing local artifacts.

## Live acceptance with a real provider

The normal verification gate and browser tests block paid providers. The separate
user acceptance runner uses a personal key and must be enabled explicitly:

```sh
npm run verify
npx playwright install chromium
LIVE_API=1 npm run test:live
```

Configure `OPENROUTER_API_KEY` in the process environment or ignored project `.env`.
The runner checks `LIVE_API=1` before loading that file or starting any network access.
Never put credentials in command arguments, fixtures, reports, or version control.

The browser harness keeps `--use-fake-device-for-media-stream` for synthetic
microphone input and grants only microphone permission. Do not add
`--use-fake-ui-for-media-stream`: that automation switch caused tab video
`NotFoundError` in the tested Chromium builds. Removing it restored genuine tab
capture; a 65-second production recording and exact fixture-color checks passed.
This was a harness failure, not proof that the browser could not capture tabs.

## Floating controller checks

`npm run test:floating` invokes the real toolbar, drives the dedicated session frame
with browser pointer/keyboard input, and uses actual tab video plus a synthetic
microphone. It seeds only the cached provider receipt; local Start checks and capture
remain production operations. Provider traffic is blocked. It exercises draft
remounts, denied microphone recovery, keyboard/pointer movement, short/narrow views,
browser zoom, hide/reopen, origin loss/restoration, markers, Stop, and exact-session
transfer review. It scans the iframe directly with axe, including revealed states.

Ignored `.local/floating/run-*` contains synthetic screenshots, two frames sampled
from the real capture (dock visible and hidden), and a bounded summary. Inspect the
images manually; they are not approved visual regression baselines. The test removes
its isolated profile and copied extension. A passing journey does not prove invisible
controls, hardware permission behavior, or human usability. The existing workspace,
media, export, and crash suites continue to exercise their own lifecycle boundaries.

The floating suite uses `viewport: null`, native browser window bounds, and actual
browser zoom. In the tested Chromium build, combining tab capture with Playwright's
emulated device metrics changed the iframe's internal viewport without changing its
host size and broke hit-testing. Native windows reproduced correct geometry and
pointer input; no forced clicks or simulated-video substitute is used. Chromium's
native minimum window width was 500 pixels; 200% zoom tests the narrower CSS view.
Raw CDP screenshots avoid a separate clipped screenshot artifact at browser zoom.
Record actual viewport dimensions rather than labeling requested window bounds as
observed dimensions. This does not establish behavior on every browser/platform.

## Lifecycle checks without providers

```sh
npm run test:lifecycle
LIFECYCLE_CRASH=1 npm run test:lifecycle
```

These isolated checks use actual synthetic-app tab video, a fake microphone, and
synthetic readiness only; they load no `.env` and block provider requests. They
close and reopen controls, change origin from `127.0.0.1` to `localhost`, verify a
visible context gap while frames continue, restore access through the actual
toolbar, place a trusted Control marker, and close the selected tab. Clean closure
must finalize a stopped session with decodable video and independent audio.
The runner also stops immediately after completed Start: it requires playable media
or a durable, visible nonretryable empty-video failure after reopening controls.
Three further production Start/Stop cycles in the same offscreen document wait for
persisted video before normal Stop, decode the results, check released streams,
and preserve the provider receipt; one cycle reopens controls during capture.

The optional crash case crashes only its isolated browser process and restarts
the same profile. It requires interrupted status, retained flushed media/frames,
and a recovery gap; it does not require or claim playable crash-interrupted media.
Failures remain nonzero. All temporary profiles and synthetic media are removed.

## Longer recording checks

The live runner is intentionally limited to short synthetic sessions; its media
inspection may read one short video into memory to compare exported hashes.
A short passing journey establishes only that tested model routing and browser build.
After it passes, run the provider-free capture modes:

```sh
BROWSER_CAPTURE=1 BROWSER_RECORD_SECONDS=65 BROWSER_EXPORT=1 npm run test:browser
BROWSER_CAPTURE=1 BROWSER_RECORD_SECONDS=1800 BROWSER_EXPORT=1 npm run test:browser
```

The 65-second mode checks independently decodable segments, start/end coverage,
and every overlap boundary. The 30-minute mode requires automatic stop, at least
850 sampled frames reaching the final ten seconds, and no long frame gaps. It
samples the offscreen JavaScript heap; native/media/GPU/process memory is not measured.

`BROWSER_EXPORT=1` closes the capture browser before reopening its isolated profile.
It runs the production processing and download UI with explicitly mocked provider
responses, checks every ZIP entry checksum, and compares the video and all image
SHA256 hashes to their originals. Original video and archive reads stream from disk.
It establishes full-size storage/export integrity, not long-form transcription quality.
These commands load no `.env` and never call paid providers.

Profiles are deleted by default. Set `BROWSER_KEEP_ARTIFACTS=1` only to retain the
ignored synthetic profile, then rerun a fresh stopped recording's export with:

```sh
npm run test:soak-export -- .local/browser/run-<id>
```

The export check rejects an active profile and requires unprocessed synthetic
capture data. Do not point it at a personal browser profile. CI runs the 65-second
record/export case and the crash-inclusive lifecycle case; the half-hour soak is
an explicit longer local check.

To check recording review at 30-minute scale, build first and run
`REVIEW_LONG=1 npm run test:review` with FFmpeg on `PATH`. The check adds an
indexed synthetic WebM and 900 transcript entries to the raw browser-recorded
fixture. It exercises a late seek and transcript following without a
real-time 30-minute capture. The review runner blocks remote requests.

Full-duration subjective playback/synchronization, hardware permissions, and
total process memory still need separate assessment. Reference sessions should separately
score delayed observations, corrections, repeated issues, hover-state association,
false findings, permissions, diagnostic interruptions, and export evidence. Automated
synthetic media checks do not establish subjective finding quality or every platform.

## Report quality testbed

[`testbed/`](../testbed/README.md) measures report quality against a known answer key:
a synthetic shop with eight seeded bugs, a narration script, an evaluation prompt, and
`npm run testbed:check`, which checks each bug in Chromium. Run it with
`--expect-bugs` on the original shop (all present) and with `--dir <copy>` on a copy
an agent patched from the report (exit 0 at 8/8).

## Manual acceptance walkthrough

Use a synthetic app and a short reference narration before testing real data.

1. Deny microphone access, try a bad key, and verify recording stays blocked. With
   a working key, readiness must return timed speech and correctly identify the sample image.
2. Record a hover state and mark it with double Control. Move the pointer or change
   DOM/styles afterward and verify the point retains its second-tap context.
   Double Shift must open rectangle mode without saving a point, even with a late
   third Shift; draw two nearby rectangles and test Escape. Try both fallback shortcuts,
   change the saved timing before a new recording, and check that held/chorded keys
   and ordinary editing do not create markers. Select ordinary text and mark it. Say a
   delayed observation, correct an earlier statement, repeat one issue, and describe
   one issue without a marker.
3. Navigate within the tab, change origin, restore page access, scroll, resize/zoom,
   and inspect inaccessible iframe context. Verify separate microphone, recording,
   diagnostics, and context statuses. Open DevTools with diagnostics enabled and
   confirm recording continues after diagnostics disconnects.
4. Close/reopen controls during capture. Stop normally, then repeat with selected-tab
   closure. Repeat Start/Stop and try stopping immediately after Start completes;
   require playable media or an explicit retained failure. Inspect the video and
   captured marker coordinates/styles/selection.
5. Include synthetic bearer/key/query secrets in page/log text. Review the transfer
   overview and export: supported text matches must be absent; the unchecked-media
   warning must remain explicit. Do not use real secrets for this test.
6. Simulate a provider failure after transcription. Retry without repeating completed
   requests, including a second failed retry with visible details after reopening.
   Cancel analysis, reload controls, and resume. Inspect every ZIP file,
   its relative references, screenshots, source quotes, and uncertain associations.
7. Run a full 30-minute session, checking synchronization and bounded memory, playable
   WebM, automatic stop, ZIP integrity, and sufficient disk space. Test browser restart
   recovery separately. Score detection, false findings, and image association independently.

## Documentation demo

Requires Playwright Chromium (`npx playwright install chromium`) and FFmpeg/FFprobe
on `PATH`. Build the extension, then generate the README demo:

```sh
npm run build
node scripts/create-demo.mjs
```

The silent demo opens the floating session panel with the real toolbar action, starts
recording from it, places a point and a rectangle marker without first clicking the page,
stops into the transfer review, and analyzes and exports with actual selected-tab capture
against a synthetic app with a fake microphone and mocked AI responses. It loads no `.env`,
uses an isolated profile, and makes no paid provider calls. Raw recordings, profiles,
and scratch files stay in ignored `.local/`; final documentation media is written to
`docs/assets/`. This demonstrates the workflow, not live provider compatibility.

## Product surfaces and release preparation

The public website is the static `site/` directory, deployed by `wrangler.json`.
`npm run test:ui` serves it locally and checks keyboard skip link, local anchors,
GitHub links, horizontal overflow and axe at 360, 768 and 1440 px, and the privacy
page at 360 px. `npm run package` runs the integrated verification gate and creates
`.local/annotation-cast-<version>.zip` from `dist/`. Nothing is uploaded. The release
procedure is documented in [releasing](releasing.md).

UI reviews, context separation, manual acceptance, and visual-testing limits are
documented in [UI and UX quality checks](ui-quality.md).
