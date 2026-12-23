# Chrome Web Store submission

[Back to Annotation Cast](../README.md) · [User guide](user-guide.md)

Everything needed to fill in the Chrome Web Store developer dashboard for the
first submission. Statements are grounded in the code paths cited below; re-check
them whenever permissions, providers, or data handling change.

## Build the upload package

```sh
npm run package
```

`npm run package` runs `npm run verify` (which builds `dist/`), then
`scripts/package-extension.mjs` zips `dist/` into
`.local/annotation-cast-<version>.zip` with `manifest.json` at the archive root and
without source maps. It fails if `dist/` is missing or its version differs from
`public/manifest.json`. Bump `version` in `public/manifest.json` (and keep `package.json` in step)
before every update upload; the store rejects a version it has already seen.

The package contains only build output (21 files): `manifest.json`; the six bundled
scripts `app.js`, `background.js`, `content.js`, `offscreen.js`, `session.js` and
`media-worker.js`; the pages `app.html`, `offscreen.html` and `session.html`; the
stylesheets `app.css`, `cutline.css`, `recording-review.css` and `session.css`;
`fonts/space-grotesk.ttf` with `fonts/space-grotesk-OFL.txt`; the toolbar icons
`icons/icon-{16,32,48,128}.png`; and `readiness.wav` (the synthetic connection-check
sample). No tests, fixtures, or source maps.

## Store listing

**Name:** Annotation Cast

**Short description** (summary, at most 132 characters). The store takes it from the `description` field in `public/manifest.json`; there is no separate dashboard field. Current value:

> Narrate a web app test, mark what is wrong, and export an evidence-linked fix list for coding agents. Uses your own OpenRouter key.

**Category:** Developer Tools

**Language:** English

**Homepage URL:** https://annotation-cast.mulkatz.dev

**Support URL:** https://github.com/mulkatz/annotation-cast/issues

**Detailed description** (plain text):

```text
Annotation Cast turns a narrated test of your web app into findings a coding agent can act on.

Record one browser tab and your microphone while you click through your app and say what is wrong. Tap Control twice to mark a point, or Shift twice to draw a rectangle (Alt+Shift+P and Alt+Shift+R also work). Each marker freezes the page elements under it: box geometry, identifying attributes, a small set of computed styles, and a full-resolution frame.

Click the toolbar button on the page you want to test: a floating session panel opens on that page. After you stop, review exactly what will be sent, confirm it, and start the analysis. Your audio is transcribed and each statement is linked to markers, frames, console errors, and failed requests. Download one ZIP:
- report.md and findings.json for coding agents such as Claude Code, Codex, or Cursor
- report.html for people
- the recording, transcript, events, and marked screenshots

Bring your own key
Annotation Cast has no account and no server of its own. Analysis runs through your personal OpenRouter API key (currently openai/whisper-large-v3 for transcription and google/gemini-3.8-flash for analysis). You pay OpenRouter directly. Our test sessions of under a minute, including the connection check, cost about 1 to 4 US cents; longer sessions cost more. Verifying the connection sends small synthetic samples and may incur a small charge.

Privacy
Recordings stay in local extension storage until you start an analysis. Then audio, selected frames, and sanitized text context go directly to OpenRouter and its routed model providers. Known secret formats in text are removed first, but audio, screenshots, and video are not anonymized: record pages without private data. No analytics, no telemetry, no ads. Your key is never exported.

Optional diagnostics
If you enable them, the optional debugger permission captures console messages and errors (level, text, stack locations) and network URL, method, status, timing, and error text. URLs may contain query parameters. No request or response bodies, cookies, or headers.

Early preview
This is an early, open-source (MIT) preview. Sessions are limited to 30 minutes and one tab; tab audio is not recorded. OpenRouter is the only provider. Findings are automatically generated and unreviewed: check their sources. There is no results editor and no issue tracker sync yet.

Source code, user guide, and architecture decisions: https://github.com/mulkatz/annotation-cast
```

## Privacy practices tab

### Single purpose

> Annotation Cast records a narrated test of one user-selected web app tab (tab
> video, microphone, markers, and page context) and turns it into an
> evidence-linked findings report that the user exports as a ZIP for coding agents.

### Permission justifications

