# Annotation Cast continuation prompt

Updated November 27, 2026. Start a fresh session in the
`annotation-cast-product-redesign` worktree on `feat/product-redesign`. Inspect Git
status and history first; preserve unrelated changes. Do not reset or recreate the
branch. Conversation with the owner is German; repository content is English.

## Authoritative state

- `feat/product-redesign` is the single production line. It contains the floating
  session panel, recording dock, transfer review flow, and (merged from `main` in
  `acc8af2`) the local recording review. `main` still points to `8104b62` and is
  updated only after owner acceptance. Nothing on either branch is pushed.
- `annotation-cast-design-lab` is the accepted visual reference, not an implementation
  destination. Accepted previews: `cutline-guide-final-08` (setup),
  `cutline-dock-compact-11` (dock), `cutline-review-chapters-13` (13A transfer review),
  `cutline-recording-review-23` (recording review). Run its `npm run dev` on port 4317
  only after checking the port is free.
- Never run Codex and Claude in the same worktree at the same time.

## Current task: adopt the accepted Cutline design in production

The owner asked (November 27) to apply the accepted lab designs to the implemented
product, working autonomously with separate planning, implementation and review
agents. Priorities: clean, maintainable code and fully working behaviour; faithful
look and structure; pixel-perfect parity is not required; no large UI or concept
changes. Owner decisions are recorded in ADR 0016 (consent checkbox, Session note in
Session context, red marker overlay unchanged).

Completed and committed after independent review and full checks:

1. `d6e0852` shared foundation `public/cutline.css`, ADR 0016.
2. `7ba31ea` floating setup panel (setup 08) and recording dock/details (dock 11),
   including the layout-only `fit` session command.

Remaining slices:

4. Transfer review 13A in the Sessions view: chapter view model and DOM builder
   (`src/review/transfer-view.ts`), decision rail, explicit consent checkbox gating
   Start analysis (reset on session/key change, overview change and analysis start;
   never persisted), CONCEPT.md and user guide, tests that start analysis tick the
   checkbox, vitest for the view model, browser assertion for the gate.
   An interrupted, unverified partial attempt (fails typecheck and lint) is saved on
   branch `wip/cutline-transfer-review`. Review it critically; keep only what is
   sound, or discard it and restart the slice on `feat/product-redesign`.
5. Workspace shell, Record and Settings views, popup: shared styles only; remove
   remaining old focus, `kbd` and `.sr-only` rules from `app.css`.
6. Host-page capture notice in `src/content.ts` (token values, system font; marker
   rectangle stays red), then the full gate and independent UI reviews.

The detailed plan, measured lab values, file mapping and carry-forward review items
are in `.local/plan/plan.md` (ignored scratch; recreate from the lab if missing).

## Verification gate

`npm run build && npm run build:landing`, `npm run verify`, `npm run test:ui`,
`npm run test:floating`, `npm run test:review` (also `REVIEW_LONG=1`),
`npm run test:media`, `npm run test:selection`, `npm run test:markers`,
`BROWSER_CAPTURE=1 BROWSER_RECORD_SECONDS=65 BROWSER_EXPORT=1 npm run test:browser`,
`LIFECYCLE_CRASH=1 npm run test:lifecycle`. `test:ui` needs `build:landing` after
`build`.

## After the slices

Owner acceptance walkthrough on a build from this worktree. The unpacked extension
ID depends on the folder path, so existing local sessions are only visible when the
build is loaded from the same folder as before (ask before overwriting another
worktree's `dist`). Open owner choices afterwards: fast-forward `main`, and any push.
No push, publication, release, spending or external contact is authorized.
