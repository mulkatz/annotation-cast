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
The latter remains a comparison candidate, not an implemented or validated option.
A production comparison would need origin-change remounts, focus restoration,
credential isolation, and evidence-occlusion tests before selecting that architecture.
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
