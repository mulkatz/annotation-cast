<p align="center">
  <img src="docs/assets/annotation-cast-icon.png" alt="Annotation Cast icon" width="128" height="128" />
</p>

<h1 align="center">Annotation Cast</h1>

<p align="center"><strong>Early preview – actively developed</strong></p>

<p align="center">
  Turn narrated web app tests into illustrated issue reports for coding agents.
</p>

<p align="center">
  <a href="https://github.com/mulkatz/annotation-cast/actions/workflows/verify.yml"><img src="https://github.com/mulkatz/annotation-cast/actions/workflows/verify.yml/badge.svg" alt="Verification status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/user-guide.md">User guide</a> ·
  <a href="docs/testing.md">Testing</a> ·
  <a href="CONCEPT.md">Concept</a>
</p>

<p align="center">
  <a href="docs/assets/demo.mp4"><img src="docs/assets/demo.gif" alt="Annotation Cast recording a synthetic app, adding markers, analyzing, and exporting a report" width="800" /></a>
</p>

<p align="center">
  <em>Silent walkthrough. Synthetic app and microphone; AI responses mocked.</em><br />
  <a href="docs/assets/demo.mp4">Watch the video</a> ·
  <a href="docs/assets/demo-poster.png">Still preview</a>
</p>

## Why Annotation Cast?

- **Describe what you see.** Record a selected tab and your microphone, with optional markers.
- **Keep the original context.** Points freeze page details; rectangles identify a region.
- **Review the evidence together.** Findings link narration, screenshots, timestamps, and context.
- **Resume incomplete analysis.** Saved checkpoints and visible failure details support retries.
- **Take the report with you.** Export a ZIP for a person or coding agent. No custom backend.

## Quick start

Requires **Node.js 22.12+**, **Chrome/Chromium 120+**, and a personal **OpenRouter key**.

```sh
git clone https://github.com/mulkatz/annotation-cast.git
cd annotation-cast
npm ci
npm run verify
```

1. Open `chrome://extensions`, enable **Developer mode**, and select **Load unpacked → dist**.
2. Pin **Annotation Cast**, open the web app you want to test, and click the extension toolbar button.
3. Choose **Set up connection** in the floating panel. Save your OpenRouter key and select **Verify connection**. Sample API requests may incur charges.
   A verified connection is reused for up to 24 hours; microphone, tab, and storage are checked
   before each recording.
4. Return to the target and reopen the toolbar panel. Add an objective and optional context.
   Select **Start recording**, speak during the microphone check, and keep working as the
   panel collapses to a recording dock. First microphone access may need **Settings**.
5. Select **Stop** in the dock. The saved session's transfer review opens automatically.
   Review the transfer overview, confirm what will be sent,
   select **Start analysis**, inspect the findings, then **Download ZIP**. Keep the workspace
   open during analysis and export; completed processing checkpoints are retained for retries.

Only the selected tab and microphone are recorded; tab audio is excluded. Closing controls
keeps capture running. Sessions stop automatically after 30 minutes. Rebuild and reload
the unpacked extension after code changes.

[Full operating guide →](docs/user-guide.md)

## Mark what matters

| Action                                    | Control                   |
| ----------------------------------------- | ------------------------- |
| Freeze a point and its page context       | Double Control            |
| Draw a rectangle without creating a point | Double Shift, then drag   |
| Cancel rectangle drawing                  | Escape                    |
| Fallback point / rectangle                | Alt+Shift+P / Alt+Shift+R |

Gestures work in the recorded page with site access. You can also narrate without a marker.
[Gesture details and permissions →](docs/user-guide.md#recording-and-evidence)

## An illustrated report, with its sources

Open **`report.html`** from the exported ZIP in a browser: a findings overview, then each
finding with what the user said, the marked screenshot, and technical details on demand.
Coding agents start with **`report.md`**: one self-contained block per finding with verbatim
statements, page URL, marker region, the DOM elements under it, image paths, and nearby
console errors or failed requests. `findings.json` holds the same content as structured data.
Each marker captures its own full-resolution
frame, and report images show the marker drawn in red from its recorded coordinates, with an
enlarged detail. Model-cited images, marker frames, and automatically selected temporal
candidates are labeled separately; proximity does not establish support.

The ZIP also includes `findings.json`, `recording.webm`, `issues.json`, `transcript.json`, `events.json`,
`session.json`, `screenshots/`, and `screenshots/annotated/`, with relative references for people and agents.
[Export format and recovery →](docs/user-guide.md#processing-recovery-and-zip-format)

## Privacy and preview limits

- Capture stays local until you start analysis; audio, selected images, and context then go
  directly to OpenRouter and its routed providers. API verification and analysis may cost money.
- Supported text secrets are sanitized locally. **Audio, images, and video are not automatically
  anonymized.** Keys stay in extension storage and are excluded from exports.
- AI findings are **unreviewed**. Check their sources; ambiguous or missing evidence remains possible.
- Export requires successful analysis. This preview has no raw-export mode, results editor, or
  automatic code fixing. Crash recovery is best effort; interrupted media may be unplayable.

[Provider and privacy details →](docs/user-guide.md#providers-and-privacy) ·
[Validation evidence and limitations →](docs/testing.md)

## Development

`npm run verify` checks formatting, lint, strict types, synthetic tests, build, and secrets.
Default verification and CI block or mock providers; paid live checks require explicit opt-in.

The landing page in `site/` is static HTML and CSS without scripts, served at
<https://annotation-cast.mulkatz.dev> through Cloudflare Workers static assets (`wrangler.json`,
deployed with `npx wrangler deploy`). `site/sample/` is a copy of
the synthetic bundle that `npm run test:report` writes to `.local/report-sample/bundle`; copy it
again after report format changes. The landing page uses its own image copies in `site/assets/`
and quotes times from the sample; update both when the sample changes.

`npm run package` zips the built `dist/` into `.local/annotation-cast-<version>.zip` for the
Chrome Web Store; listing texts and permission justifications are in
[docs/chrome-web-store.md](docs/chrome-web-store.md).

[Commands and acceptance tests](docs/testing.md) ·
[Architecture decisions](docs/adr/) ·
[Continuation prompt](docs/continuation-prompt.md)

Licensed under the [MIT License](LICENSE).

### Third-party assets

The bundled Space Grotesk font (`public/fonts/space-grotesk.ttf`) is licensed under the
[SIL Open Font License 1.1](public/fonts/space-grotesk-OFL.txt).

## Product preview

The toolbar opens a compact floating session panel over the selected page. Recording
collapses it to a movable dock; Stop opens that session's transfer review. Hide controls
for unobstructed subsequent frames, then reopen them with the toolbar. Visible controls
can appear in the recording. Restricted pages use a trusted fallback window.
Settings, analysis, and export remain in the extension workspace. A is retained as a
comparison in the standalone interaction lab; no human pilot results are claimed.

`npm run build:landing` prepares the marketing site in `dist/landing` after the
extension build. `landing/design.html` compares two art directions.
`npm run package:extension` verifies and packages the extension locally for store
review; it does not publish. See [launch preparation](docs/product/launch.md).
