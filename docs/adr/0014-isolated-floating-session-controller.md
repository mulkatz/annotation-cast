# 0014 — Isolate floating controls and keep readiness durable

Status: Accepted · Date: 2026-11-12

## Context

ADR 0013 selects an on-page session panel. Host pages are untrusted, navigation
destroys their documents, and tab capture includes visible overlays. Reusing the
full workspace in a web-accessible frame would expose unnecessary privileges and
tie readiness to a disposable document.

## Decision

Use a dedicated extension-origin session frame in a layout-neutral content-script
host. Only the dedicated control resources are web accessible; provider settings,
credentials, analysis, and export stay in the trusted top-level workspace.

The background owns target identity, bounded draft and presentation state. Bind
the narrow control protocol to the current mount, tab, frame, and document; reject
stale or unrelated senders before generic extension-page message handling. Derive
the target from that binding and bind Stop to the current session. Do not accept
privileged commands through host-page messages or return credentials to the panel.

Run local microphone signal and storage checks in the offscreen document. The
background validates provider verification, tab access, and optional diagnostics,
then consumes fresh local readiness through the existing capture pipeline. No
provider call is implicit in Start or opening review. A visible trusted setup page
handles microphone permission recovery when offscreen access is unavailable.

The toolbar opens or restores the floating controls. Same-origin navigation
remounts them; unavailable page access uses an explicit trusted fallback while
capture continues. Never silently select a different target. Stop opens the saved
session's transfer review in the workspace. Analysis/export remain document-owned.

Visible controls can appear in recorded video and evidence frames. Provide Hide,
toolbar reopening, movable controls, and clear disclosure. Do not infer exclusion
from Shadow DOM or iframe isolation, or alter evidence with speculative masking.

## Alternatives

- Host-page forms simplify rendering but expose session input to host handlers.
- Embedding the full workspace unnecessarily exposes settings and job controls.
- Moving all processing into a durable coordinator is a separate lifecycle change.
- Cropping or masking controls risks altering evidence and needs separate validation.

## Consequences

The primary ready-user flow stays over the target. Restricted pages, lost access,
and first-time permission recovery can still require trusted browser-owned UI.
Isolation limits accidental interference; a hostile page can obscure or remove
the host, so the toolbar remains the recovery route. Hidden controls cannot
obstruct subsequent frames, but earlier recorded overlays remain in local media.
Synthetic browser checks and independent reviews do not establish human usability.

## Amendment — 2026-12-22: markers while the controls have focus

Start leaves focus in the dock. While recording, the frame runs the trusted
`ModifierGesture` (ADRs 0005/0008) and sends an authenticated `marker` command;
browser shortcuts get the same bypass of the "controls focused" guard. Unlike the
page, the frame ignores taps in its own text fields: they hold typed notes, not
the tested app. A frame rectangle moves focus to the page overlay so Escape
cancels it. Entering the frame clears the page's stale pointer position (a gap,
not a wrong point); the dock shows drawing and gap hints.

## Amendment — 2026-12-23: dock placement and immediate drawing

The dock starts at the bottom center instead of the panel's top-right corner, where
it covered navigation and cart controls of the tested page. A position the user
chose is kept for panel and dock; otherwise none is stored. A drag that starts
before the rectangle overlay accepts input is taken over instead of reaching the
page, where it selected text and lost the marker. The frame shows nothing until its
first state arrives, so a reloaded dock never flashes the setup panel.

## Amendment — 2026-12-25: connection check and setup failures in the panel

A saved key can be checked from the panel through the authenticated `verify`
command. The background reads the key, runs the existing probe and returns only
state or a sanitized error, so credentials still never reach the frame. The check
starts only on that explicit button, below a notice about its cost, is limited to 25
seconds because Chrome ends a worker waiting longer for a response, and can be
canceled. Entering or changing a key stays in Settings. A page that tricks the user
into clicking the embedded frame could cause one small paid check; Start carries a
comparable risk. Setup failures appear beside the primary button and name a fix for a
blocked microphone or blocked diagnostics.

## Amendment — 2026-12-25: silence no longer blocks a start

The setup check required an audible signal before the recording began, although nobody
speaks before it visibly runs. This replaces the signal check here and in
[ADR 0010](0010-reusable-provider-verification.md): setup only confirms microphone
access. During the recording a local level monitor warns in the dock and the toolbar
badge when nothing was heard for the first ten seconds, and ends with the first voice.
A silent recording therefore can exist; it is never stopped or discarded for that.
