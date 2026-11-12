# Local floating-session walkthrough

This coached owner walkthrough exercises the actual extension with a synthetic
page. It is separate from the neutral [maker pilot](maker-pilot.md); it collects
no participant results and does not establish human usability.

From the repository root, install dependencies and Playwright Chromium, then run:

```sh
npm ci
npx playwright install chromium
npm run build
npm run walkthrough
```

The launcher opens a visible Chromium window with native dimensions (`viewport:
null`), an isolated extension copy, and a local sample page. It reads no `.env` and
uses no personal profile or key. A synthetic cached provider-verification receipt
enables the returning-user flow; Start still runs the production local checks and
actual tab capture. Microphone permission is pre-granted for synthetic input, so
speaking aloud does not become recorded narration in this walkthrough.

All provider requests are blocked by browser routing and a deny proxy, including
extension-worker traffic. Analysis and paid connection verification cannot succeed;
no provider interpretation, report generation, or completed export is demonstrated.
Use only the sample pages and sample content in this temporary browser.

Before starting, open Chromium's Extensions menu and pin Annotation Cast. Its
toolbar action restores hidden controls and grants access after an origin change.
The launcher opens the first panel through the existing toolbar test helper;
subsequent interaction is yours. It does not start recording or analysis.

1. Read the selected target, enter a sample objective, and reveal optional context.
   Keep diagnostics off unless specifically investigating its permission recovery.
2. Choose Start recording and wait for the dock. Click Continue on the sample app.
   Move the controls by dragging their handle; focus the handle and use arrow keys
   to try keyboard movement. Use browser zoom and resize the native window.
3. Hide the controls, keep working on the page, and restore them with the pinned
   toolbar action. Visible controls can appear in recorded media; Hide affects
   subsequent frames and does not erase earlier overlays.
4. Follow Next page in this origin. Check that controls return. Try Different
   origin, observe access recovery, and use the toolbar action on that page.
   Original target returns to the initial origin. Capture stays on this tab.
5. After several seconds, Stop. Confirm that the workspace opens the saved
   session's transfer review without starting analysis. Inspect what is local,
   what would be sent, the media limitations, and the explicit transfer decision.
   Leave Start analysis untouched to keep the session local, or use Delete session
   to remove it. Do not expect a generated report from blocked providers.
6. Reopen the saved session and prepare another session if useful. Note confusion,
   wrong turns, unreachable controls, and mistaken assumptions separately from
   your interpretation. Keep any notes in ignored `.local/` without identifiers.

Stop and finish inspecting review before exiting. Close the entire temporary
browser or press Ctrl-C in the launch terminal. Ctrl-C attempts production Stop
before cleanup. **Exit deletes the isolated profile, all its sessions/media, and
the copied extension.** Closing Chromium during capture may prevent finalization;
this is not a persistence or crash-recovery test. Nothing is uploaded or retained
as a research result. Forced process termination may leave ignored scratch files
under `.local/walkthrough/`; remove the corresponding run directory afterward.

Hardware microphone prompts, fresh-user paid verification, human accessibility,
and other browsers/platforms remain separate validation. Keep prototype A as the
comparison reference; update landing/demo polish only after actual observations.