| Permission                                 | Justification (paste into the dashboard)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Code                                                                                                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `activeTab`                                | The user selects the tab to test by clicking the toolbar button. That click grants temporary access to exactly this tab. The extension then injects its own content script and its floating session panel (an isolated extension iframe) into that tab, and later starts tab capture for it. No other tabs are accessed.                                                                                                                                                                                                                                                                                                  | `src/background.ts` (`chrome.action.onClicked`, `mountPanel`, `initialize`)                                                                                  |
| `tabCapture`                               | Records the video of the selected tab, which is the core evidence of the test session. Capture starts only after the user selects Start recording in the session panel.                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `src/background.ts` (`chrome.tabCapture.getMediaStreamId`), `src/offscreen.ts` (`chromeMediaSource: 'tab'`)                                                  |
| `offscreen`                                | A Manifest V3 service worker cannot use MediaRecorder or getUserMedia. An offscreen document (reason USER_MEDIA) records the tab stream and the microphone and keeps recording across page navigation in the tab.                                                                                                                                                                                                                                                                                                                                                                                                         | `src/background.ts` (`ensureOffscreen`), `src/offscreen.ts`                                                                                                  |
| `storage`                                  | Stores the user's settings (OpenRouter key, diagnostics preference, marker timing) and the connection-check result in local extension storage restricted to trusted extension contexts, and short-lived recording and panel state in session storage so the service worker can resume after it is suspended.                                                                                                                                                                                                                                                                                                              | `src/core/provider-readiness.ts`, `src/app.ts` (`setAccessLevel`), `src/background.ts` (`chrome.storage.session`)                                            |
| `scripting`                                | On the toolbar click, injects the extension's own bundled content script into the selected tab; it hosts the floating session panel. Page events (markers, the elements under them, explicit text selections, pointer/click/scroll/navigation) are collected only while a recording runs. During recording it also adds a transparent 1-pixel element for about 12 seconds so static pages produce a first video frame. The readiness check that runs when the user starts recording from the panel includes a read-only probe (`document.readyState`) in the selected tab. No remote code.                               | `src/background.ts` (`mountPanel`, `initialize`, `nudgeRepaint`, `startFromPanel`), `src/content.ts`, `src/core/repaint.ts`                                  |
| `unlimitedStorage`                         | Sessions of up to 30 minutes store video, audio segments, and frames locally in IndexedDB and the extension's private file system until the user deletes them. The pre-recording check requires 1.5 GB free quota, and ZIP export needs additional space roughly equal to the recording.                                                                                                                                                                                                                                                                                                                                  | `src/core/store.ts`, `src/capture/local-preflight.ts`, `src/app.ts` (`navigator.storage.estimate`), `src/core/export.ts`                                     |
| `debugger` (optional)                      | Requested at runtime only from the trusted extension workspace: in Settings (Allow diagnostics), or when a recording with diagnostics is started from the workspace. Used only for sessions where the user enables diagnostics. Attaches to the recorded tab to read console messages and errors (level, text, stack locations) and network URL, method, status, timing, and error text. Bodies are disabled (`maxPostDataSize: 0`, buffers 0); headers and cookies are not read. During the pre-recording check it also attaches briefly to confirm that diagnostics work, then detaches. Detached when recording stops. | `src/app.ts` (`chrome.permissions.request({ permissions: ['debugger'] })`), `src/background.ts` (`chrome.debugger.attach`, `Network.*`/`Runtime.*` handlers) |
| Host `https://openrouter.ai/*`             | All AI requests (transcription, analysis, and the explicit connection check) go directly from the extension to the OpenRouter API with the user's own key. The extension CSP limits `connect-src` to this host.                                                                                                                                                                                                                                                                                                                                                                                                           | `src/providers/openrouter.ts` (`BASE`, `fetch`), `public/manifest.json` (`content_security_policy`)                                                          |
| Optional hosts `http://*/*`, `https://*/*` | When the recorded tab navigates to another origin, the temporary activeTab access ends. The user can select Restore page access in the workspace to grant access for that single origin (`<origin>/*`), so markers and page context keep working. Never requested for all sites at once.                                                                                                                                                                                                                                                                                                                                  | `src/app.ts` (`chrome.permissions.request({ origins: [...] })`), `src/background.ts` (`grant-context`)                                                       |

### Web accessible resources

`session.html`, `session.js` and `session.css` are web accessible for `http://*/*` and
`https://*/*`. The content script embeds `session.html` as an iframe on the selected
page, so the floating session panel renders in an isolated extension frame that the
website cannot script or style. Side effect: a website can detect that the extension is
installed by probing these URLs. No other files are web accessible.

