# Annotation Cast continuation prompt

Updated December 21, 2026. Start a fresh session in `~/Workspace/annotation-cast` on
`feat/product-redesign`. Inspect Git status and history first; preserve unrelated
changes. Do not reset or recreate the branch. Conversation with the owner is German;
repository content is English.

## Authoritative state

- `feat/product-redesign` is the single production line. It contains the floating
  session panel, recording dock, transfer review flow and the local recording review.
  On December 21 `main` (marker frames, HTML/agent reports, repaint fix, Gemini 3.8
  Flash, website in `site/`, store texts, privacy policy) was merged into it. The
  landing-style restyle of the old central page (`9106079`) was dropped in favour of
  Cutline. `main`'s ADRs were renumbered to 0017–0019. `main` is fast-forwarded only
  after owner acceptance. Backup tags: `backup/2026-12-21/*`.
- Do not start work on `main` while this branch is open: between December 14 and 15
  sessions continued on an old `main` after the redesign worktree was archived.
- The testbed (seeded-bug shop with answer key) is on `feat/testbed`, based on old
  `main`; merge it after this branch is accepted.
- The website is `site/` (live, deployed by `wrangler.json`, holds the reviewed
  privacy policy; `test:ui` checks it). The older `landing/` and `build:landing`
  were removed. `npm run package` is the single packaging command.
- `annotation-cast-labs` (formerly `annotation-cast-design-lab`) is the accepted visual reference, not an implementation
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

3. `f52a01d`, `84383f8` transfer review 13A in the Sessions view (slice 4):
   chapter view model and DOM builder (`src/review/transfer-view.ts`), decision
   rail, explicit consent checkbox gating Start analysis (in memory only; clears
   on session, key or overview change and on each start), truthful diagnostics,
   frame budget and payload wording, and a stated reason when analysis is
   blocked. The `wip/cutline-transfer-review` branch is superseded and can be
   deleted.
4. Slice 5: workspace shell with the view navigation in the yellow band, compact
   view title, Record view from setup 08 pieces, Settings on shared primitives;
   all legacy `app.css` rules removed (pages set a 14px body size because Chrome
   gives extension pages a 75% body font). The unused toolbar popup
   (`popup.html`, `src/popup.ts`) was removed; the toolbar opens the floating
   panel.
5. `4a97d0b` host-page capture notice in `src/content.ts` on Cutline tokens (slice 6),
   then `9d005d6` review fixes for slices 4–6. Remaining: independent UI review of
   the integrated result.

The detailed plan, measured lab values, file mapping and carry-forward review items
are in `.local/plan/plan.md` (ignored scratch; recreate from the lab if missing).

## Verification gate

`npm run verify`, `npm run test:ui`,
`npm run test:floating`, `npm run test:review` (also `REVIEW_LONG=1`),
`npm run test:media`, `npm run test:selection`, `npm run test:markers`,
`BROWSER_CAPTURE=1 BROWSER_RECORD_SECONDS=65 BROWSER_EXPORT=1 npm run test:browser`,
`LIFECYCLE_CRASH=1 npm run test:lifecycle`. `test:soak-export` needs a run kept
with `BROWSER_KEEP_ARTIFACTS=1` and without `BROWSER_EXPORT=1`.
`node scripts/create-demo.mjs` currently fails at its marker step (also on `main`).

## After the slices

Owner acceptance walkthrough on a build from this worktree. The unpacked extension
ID depends on the folder path, so existing local sessions are only visible when the
build is loaded from the same folder as before (ask before overwriting another
worktree's `dist`). Open owner choices afterwards: fast-forward `main`, and any push.
No push, publication, release, spending or external contact is authorized.
