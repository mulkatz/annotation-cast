<p align="center">
  <img src="docs/assets/annotation-cast-icon.png" alt="" width="112" height="112" />
</p>

<h1 align="center">Annotation Cast</h1>

<p align="center">
  <strong>Say what is wrong. Mark where. Hand your coding agent the evidence.</strong><br />
  A Chrome extension that turns a narrated test of your web app into an illustrated issue report.
</p>

<p align="center">
  <a href="https://github.com/mulkatz/annotation-cast/actions/workflows/verify.yml"><img src="https://github.com/mulkatz/annotation-cast/actions/workflows/verify.yml/badge.svg?branch=main" alt="Verification status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/status-early%20preview-f2cf45" alt="Status: early preview" />
</p>

<p align="center">
  <a href="https://annotation-cast.mulkatz.dev">Website</a> ·
  <a href="https://annotation-cast.mulkatz.dev/sample/report.html">Sample report</a> ·
  <a href="#install">Install</a> ·
  <a href="docs/user-guide.md">User guide</a> ·
  <a href="https://annotation-cast.mulkatz.dev/privacy">Privacy policy</a>
</p>

<p align="center">
  <a href="docs/assets/demo.mp4"><img src="docs/assets/demo.gif" alt="Recording a sample app, marking a point and an area, reviewing the transfer, and exporting a report" width="800" /></a><br />
  <em>Real extension, fictional app. Synthetic microphone, mocked AI responses. <a href="docs/assets/demo.mp4">Watch as video</a></em>
</p>

## Why

A screenshot shows a broken state. It does not say what you expected, how you got there, or
which part matters. Annotation Cast records all of it while you simply talk and click, and
keeps every finding tied to its source: your words, the marked screenshot, and the page
elements under the mark.

## How it works

1. **Record.** Click the toolbar button on the page you are testing and start talking.
2. **Mark.** Double-tap <kbd>Ctrl</kbd> to mark a point, or <kbd>Shift</kbd> to draw an area.
   Marks are optional.
3. **Review.** Stop, and see exactly what would be sent. Nothing leaves your device before
   you agree.
4. **Export.** Download a ZIP with a report for people and one for coding agents.

| Mark while you talk                                                                                              | Decide what is sent                                                                                    | Get findings with evidence                                                                                |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| ![A red rectangle around a cut-off pay button while the recording dock is visible](docs/assets/store/1-mark.png) | ![Review of the data that would be sent to OpenRouter, before consent](docs/assets/store/4-review.png) | ![A finding with the tester's quote, a summary and the marked screenshot](docs/assets/store/3-report.png) |

## What you get

| File                   | For                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `report.html`          | People: an overview, then each finding with quote, marked screenshot and details on demand |
| `report.md`            | Coding agents: one self-contained block per finding with URL, DOM elements and image paths |
| `findings.json`        | Scripts: the same content as structured data                                               |
| Recording and raw data | Checking a finding: video, transcript, events and original screenshots                     |

Any agent that reads Markdown can use it. Unpack the ZIP into your project and ask:

> Read `report.md`, look at the referenced images, and investigate each finding before you
> change code.

[Browse a sample report](https://annotation-cast.mulkatz.dev/sample/report.html) or read the
[export format](docs/user-guide.md#processing-recovery-and-zip-format).

## Install

Annotation Cast is not in the Chrome Web Store yet, so you build it from source. You need
**Node.js 22.12+**, **Chrome or Chromium 120+**, and your own
[OpenRouter](https://openrouter.ai) API key.

```sh
git clone https://github.com/mulkatz/annotation-cast.git
cd annotation-cast
npm ci
npm run build
```

1. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and
   select the `dist` folder.
2. Pin Annotation Cast, open the web app you want to test, and click the toolbar button.
3. Choose **Set up connection**, save your OpenRouter key, and select **Verify connection**.
   This sends small sample requests, which may cost a little.
4. Select **Back to your app**, then **Start recording**.

You pay OpenRouter directly. Our own test sessions of under a minute cost about 1 to 4 US
cents, including the connection check. Longer sessions cost more.

The [user guide](docs/user-guide.md) covers permissions, recovery and every option.

## Privacy and permissions

- **Local first.** Recordings stay in the extension's storage on your device until you start
  an analysis. There is no account, no server of ours, and no analytics.
- **Explicit transfer.** Analysis sends audio, selected images and text context directly to
  OpenRouter and the model providers it routes to, with your key.
- **Not anonymized.** Known secret formats are removed from text. **Audio, images and video
  are not checked or anonymized**, so record pages without private data.
- **Your key** stays in extension storage. It is never shown to the tested page or exported.

| Permission                                        | Why it is needed                                                                                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab`, `scripting`                          | Show the controls on the tab you choose and record marks there                                                                                           |
| `tabCapture`, `offscreen`                         | Record that tab's video and your microphone                                                                                                              |
| `storage`, `unlimitedStorage`                     | Keep settings and recordings on your device                                                                                                              |
| `https://openrouter.ai/*`                         | Send the requests you start; it is the only server involved                                                                                              |
| `debugger`                                        | Include console messages and network metadata, only in recordings where you turn it on. Chrome cannot grant it later, so it is requested at installation |
| Access to further sites (optional, one at a time) | Keep marks working after the tab moves to another origin                                                                                                 |

Details: [privacy policy](https://annotation-cast.mulkatz.dev/privacy) ·
[security policy](SECURITY.md) · [permission reasons with code references](docs/chrome-web-store.md#permission-justifications)

## Status and limits

This is an early preview, version 0.1.0. It works end to end, but expect rough edges.

- AI findings are **unreviewed**. Check them against their sources.
- One tab per session, up to 30 minutes, without tab audio.
- OpenRouter is the only provider.
- No results editor, no issue tracker sync, and no export without a completed analysis.
- After a browser crash, recovery is best effort.

What has been tested, and what has not, is written down in the
[validation log](docs/validation-log.md). Changes are listed in the [changelog](CHANGELOG.md).

## Development

```sh
npm run verify   # format, lint, types, tests, build, secret scan
```

Tests never call a paid provider unless you opt in explicitly. Start with
[contributing](CONTRIBUTING.md) and the [architecture overview](docs/architecture.md); all
other documents are listed in [docs](docs/README.md).

[`testbed/`](testbed/README.md) is a synthetic shop with eight seeded bugs and an answer key.
Record it, let an agent score the export, and let another agent fix the shop from the report;
`npm run testbed:check` counts the fixed bugs in a real browser.

Questions, bugs and ideas are welcome in
[issues](https://github.com/mulkatz/annotation-cast/issues). Please report security problems
[privately](SECURITY.md).

## License

[MIT](LICENSE). The bundled Space Grotesk font is licensed under the
[SIL Open Font License 1.1](public/fonts/space-grotesk-OFL.txt).
