# Design

## Interaction flow

The controls stay on the tested page, so people keep their attention there.

1. The toolbar opens a small floating panel: how to mark, what to say, one main action.
   Optional context stays closed until needed.
2. Recording collapses the panel to a movable dock with **Stop & review**, **Hide** and
   **Details**. The dock starts at the bottom center, away from page headers, and shows a
   status line only when something needs attention.
3. Stop opens the transfer review of exactly that session. Analysis never starts by itself.
4. A finished session shows its findings first; what was sent stays available below.

The provider key and settings live only in the workspace, never on the tested page. Visible
controls can appear in the recording, so **Hide** and the toolbar are part of the flow.

This direction was chosen from four compared placements: toolbar popup, floating panel,
browser side panel and separate window. See
[ADR 0013](adr/0013-floating-session-controls.md) and
[ADR 0014](adr/0014-isolated-floating-session-controller.md).

## Visual system

The interface uses the Cutline system
([ADR 0016](adr/0016-adopt-cutline-design-system.md)): warm paper, near-black ink, blue for
actions, a yellow signal band, hard offset shadows and one rounded corner. It is light only.

- `public/cutline.css` holds shared tokens and basic elements; page stylesheets only own layout.
- Space Grotesk is bundled. No remote fonts, tracking or third-party embeds.
- Controls keep native form semantics, visible focus and restrained motion.
- Red marks a region or a running recording, and nothing else.
- `scripts/create-icons.mjs` draws the icon, `scripts/create-store-assets.mjs` the store images.

## Checks

Automated checks cover keyboard use, focus, reflow and accessibility rules; see
[interface quality](ui-quality.md). No user study has been completed, so these checks do not
prove that people find the product easy to use.
