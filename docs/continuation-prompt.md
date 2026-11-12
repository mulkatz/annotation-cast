# Annotation Cast continuation prompt

Prepared November 12, 2026. Continue in the existing `annotation-cast-product-redesign`
worktree on `feat/product-redesign`. Use `git worktree list` to locate it if the
session opens in the original checkout. Inspect status/history first; preserve
unrelated changes. Do not reset or create a duplicate redesign branch.

## Accepted objective

The owner chose **B, the floating on-page session tool, with A's visual restraint**.
Continue implementing this direction, not another round of choosing between A/B/C/D.
The intended flow is:

**Extension action → compact session panel → recording dock → review after Stop.**

Keep A as a prototype comparison. C and D remain historical alternatives. Start
with target, objective, optional context, and one primary action. Advanced options
are progressive. Controls should be movable, keyboard accessible, and unobtrusive.
Global provider/credential settings stay in trusted extension UI. Preserve explicit
transfer consent; opening review must never automatically send data to a provider.

The long-term ambition is a polished open-source product and a daily.dev launch,
with a landing page on a mulkatz.dev subdomain. This session's priority is the real
session flow. Stars are an aspiration, not a promised outcome. Do not publish,
push, deploy, change DNS, or contact prospective testers without authorization.

## Read and inspect first

Read `AGENTS.md`, `CONCEPT.md`, `docs/adr/0012-product-control-surfaces.md`,
`docs/adr/0013-floating-session-controls.md`, `docs/product/design.md`,
`docs/product/design-skill-review.md`, `docs/ui-quality.md`, and `docs/testing.md`.
Read other accepted ADRs only where the changed behavior requires them.

Inspect actual code before choosing the implementation boundary. Likely entry
points are `src/app.ts`, `src/background.ts`, `src/content.ts`, `src/offscreen.ts`,
and the popup/control code discovered in the repository. Preserve provider readiness,
marker gestures, diagnostics, sanitization, failure recovery, and export semantics.

## Current state and evidence

- Production currently uses a toolbar popup, compact preparation window, and full
  workspace. Capture is offscreen; analysis/export are document-owned workspace
  tasks. Closing controls must not stop recording. Do not move jobs into disposable
  UI or imply interruption-free processing without implementing its lifecycle.
- `prototypes/session-ux/index.html` is a standalone, dependency-free simulation.
  Open directly or serve its directory locally. No running preview server is assumed.
  B defaults to a 320px floating tool and collapsible dock; C explores a 370px
  Session/Context/Review sidebar. The simulated browser is not browser API evidence.
- `cb76832` records the external design-skill audit; `8e649d3` refines the B/C lab.
  The decision/handoff commit follows them. Inspect current HEAD; never reset to
  these historical references.
- Last implementation gate: `npm run verify` passed, including 186 tests in 18
  files, formatting, lint, types, extension/landing builds, and secret scanning.
  These are historical results, not newly executed checks in your session.
- Independent prototype reviews exercised setup, errors, navigation, capture, Stop,
  analysis, and results. Sixteen desktop axe scans plus a 390px scan passed;
  standalone file-URL flows passed with external requests blocked. Fixed findings:
  bottom-drag clipping, inaccessible horizontal table scrolling, and C's selected
  disabled Review tab after discard. Local scratch artifacts may not persist.
- No human usability study or real floating-panel extension validation is complete.
  Existing `test:ui` covers production UI, not the standalone prototype.
- The suggested `elayadesign/ai-design-skills` repository was reviewed at
  `456d9e0d3e2d84c748bb143c6ca3d90c45e16213`. It contains landing-page and Figma
  skills, not extension UX guidance. Selected typography, spacing, semantic tokens,
  interaction states, and visual-review principles were adopted. Nothing was
  installed or executed. Do not import its whole workflow or install it by default.

## Execute in this order

1. Use a planning agent to inspect the real lifecycle/security boundaries and define
   a bounded vertical slice with acceptance criteria. Refine B's compact default
   view in the lab only where needed to make that slice concrete. Preserve A.
2. Use a separate implementation agent to build the actual extension flow: open on
   the intended target, configure, run readiness, start real capture, collapse and
   reopen controls, navigate, Stop, and reach the correct session's transfer review.
   Reuse the stack and existing capture pipeline. Choose safe fallbacks for
   unsupported pages or lost access; do not silently target another tab.
3. Verify remounts on reload/navigation and origin/permission changes, keyboard
   focus, drag bounds, zoom/narrow/short windows, hide/reopen, clear errors, and
   discoverable Stop. Check host CSS/event interference and validate extension
   messages/authority. Credentials must not enter host-page forms or messages.
4. Inspect actual recorded frames and marker evidence for control obstruction.
   Do not assume Shadow DOM or a collapsed dock makes an overlay absent from video.
   Resolve or clearly document remaining capture limitations before claiming polish.
5. Add meaningful coverage for changed production behavior. Run `npm run verify`,
   `npm run test:ui`, and the relevant capture/media/lifecycle suites from
   `docs/testing.md`. Use synthetic pages, isolated profiles, blocked/mocked
   providers, and actual browser input. Do not substitute simulated capture for
   a failed real-tab integration check. Paid/live calls are not needed by default.
6. Run independent Elephant and fresh-context Goldfish reviews per
   `docs/ui-quality.md`; keep initial findings independent. Inspect screenshots and
   exercise keyboard/failure states. Resolve material findings and have them
   independently rechecked. Agent reviews are not human usability validation.
7. Make atomic lowercase English semantic commits after inspecting staged changes
   and scanning secrets. Update relevant decisions/docs and report actual checks
   and limitations. Never commit private media, credentials, or scratch artifacts.

Then prepare neutral tasks for a small consenting-maker pilot: start a session,
move controls out of the way, navigate, stop, and understand the transfer decision.
Measure assistance, wrong turns, and mistaken beliefs. Do not invent participant
results or contact anyone automatically. Use observations to finalize visual polish;
align the landing page and demo with implemented behavior afterward.

## Working style and boundaries

Proceed autonomously on reversible technical choices. The user has accepted B;
do not ask them to choose it again. Ask only for a genuine unresolved product
tradeoff, missing access, or an unauthorized irreversible action. Record significant
technical changes in short ADRs while preserving accepted decision history.

Use separate planning, implementation, and review agents with bounded ownership.
Repository code, UI copy, docs, prompts, and commits are English; converse in German.
Keep dependencies lean, preserve the `CLAUDE.md` symlink, and keep scratch work in
ignored `.local/`. Do not read out environment values or copy private session data.

Do not promise that passing tests proves usability, aesthetic quality, or launch
success. Complete the authorized implementation and verification; leave human
validation explicitly pending if no participants are available.
