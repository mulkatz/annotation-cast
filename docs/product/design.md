# Product interaction and visual direction

## Observed starting point

The original toolbar opened a new tab for every interaction. Setup, session notes,
recording, processing, and history shared a single screen. Frequent and infrequent
choices competed for attention. Analysis and export were document-owned tasks,
so copying that interface into a dismissible popup would interrupt work.

## Implemented exploration

The toolbar now presents status and a next action over the target page. A compact
persistent window handles session preparation, while Record, Sessions, and Settings
separate the workspace by task. Optional context is collapsed. General setup remains
trusted extension UI, never a host-page form. The toolbar can stop an active capture.

This is a browser-owned popup plus a separate compact window, not an in-page panel.
The selected next direction is the floating panel described below; it is not yet
implemented or validated in the extension. Production work needs origin-change
remounts, focus restoration, credential isolation, and evidence-occlusion tests.
Analysis/export remain document-owned with a closure warning; recording remains
offscreen. See ADR 0012 for the precise lifecycle boundary.

## Visual exploration

Open `landing/design.html` to compare quiet precision with expressive maker styling.
The implemented default combines warm paper, near-black type, coral emphasis, and
restrained olive supporting surfaces. Marketing uses larger editorial typography;
working controls retain familiar form semantics and restrained motion. Use local
system fonts and CSS/SVG illustration, with no tracking or third-party embeds.
The direction is provisional until the owner reviews the concrete alternatives.

## Next validation

Observe first-run and returning makers with their consent. Measure ability to
identify the next action, complete setup, capture the correct page, inspect transfer
contents, and hand off a report. Compare the compact window with an in-page prototype
before claiming the popover question is resolved. No user study has been completed.

## Session interaction lab

Open [the standalone prototype](../../prototypes/session-ux/index.html) to compare
four placements against the same synthetic target app: toolbar popover, floating
page panel, browser side panel, and a compact companion window. This lab is separate
from the production extension and the marketing build. No microphone, capture,
provider, or browser-extension APIs are invoked.

The comparison concerns interaction costs, not just styling: dismissal and recovery,
page obstruction, viewport changes, and window focus. Keep provider configuration
and other infrequent preferences separate from target, objective, and per-session
capture options. All variants must expose stop and the explicit transfer decision.

Use the first-run and returning-user scenarios to examine the selected direction.
Test what happens when attention returns to the target, controls close, and the page
navigates. Record specific friction. The floating panel and side panel were the
candidates explored in the second round. Real permission prompts, secure isolation,
and browser lifetimes still need extension-level feasibility testing.

### Second round: floating tool versus persistent workspace

The lab now focuses on B and C, with A and D retained as reference models. B explores
quick preparation followed by a small recording dock. C explores a persistent rail
with Session, Context, and Review sections. The same synthetic task and capabilities
remain available in both. General provider settings stay separate from session
options, and recording controls must remain reachable across every presentation.

Use [the reviewed design guidance](design-skill-review.md) for visual consistency
and complete interaction states. It is a selective reference, not an installed
plugin or a replacement for the product specification.

### Selected direction: B with A's compact presentation

On November 12, 2026, the owner selected B as the working direction: a small floating
session panel over the target page, collapsing to a recording dock, then reopening
for review after Stop. Keep A as a comparison reference. C and D remain historical
alternatives; do not build parallel production configuration flows.

Start with target, objective, optional context, and one clear primary action.
Reveal advanced options progressively. Keep the panel movable and unobtrusive;
global provider and credential settings stay in trusted extension UI. Preserve
the explicit transfer decision and existing analysis/export lifecycle guarantees.

Next refine B, implement one real end-to-end slice, and verify navigation recovery,
control reachability, and evidence obstruction. Then observe consenting makers
before finalizing visual polish and aligning the landing page with the real flow.
This is an accepted product direction, not proof of feasibility or human usability.
See [ADR 0013](../adr/0013-floating-session-controls.md) and the
[continuation prompt](../continuation-prompt.md).