### Remote code

Answer: **No, I am not using remote code.**

Justification: all JavaScript is bundled at build time (`scripts/build.mjs`, esbuild)
and shipped in the package. The extension CSP is `script-src 'self'; object-src 'none'`.
HTML pages load only packaged scripts and stylesheets; the font is bundled. The
bundles contain no `eval` or `new Function` (checked with `grep` on `dist/*.js`),
zip.js runs with web workers disabled (`src/core/export.ts`), and `media-worker.js` is
a packaged file. Network responses from OpenRouter are JSON data validated with zod,
never executed.

### Data usage disclosure

Check the following data types:

| Dashboard type               | Check | Why                                                                                                                                                                                                               |
| ---------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Personally identifiable info | Yes   | Conservative: the microphone records the user's voice, and video, frames, and page context can show names or email addresses visible in the tested app. This is sent to OpenRouter when the user starts analysis. |
| Health information           | No    | Not collected as such. Only incidental if visible on a recorded page.                                                                                                                                             |
| Financial and payment info   | No    | Not collected as such. Only incidental if visible on a recorded page.                                                                                                                                             |
| Authentication information   | Yes   | The user's OpenRouter API key is stored locally and sent to OpenRouter to authenticate requests.                                                                                                                  |
| Personal communications      | No    | Not collected as such. Only incidental if visible on a recorded page.                                                                                                                                             |
| Location                     | No    | Not collected.                                                                                                                                                                                                    |
| Web history                  | Yes   | URLs and titles of pages visited in the recorded tab during a recording.                                                                                                                                          |
| User activity                | Yes   | Pointer positions, clicks, scrolling, and navigation in the recorded tab. No keystroke logging; typed text can be visible in the tab video and frames.                                                            |
| Website content              | Yes   | Tab video, frames, element text and attributes under markers, selected text, optional console messages and network request details (no bodies, headers or cookies).                                               |

Certify all three statements (all true): no sale or transfer to third parties outside
the approved use cases; no use or transfer for purposes unrelated to the single
purpose; no use or transfer to determine creditworthiness or for lending.

Microphone audio has no dedicated dashboard type; it is covered by the privacy policy
and the PII entry above.

### Privacy policy URL

https://annotation-cast.mulkatz.dev/privacy (source: `site/privacy.html`; Cloudflare
Workers static assets serve it without `.html`, and `/privacy.html` redirects there).
Open the URL after deploying the site and before submitting.

## Graphic assets

`node scripts/create-store-assets.mjs` (after `npm run build`) writes all images to
`docs/assets/store/`. It records a fictional shop through the production extension, so
the interface shown is real; the spoken statements and AI answers are mocked, and all
other network access is blocked. Rerun it after visible interface changes.
`node scripts/create-icons.mjs` draws the icon in every shipped size. Image rules
checked December 23, 2026: [supplying images](https://developer.chrome.com/docs/webstore/images).

| Asset              | Size        | File                                                                                                |
| ------------------ | ----------- | --------------------------------------------------------------------------------------------------- |
| Store icon         | 128x128 PNG | `public/icons/icon-128.png`: 96x96 artwork with 16 px transparent padding                           |
| Screenshots        | 1280x800    | `1-mark.png`, `2-findings.png`, `3-report.png`, `4-review.png`, `5-start.png`; upload in this order |
| Small promo tile   | 440x280     | `promo-small-440x280.png`                                                                           |
| Marquee promo tile | 1400x560    | `promo-marquee-1400x560.png` (optional)                                                             |

Screenshots must not show real accounts, keys, or private data (see `CLAUDE.md`).

## Submission checklist (owner only)

1. Register a Chrome Web Store developer account and pay the one-time US$5 fee.
2. Complete identity/contact verification and the trader or non-trader declaration
   the dashboard asks for.
3. Publish the site (see [releasing](releasing.md)) so the privacy policy URL is live. Set its
   effective date to the deployment day first.
4. Run `npm run package`, then upload
   `.local/annotation-cast-<version>.zip` as a new item.
5. Fill in the store listing, privacy practices, and assets from this document.
6. If the dashboard asks for test instructions: reviewers need an OpenRouter key to
   run analysis; decide whether to provide a limited-credit key there (never in the
   repository).
7. Choose visibility (public or unlisted) and submit for review. The optional
   `debugger` and broad optional host permissions may lead to a longer review.
8. After approval, update the website and README, which still say the extension
   is installed unpacked.
