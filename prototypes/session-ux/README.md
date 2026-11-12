# Session UX interaction lab

Open `index.html` directly in a browser. No server, dependencies, extension installation, credentials, or network access are needed. This prototype is isolated from the production extension and landing-page builds.

Compare four placements for session configuration: a toolbar popover, a floating on-page panel, a browser side panel, and a separate companion window. The browser and operating-system boundaries are illustrations; this is not a browser API feasibility test.

## Try the same task in each model

1. Choose **Returning maker**, edit the objective and optional session notes.
2. Interact with the synthetic checkout. Hide and reopen controls; navigate the target page.
3. Prepare the session and start the recording simulation. Hide the controls, wait, reopen, and stop.
4. Read the transfer review, explicitly start demo analysis, then inspect the synthetic handoff.
5. Toggle the narrow viewport. Compare obstruction with layout changes.
6. Try **First run** and connect the demo provider in the clearly labeled browser-owned settings dialog. No key is requested.
7. Select **Microphone denied** or **Expired provider check**, prepare a session, then choose **Ready** and retry.
8. Shortlist directions and record the reason. Compare models without assuming a winner.

Each model keeps its own in-memory draft and progress. Changing the scenario resets all four to the same fixture. Shortlist choices and notes are saved in localStorage when available; no session content is persisted. Reset clears both the demo and saved preferences. File-URL localStorage support varies between browsers; the page remains usable without it.

The floating panel supports pointer dragging and a keyboard-accessible **Move panel** button. Escape hides controls; browser settings use a native modal dialog. Small screens scroll only the explicitly labeled desktop canvas and comparison table. Reduced-motion preferences disable transitions.

All capture, time, connection checks, provider requests, findings, and handoffs are simulations. The real product's permissions, popup disposal, navigation reattachment, side-panel support, window focus, storage ownership, security boundaries, and activation requirements still require separate implementation and browser verification. The expandable lab notes discuss these constraints outside the product flow.

## Browser references

- [Chrome popup behavior](https://developer.chrome.com/docs/extensions/develop/ui/add-popup): native popups close when focus moves outside them.
- [Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel): an extension-owned browser surface alongside the page.

These references inform the model distinctions. This lab uses ordinary HTML and does not implement either API.

## B/C refinement

The lab now opens on B. B is a 320px contextual tool: it automatically collapses into a recording dock when capture starts. The dock also remains reachable before capture and after stopping when controls are hidden. Pointer placement survives rerenders and collapse; Move panel offers three keyboard-accessible positions.

C is a 370px persistent workspace with Session, Context, and Review sections. Context holds optional notes and diagnostics. Review unlocks after stopping; timer and Stop remain visible during capture in any section. Selected sections and drafts remain independent per model. Both use the same simulated readiness delays, transfer disclosure, findings, provider-settings dialog, and recovery cases. A and D remain references.

Readiness uses the outcome selected when the check starts. Editing the lab selector during the delay does not change that pending result. Context is locked during checks and after capture begins. Reset cancels pending simulation callbacks.
