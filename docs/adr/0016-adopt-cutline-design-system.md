# 0016: adopt the Cutline design system

- Status: accepted
- Date: 2026-11-27

## Context

The owner accepted the Cutline direction from the standalone design lab: setup
round 08, compact dock round 11, transfer review round 13A and recording review
round 23. Production pages each carried their own palette, system fonts and focus
colour; only the recording review used Cutline. The accepted designs also change
dimensions and two product behaviours, so they must be adopted together.

## Decision

- `public/cutline.css` is linked first on every extension page. It owns the
  `--ac-*` tokens, base type, focus ring, shared primitives (primary button face,
  secondary, text and quiet buttons, disclosure, notice, checkbox row, key, card,
  hard shadow, `sr-only`) and reduced-motion and forced-colour rules. Page
  stylesheets keep layout only. Values come from the lab's computed styles.
- Space Grotesk (300–700) ships locally in `public/fonts/` under the SIL Open
  Font License 1.1, with its licence file. No font or asset is fetched remotely.
- Cutline is light only (`color-scheme: light`); there is no dark theme.
- The floating setup panel grows to 380×640 and the recording dock to 336×88,
  both clamped to the viewport. Hard shadows live on the host iframe and clamping
  leaves room for them. A layout-only `fit` session command lets the dock grow by
  one status line while page context or capture needs attention. Hide, Move and the ADR 0014 disclosure are unchanged.
- Transfer review adds an explicit consent checkbox ("I understand what will be
  sent to OpenRouter."). Start analysis and Retry stay disabled until it is
  checked, in addition to every existing readiness condition.
- The objective field moves into the closed "Session context" disclosure and is
  labelled "Session note". It remains optional.
- The marker overlay on captured pages stays red (`#ff3b30`): it is evidence in
  recordings and frames, not product chrome.

## Alternatives

- Restyle each page separately. That keeps divergent tokens and focus styles.
- Keep system fonts. They lose the accepted typography and vary by platform.
- Load the font from a CDN. That adds a third-party request to a privacy tool.
- Keep the objective as the leading field, or rely on the Start button alone as
  consent. The owner chose the accepted lab compositions instead.
- Recolour the marker overlay. That would change recorded evidence across
  existing and new sessions without a product reason.

## Consequences

Shared styles change in one place. Pages that do not yet use the primitives
receive the body font and ink; their older focus and control rules still win
until each surface is adopted and those rules are removed. The recording review
keeps its own round-23 values, uses the shared font face and maps ink and shadows
to the shared tokens (ink shifts from `#171e2b` to `#191f2b`). The larger panel covers more of the page and
can appear in recordings, so Hide and Move stay prominent. Starting analysis takes
one more deliberate step; automated journeys must check the consent box. The
stylesheet and font are never injected into host pages; the host capture notice
reuses token values with a system font.

## Amendment — 2026-12-23: extension icon

The icon follows Cutline: marker brackets around a recording dot on the signal-yellow
tile. It replaces the green speech-bubble icon, which looked like a second brand next to
the interface. `scripts/create-icons.mjs` is its source and gives small sizes their own
whole-pixel geometry. The interface keeps the bracket mark with the cross, because a red
dot there would read as an active recording.
