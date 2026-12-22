# UI and UX quality checks

A passing build establishes technical behavior, not a polished or understandable
product. Use the following layers together. Keep fixtures synthetic and raw review
artifacts in ignored `.local/`; never attach personal recordings or credentials.

## Context-separated reviews

This workflow borrows the context boundary from the
[Elephant–Goldfish Model](https://github.com/google/elephant-goldfish-model), not its
entire plugin or approval process. The original method reviews specifications;
applying the boundary to product task probes is a project-specific adaptation.

- **Elephant:** carries requirements, accepted ADRs, prior defects, and implementation
  context. Checks integration, compatibility, lifecycle, and specification drift.
- **Goldfish:** a new agent with no inherited conversation. Receives the specification,
  referenced sources, neutral tasks, synthetic environment, and reporting format.
  Checks missing assumptions and discrepancies without hearing the implementer's rationale.
- **Blind task probe:** a separate fresh reviewer initially receives the public UI and
  task goal only, without source, expected clicks, or previous findings. This is not
  the same as a source-informed Goldfish review and must not be described as one.

Keep initial reviews independent. Reconcile only after each has reported. Findings
must include severity, observed versus inferred status, reproduction, affected
source, impact, and acceptance for a fix. Distinguish defects from preferences and
unresolved product choices. An independent reviewer rechecks material fixes.
Do not claim agent task completion establishes human usability or aesthetic quality.

## Repeatable automated checks

Run `npm run verify`, install Playwright Chromium, then `npm run test:ui`.
The UI suite complements the capture/media/lifecycle suites documented in
[testing](testing.md); it does not replace them or make paid provider requests.
CI runs the UI suite after browser installation. The script owns isolated profiles
and local servers and blocks external network access.

Use accessibility scans after revealing content and changing views, plus explicit
keyboard and overflow assertions. Scanning only the first screen misses conditional
controls. [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing)
explains the role and limitations of axe checks. No rule should be disabled just to
make a failing product pass.

Opening an extension page as a normal tab tests layout and semantics, not toolbar
targeting. The toolbar action has no popup; it opens the floating session panel. The existing real-toolbar harness covers that
separate integration. Its JavaScript-triggered activation is not proof of pointer
hit-testing or keyboard reachability; add genuine input coverage before making that
claim. [Chrome extension E2E guidance](https://developer.chrome.com/docs/extensions/how-to/test/end-to-end-testing)
and [Playwright extension setup](https://playwright.dev/docs/chrome-extensions)
explain these distinctions.

Screenshots currently serve as manually inspected artifacts, **not automated visual
regression comparisons**. Add representative baselines after the visual direction is
accepted, using a fixed OS/browser/font environment and deterministic synthetic
content. Baseline changes require review. See
[Playwright visual comparisons](https://playwright.dev/docs/test-snapshots).

## Task scenarios and acceptance

| Goal                         | Evidence to collect                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| Understand the landing page  | Explain output, installation, BYOK cost, and what leaves the device without coaching     |
| Set up a first session       | Reach explicit provider verification; recover from denied permission or invalid key      |
| Record another page          | Capture the intended tab; unsupported pages cannot reuse a stale target                  |
| Keep working while recording | Hide/reopen controls; Stop remains discoverable across views and scrolling               |
| Prepare session context      | Fields clearly apply at recording start and cannot silently discard active edits         |
| Cancel pending work          | Cancel remains reachable after browser history navigation and keyboard input             |
| Recover partial analysis     | Completed checkpoints are reused and transfer copy describes remaining work              |
| Inspect previous findings    | Selected session, findings, transfer summary, and export refer to the same session       |
| Use a narrow/zoomed view     | No unintended horizontal page scrolling; controls and errors remain reachable            |
| Share a report               | ZIP references resolve, media are playable, hypotheses remain distinct from observations |

Record success/partial/failure, wrong turns, assistance, and mistaken beliefs.
Use goals rather than a prescribed click sequence; see
[NN/g task-writing guidance](https://www.nngroup.com/articles/test-tasks-quant-qualitative/).

## Human validation and remaining work

Automated accessibility scans do not establish accessibility conformance;
[W3C evaluation guidance](https://www.w3.org/WAI/test-evaluate/) requires human judgment.
Check keyboard-only operation, screen-reader announcements, focus after navigation
and errors, real browser zoom, forced colors, reduced motion, short laptop screens,
and real microphone permission prompts. Include assistive-technology users where possible.

Before broad promotion, observe five consenting makers using synthetic tasks.
The proposed four-of-five unaided first-report target is a small pilot checkpoint,
not statistical proof. Assess whether a report helps a real agent investigation.
The owner selected the floating panel direction in ADR 0013. The implementation
uses ADR 0014's isolated controller and is exercised by `test:floating`; consult
[testing](testing.md) for the executed evidence and browser-emulation boundary.
Human usability and final visual polish remain pending. Interruption-free background
analysis is not implemented. Neutral [maker pilot tasks](product/maker-pilot.md)
are prepared without participant results. Remaining polish
includes separating the next-recording status from the previously selected session
and making completed findings more prominent above transfer/history controls.

For further automation, prioritize real toolbar activation and floating-panel keyboard behavior, forced
service-worker-only termination during capture, reviewed visual baselines, and
fresh-profile installation from the release ZIP. A whole-browser crash test does
not establish worker-only restart behavior.

## Optional tools

Prefer the existing Playwright stack plus axe over another test framework.
[Playwright Test Agents](https://playwright.dev/docs/test-agents) can draft bounded
cases, but generated assertions and any healer changes need independent review.
[Vercel Web Design Guidelines](https://github.com/vercel-labs/agent-skills/blob/main/skills/web-design-guidelines/SKILL.md)
can supplement visual/code critique; record the rules' revision and distinguish
style opinions from requirements. EGM's full plugin is optional. Inspect skills,
hooks, scripts, and requested access before installation; pin reviewed versions.
No additional agent plugin is required for this workflow.
