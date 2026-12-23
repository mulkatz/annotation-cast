# 0013 — Use floating session controls as the next product direction

Status: Accepted; implemented preview · Date: 2026-11-12

## Context

The owner compared the standalone interaction models and accepted B, a floating
on-page tool, with the visual restraint of A, the toolbar popover. A native popup
closes when focus returns to the target page. Configuration and page interaction
need to remain close without reserving sidebar width or opening a separate window.
The lab is synthetic and does not establish extension feasibility or human usability.

## Decision

Supersede ADR 0012's compact-window choice for primary session preparation as the
target direction. Open a compact floating panel from the extension action, show
target/objective and optional context, collapse to a small dock during capture,
and reopen review after Stop. Keep controls movable and keyboard accessible.
Retain A as a prototype reference, not a second full production workflow.

Keep provider credentials and infrequent global settings in trusted extension UI.
Do not expose privileged operations or credentials to the host page. Preserve
explicit transfer consent, selected-tab safety, and offscreen capture ownership.
Analysis and export remain workspace-owned until a separately documented, tested
lifecycle change makes another owner safe. Showing review does not start analysis.

Implement one real vertical slice after refining B. Verify navigation/remounts,
permissions, focus, Stop, host-style isolation, and evidence obstruction. Provide
an explicit recovery/fallback where on-page controls cannot operate; never silently
reuse a stale target. Choose bounded technical details after inspecting existing code.

## Alternatives

- A alone: compact and familiar, but dismissed whenever the user returns to the page.
- C: persistent sidebar, but reduces target width and can change the reviewed layout.
- D/current compact window: preserves browser ownership but requires window switching.

## Consequences

The preview implements this direction using the isolated controller and durable
readiness boundary in [ADR 0014](0014-isolated-floating-session-controller.md).
Analysis/export still require the workspace; visible controls remain in captured
media. See the [validation log](../validation-log.md) for actual verification and its limits. Observe consenting
makers before final visual polish and landing/demo alignment. No publication is
authorized. The standalone A comparison remains unchanged.
