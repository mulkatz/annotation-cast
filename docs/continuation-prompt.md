# Annotation Cast continuation prompt

Updated November 12, 2026. Continue in the existing `annotation-cast-product-redesign`
worktree on `feat/product-redesign`. Inspect status/history first; preserve unrelated
changes. Do not reset or recreate the redesign branch.

Implementation checkpoint: `68edccd` (`feat: add isolated floating session controls`).
Validation/pilot documentation checkpoint: `80091bf`. The remote is `origin`; the
handoff push targets `origin/feat/product-redesign`, not `main`. Check the actual
local/remote state rather than assuming these checkpoints are still HEAD. The owner
authorized committing and pushing this handoff; no merge, release, deployment,
DNS change, paid call, or tester outreach was authorized.

## Accepted direction and implemented state

The owner chose **B with A's visual restraint**. The production preview now follows:

**Extension action → floating session panel → recording dock → transfer review.**

The dedicated extension-origin iframe provides target, objective, progressive context
and capture options. It has pointer/keyboard movement, Hide, toolbar reopening, and
New session. A remains unchanged in `prototypes/session-ux/index.html`; C/D are
historical comparisons. Do not restart the interaction-model selection.

Background-owned commands bind the panel to its mount, tab, frame and document.
Local microphone/storage readiness and capture use the offscreen document. Provider
verification, credentials, permission recovery, analysis and export remain in trusted
extension UI. Stop opens the exact saved session's review; it never starts transfer.
Analysis/export still require their workspace to remain open.

Same-origin navigation remounts controls. Origin/access loss retains capture and
exposes recovery; unsupported pages use a trusted fallback without selecting another
tab. A host can obscure/remove its container, so toolbar recovery remains necessary.
Visible controls appear in captured media. Hide clears subsequent frames, not earlier
recorded overlays. No cropping/masking or invisible-overlay guarantee was added.

## Read for the next task

Read `AGENTS.md`, `CONCEPT.md`, ADRs 0013/0014, `docs/product/design.md`,
`docs/ui-quality.md`, and `docs/testing.md`. Read other accepted ADRs only where the
next changed behavior requires them. Preserve the `CLAUDE.md` symlink.

The implementation lives in `src/session.ts`, `src/session-host.ts`,
`src/core/session-controls.ts`, `src/capture/local-preflight.ts`, and the existing
background/content/offscreen/workspace files. Provider adapters, export format, and
recorder timing were retained. No additional runtime dependency was introduced.

## Verification and review evidence

See `docs/testing.md` for the executed checks and limitations. The integrated gate
has 204 tests in 19 suites. The UI suite includes 22 accessibility states; the new
`test:floating` exercises actual tab capture and nine iframe accessibility states
with synthetic microphone input and blocked providers. These counts describe this
revision, not guarantees for future changes.

Separate planning and implementation agents were followed by independent Elephant
and fresh-context Goldfish reviews. Initial reviews remained independent; material
findings were fixed and independently rechecked. Workspace Start now binds the
floating Stop, pending setup retains reachable Cancel, and footer contrast is fixed.
No human usability study was performed.

Use native windows (`viewport: null`) for actual-tab control tests. The tested
Chromium build combined Playwright device-metrics emulation and tab capture into a
mismatched iframe viewport with failed pointer hit-testing. Native windows and real
200% zoom passed independent pointer/keyboard probes. Minimum native width was
500 px; zoom provided a 250 px CSS viewport. Raw CDP screenshots avoid a separate
zoomed screenshot clipping artifact. Do not silently substitute simulated media or
forced clicks for a failed real-tab check. Root cause across Chromium versions is
not established.

## Next product validation

The implementation/review stage is complete; continue with validation and concrete
observations, not a fresh redesign or speculative feature expansion:

1. Inspect the worktree, branch and recent commits, then read the sources above.
   Treat previous test results as recorded evidence, not newly executed checks.
2. The local walkthrough launcher is prepared: build the extension, then run
   `npm run walkthrough` and follow [the local guide](product/local-walkthrough.md).
   It opens the actual extension with a synthetic target, blocked providers, a fake
   microphone, and a native browser window; its temporary sessions are deleted on
   exit. Help the owner exercise setup, Start, movement/Hide, navigation, Stop and
   review. Ad hoc technical probes passed; owner/human validation remains pending.
   Do not trigger a paid connection verification without explicit authorization.
3. Use the pilot tasks below when consenting participants are available. Without
   participants, keep human validation pending and prepare the walkthrough/materials;
   do not represent another agent review as a maker study.
4. Turn observed problems into bounded fixes with the documented agent workflow.
   Preserve the accepted direction and security/lifecycle boundaries. Update the
   landing page and demo after observations establish the final flow and polish.

Neutral tasks are prepared in `docs/product/maker-pilot.md`. Observe consenting
makers starting a session, moving/hiding controls, navigating, stopping, and explaining
the transfer decision. Record assistance, wrong turns and mistaken beliefs. Do not
invent participant results or contact anyone automatically. Use actual observations
for final polish, then align landing/demo assets with implemented behavior.

Human/assistive-technology validation, hardware microphone prompts, and broader
browser/platform behavior remain separate. Paid/live provider checks require explicit
opt-in; this revision made none. The existing 30-minute soak need not repeat unless
capture timing, storage/export format, or recorder lifetime changes warrant it.

Keep repository content English and conversation German. Use separate planning,
implementation and independent reviews for substantive work. Keep scratch artifacts
in ignored `.local/`, inspect staged changes, scan secrets, and use atomic lowercase
English semantic commits. Do not push, publish, deploy, change DNS, spend money or
contact prospective testers without authorization.
