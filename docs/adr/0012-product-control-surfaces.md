# 0012 — Separate quick controls, session preparation, and workspace

Status: Accepted · Date: 2026-11-10

The primary session-preparation surface is superseded by
[ADR 0013](0013-floating-session-controls.md). Other lifecycle and security decisions remain.

The toolbar popup decision is superseded by
[ADR 0014](0014-isolated-floating-session-controller.md): the toolbar action opens or
restores the floating session panel, and the unused popup was removed in commit
`24f9e28` (2026-12-22).

## Context

ADR 0002 placed setup, recording, analysis, and results in one extension page.
Opening a new tab for every toolbar interaction interrupts the tested workflow.
A browser action popup is disposable: clicking elsewhere destroys its document.
Provider checks, microphone preflight, analysis, and export currently use document
resources and cannot safely be relocated wholesale into a disposable popup.

## Decision

Supersede only ADR 0002's single-surface UI decision. Provide a lightweight trusted
extension toolbar popup for target/status and quick actions. Use a compact,
persistent extension window for recording preparation. Separate recording,
sessions/results, and general settings in the full workspace. Keep capture in the
existing offscreen document, independent of all control surfaces.

Keep credentials in trusted extension contexts. Do not inject a key form into host
pages or broaden content-script control authority. Unsupported pages must not reuse
a stale target. Paid analysis and ZIP export remain workspace operations and must
not run in the ephemeral toolbar popup.

Use the existing TypeScript stack and shared visual tokens; avoid a framework
migration. Prepare a separate static landing build for Cloudflare Workers assets,
following the established product subdomain convention. No publication is implied.

## Alternatives

- A complete in-page panel needs secure isolation, navigation recovery, and careful
  evidence occlusion handling; retain it as an exploration rather than ship it unproven.
- Reusing the full app inside the toolbar popup risks interrupted preflight and jobs.
- Moving all processing to a durable coordinator is desirable follow-up work but
  requires explicit concurrency, cancellation, progress, and restart semantics.

## Consequences

Routine toolbar interactions no longer require a new tab. Preparation uses a
separate compact window, not an embedded page popover. Analysis/export still require
the workspace to remain open; checkpoint recovery is not uninterrupted execution.
The two visual exploration directions remain reviewable before final brand selection.
