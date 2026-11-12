# Annotation Cast continuation prompt

Updated November 12, 2026. Continue in the existing `annotation-cast-product-redesign`
worktree on `feat/product-redesign`. Inspect status/history first; preserve unrelated
changes. Do not reset or recreate the redesign branch.

Implementation checkpoint: `68edccd` (`feat: add isolated floating session controls`).
Local walkthrough checkpoint: `640248b` (`test: add local floating-session walkthrough`).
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

## Next active task: prompt and output quality exploration

The owner will try the UI later and explicitly chose to finish the BYOK product
before adding managed AI infrastructure. Continue autonomously with prompt/output
quality exploration; do not wait for the owner walkthrough or restart UI redesign.
Hosted credits, subscriptions, accounts, billing, and server infrastructure are
deferred. Keep the existing MIT license; no license change was requested.

The provider-free evaluation foundation is now implemented. Read
[the evaluation guide](quality-evaluation.md), `AGENTS.md`, `CONCEPT.md`, ADRs 0003,
0006 and 0009, and the fresh evidence in `docs/testing.md` before extending it.
Production prompts, provider adapters, schema and export format remain unchanged.

- `tests/fixtures/quality/corpus.ts` contains 13 annotated synthetic cases with
  independent expected counts/references and claim limits. Preferences and explicit
  change requests are exploratory cases, not a new accepted finding taxonomy.
- `npm run test:quality` exercises predetermined replies through the real adapter,
  source/context boundaries, provenance and export integrity. `npm run eval:quality`
  also generates ignored `.local/quality-evaluation/` comparisons. Both are
  provider-free and load no credentials. They are not measured model interpretation.
- Four concrete comparisons preserve identical findings in the production illustrated
  report and a test-only compact coding-agent handoff. Inspect root `comparison.md`
  and each case's report, handoff and source files. The compact format links some
  context instead of including it inline; shorter output is not a quality result.
- Six neutral synthetic screen states replace the initial answer-cued placeholder.
  `npm run fixtures:quality` regenerates them from tracked HTML/CSS in an isolated,
  offline browser. Cases map frames to specific states and timestamps; missing
  images, retracted observations and unsampled moments remain explicit.
- Complete baseline requests are captured from mocked adapter calls. Two candidate
  overlays remain unmeasured (`measuredScore: null`); neither is installed in
  production. Prepared requests differ only in system prompt, with identical
  model settings, schema, user context and image bytes. Evaluator-only annotations,
  authored replies and blank scoring material are separate from provider payloads.
- The guide supplies manual scoring criteria, hard vetoes and the fields a compact
  handoff must preserve. No real model or reader-performance result is available.
  Video remains explicitly non-playable placeholder data. ZIP checks establish
  bytes/references/CRC, not capture quality or media playability.

Replays confirm existing limitations without fixing or weakening them: whitespace
finding titles/descriptions pass the schema; paraphrased repeated findings may not
merge; a correction at 151000 ms is absent from the first batch's 150000 ms narration
window; context budgets can omit whole correction statements. References alone do
not establish semantic support. Prompt wording cannot recover omitted evidence.

Next work should use this foundation rather than add more canned responses as a
substitute for model evidence. No prompt-quality improvement or output-format
replacement is established. A measured model comparison requires explicit live-call
authorization and a bounded budget; until then, review fixtures and local artifacts
or address independently evidenced defects only. Any proposed production format or
major behavior change still needs evidence and a relevant ADR. Owner UI testing,
managed infrastructure, landing/demo alignment and publication remain deferred.
Do not run paid providers or wait for the owner walkthrough to complete local work.

## UI context and deferred owner validation

Read `AGENTS.md`, `CONCEPT.md`, ADRs 0013/0014, `docs/product/design.md`,
`docs/ui-quality.md`, and `docs/testing.md`. Read other accepted ADRs only where the
next changed behavior requires them. Preserve the `CLAUDE.md` symlink.

The implementation lives in `src/session.ts`, `src/session-host.ts`,
`src/core/session-controls.ts`, `src/capture/local-preflight.ts`, and the existing
background/content/offscreen/workspace files. Provider adapters, export format, and
recorder timing were retained. No additional runtime dependency was introduced.

## Verification and review evidence

See `docs/testing.md` for the executed checks and limitations. The earlier floating
controller revision passed 204 tests in 19 suites; the prompt/output foundation now
passes 233 tests in 20 suites. The earlier UI suite includes 22 accessibility states; its
`test:floating` exercises actual tab capture and nine iframe accessibility states
with synthetic microphone input and blocked providers. These counts describe this
floating-controller revision, not a new UI run or guarantees for future changes.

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

## Deferred product validation

The floating UI implementation/review stage is complete. Resume these steps when
the owner is available; meanwhile use the active prompt/output task above:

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
