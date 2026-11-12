# Design skill review

Reviewed November 12, 2026, at
[elayadesign/ai-design-skills commit 456d9e0](https://github.com/elayadesign/ai-design-skills/tree/456d9e0d3e2d84c748bb143c6ca3d90c45e16213).
A separate read-only agent inspected both complete skills, README, license, tree,
validator, tests, and workflow. No external scripts were executed or skills installed.

## Decision

Use selected design principles as references for the B/C interaction lab. Keep the
project's product requirements and established workflow authoritative. Neither skill
provides extension-specific UX or lifecycle guidance.

- [Landing page design](https://github.com/elayadesign/ai-design-skills/blob/456d9e0d3e2d84c748bb143c6ca3d90c45e16213/skills/landing-page-design/SKILL.md)
  contributes consistent typography/spacing, explicit interaction states, realistic
  content, and specific recovery messages. Its conversion sections, mandatory
  tagline animation, font bans, and prescribed motion do not fit capture controls.
- [Figma designer](https://github.com/elayadesign/ai-design-skills/blob/456d9e0d3e2d84c748bb143c6ca3d90c45e16213/skills/figma-designer/SKILL.md)
  contributes semantic tokens, contrast, visible focus, and incremental visual review.
  Its Figma operations, large component matrices, and mandatory token collections
  are outside this standalone HTML exploration.

## Application

Use shared surface/text/action/status tokens and a small spacing/type scale. Give
B a compact task-first controller and persistent collapsed dock. Give C stable
Session, Context, and Review sections with recording controls available throughout.
Keep capabilities, simulated output, provider settings, and failure outcomes equal.
These interaction recommendations are our synthesis, not claims from the skills.

Check setup, readiness, recording, collapse/reopen, errors, transfer review, and
results with keyboard input and screenshots. Preserve reduced motion and explicit
simulation labels. Do not treat stylistic rules as proof of usability.

## Installation and licensing

At the reviewed revision, no hooks, installation scripts, runtime package manifests,
or telemetry were found. Python tooling validates skill metadata; this does not
validate design quality. The README's optional external `npx skills` CLI was not
inspected or run. No extra dependencies are needed for the lab.

The repository uses MIT licensing. Copying substantial source requires retaining
copyright and permission notices; the README's shorthand about attribution does not
remove that requirement. We reference ideas and do not vendor the skill files.
