# Design skill review

## Visual-workshop research — November 12, 2026

This review supports the separate local `annotation-cast-design-lab` described in
[the continuation prompt](../continuation-prompt.md). Recommendations below are
source-based fit judgments, not measured comparisons of design quality. No skills,
plugins, hooks or binaries were installed, and no external skill scripts were run.
The workshop itself is still pending. Existing product behavior and MIT licensing
are unchanged.

### Recommended combination

**Creative baseline: Anthropic frontend-design.**
[Reviewed skill](https://github.com/anthropics/skills/blob/2c5958ecac7cee2b583967a2c4981d0f4a75c579/skills/frontend-design/SKILL.md).
It asks for deliberate product identity, typography, palette, hierarchy, tokens,
real content and self-critique. Its inspected folder contains the skill and license,
without helper scripts. This is the leanest starting reference for our three
coherent directions. Adapt its page/hero emphasis to actual compact product controls;
do not turn setup, the dock or transfer review into marketing sections.

**Targeted craft: selected Impeccable references.**
Use [typeset](https://github.com/pbakaus/impeccable/blob/b4bff1626c344067788c2679f048a20057c7cc5a/skill/reference/typeset.md),
[colorize](https://github.com/pbakaus/impeccable/blob/b4bff1626c344067788c2679f048a20057c7cc5a/skill/reference/colorize.md),
[operate](https://github.com/pbakaus/impeccable/blob/b4bff1626c344067788c2679f048a20057c7cc5a/skill/reference/operate.md)
and [critique](https://github.com/pbakaus/impeccable/blob/b4bff1626c344067788c2679f048a20057c7cc5a/skill/reference/critique.md)
for type roles, semantic color, working-interface clarity and rendered criticism.
Apply their criteria selectively; this is not full Impeccable execution. Current
Impeccable is a runtime-backed system, not merely a collection of text prompts.
Its full new-work flow would introduce a concept catalog, additional decisions and
its own presentation process. Its restrained Operate defaults must not erase the
owner's request for distinctive visual character.

**Technical review: Vercel web-design-guidelines.**
[Reviewed skill](https://github.com/vercel-labs/agent-skills/blob/1a2c79d4e6c4a2283dc2c614b6538cbe1ed5ca62/skills/web-design-guidelines/SKILL.md)
and [reviewed rules](https://github.com/vercel-labs/web-interface-guidelines/blob/434b7f91364665f2f733b310ec54809bf8f37937/command.md).
Useful for semantics, keyboard/focus, forms, overflow, motion and state coverage.
It does not supply an original brand language or prove accessibility conformance.
The skill normally fetches mutable rules on each review: record both revisions,
and apply the pinned rules as a scoped reference for reproducible comparisons.
Treat copy/style prescriptions as opinions beneath the product brief, and corroborate
source checks with actual rendered and keyboard behavior.

**Optional finishing reference: Emil Kowalski's design engineering.**
[Reviewed skill](https://github.com/emilkowalski/skills/blob/4061b67b8d976a186aca118594f54b638c5f718a/skills/emil-design-eng/SKILL.md).
Useful after visual directions exist: component feedback, press/popover behavior,
easing, interruptibility, reduced motion and performance. The inspected repository
contains text/reference assets rather than runtime scripts. Use motion where it
clarifies interaction; this skill is not the primary color/identity exploration tool.

### Other candidates and why they are optional

- [Interface Design](https://github.com/Dammyjay93/interface-design/blob/2f9be3206855bcb2d1d0af262c8bae25cba6658d/.claude/skills/interface-design/SKILL.md)
  is a useful app-specific co-reference for task, domain, visual signature, density
  and states. Its core defaults discourage heavy borders and multiple accents,
  which can conflict with bold/angular exploration. Its confirmation/persistence
  steps should not impose routine approval questions or one shared style on all
  workshop variants. Use its domain/signature questions selectively.
- [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/6ae86f61f520d6ca229d2f40e070410638c908c5/.claude/skills/ui-ux-pro-max/SKILL.md)
  provides a searchable local palette/type/style catalog. Useful for alternatives,
  not evidence that a combination fits our product. The inspected Python search
  chain uses local data and the standard library; generated font suggestions may
  reference Google Fonts. Its current CLI initializer copies seven bundled skills,
  not just the catalog. Do not use that broad installer for this research task.
- [Taste Skill](https://github.com/Leonxlnx/taste-skill/blob/f6b76575f949707b4e3c37cd86cb44b0b98643e8/skills/taste-skill/SKILL.md)
  includes substantial art-direction and screenshot-repair machinery. Its current
  house rules constrain palette, font selection, headline weight, layout and motion.
  It also adds a finish gate/Stop hook, browser helpers and optional external asset
  retrieval. Consider only a deliberately constrained experiment or selected ideas;
  activating it wholesale could narrow the requested visual diversity.
- [Emil's prototype skill](https://github.com/emilkowalski/skills/blob/4061b67b8d976a186aca118594f54b638c5f718a/skills/prototype/SKILL.md)
  offers a useful divergence process with runnable alternatives. Its exact picker,
  one-component scope and promotion/deletion flow conflict with our multi-surface,
  side-by-side workshop and retained iterations. Borrow the comparison principle,
  not its automatic integration process.
- [UI Skills baseline-ui](https://github.com/ibelick/ui-skills/blob/ba966a3aaa4080ab1836d350f3131584e2d4243a/skills/baseline-ui/SKILL.md)
  is explicitly prescriptive about Tailwind, primitives, libraries and styling.
  It is not our creative baseline. Its narrower
  [fixing-accessibility](https://github.com/ibelick/ui-skills/blob/ba966a3aaa4080ab1836d350f3131584e2d4243a/skills/fixing-accessibility/SKILL.md)
  reference is a reasonable alternative targeted checklist; avoid duplicating
  several overlapping audit skills without a specific gap.

### Workshop application

1. Write a brief and visual thesis for each direction: intended character, type
   roles, color functions, shapes and one recognizable signature. All directions
   retain identical capabilities and synthetic content. Reference real official
   PostHog/Cloudflare surfaces, distinguishing product UI from marketing.
2. Build each direction as its own coherent token set and complete example views.
   A bold hypothesis must remain usable in a small dock; a restrained hypothesis
   must still have a recognizable identity. Do not apply one global saved style to
   all directions. Licensed local fonts may be explored without third-party runtime
   font requests; preserve their notices and document choices.
3. Inspect full-size and narrow rendered previews, keyboard focus, contrast and
   failure/loading states. Use selected type/color criteria, then independent
   Elephant/Goldfish reviews per [ui-quality.md](../ui-quality.md). Keep initial
   reviews independent. Accessibility requirements and product semantics are
   constraints; aesthetic preferences are tradeoffs for the owner to compare.
4. Keep previous iterations. Let the owner choose from concrete previews; then
   refine that direction with a scoped craft pass. Production integration remains
   a separate task. No skill's auto-promote, delete, deploy or permission-bypass
   workflow overrides this boundary.

This sequence is our synthesis. Reading selected references is not equivalent to
installing or fully executing their skills. More skills do not themselves establish
better results; assess the rendered work against the brief and owner feedback.

### Installation, access and inspection limits

- Resolve the exact reviewed revision before any later installation. Do not run
  unreviewed `npx`, shell installers, hooks or skill runtime commands. No installation
  is required to read the linked references; do not silently activate entire packs.
- Impeccable's reviewed launcher can download and execute a native engine. Its
  [Live Apply implementation](https://github.com/pbakaus/impeccable/blob/b4bff1626c344067788c2679f048a20057c7cc5a/crates/live/src/copy_edit_agent.rs)
  includes subprocess modes that bypass normal agent permission checks. Its own
  catalog/network and installer behaviors need a separate runtime audit before use;
  these are unnecessary for our local comparison gallery.
- Taste's helper chain can start browsers/local servers and retrieve public photos,
  icons and fonts. UI/UX Pro Max's installer is broader than its offline Python
  catalog. None of these helpers or installers was executed during research.
- Full selected main skills and repository trees were read. Related design
  references and relevant installer/helper paths were inspected selectively, not
  every runtime line or dependency. This is not a security certification, a tested
  Codex integration, or a measured aesthetic benchmark.
- Anthropic's selected skill and Impeccable state Apache-2.0. Taste, UI/UX Pro Max,
  Interface Design, Emil's repository and UI Skills state MIT. Vercel agent-skills
  states MIT in its README; its reviewed tree had no license file. The separate
  guidelines repository has an MIT license. Check applicable notices before copying
  material; no external skill source is vendored here and the product license stays
  MIT. Font/photo/brand-asset rights are separate.

## Earlier interaction-lab review

Reviewed November 12, 2026, at
[elayadesign/ai-design-skills commit 456d9e0](https://github.com/elayadesign/ai-design-skills/tree/456d9e0d3e2d84c748bb143c6ca3d90c45e16213).
A separate read-only agent inspected both complete skills, README, license, tree,
validator, tests, and workflow. No external scripts were executed or skills installed.

### Decision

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

### Application

Use shared surface/text/action/status tokens and a small spacing/type scale. Give
B a compact task-first controller and persistent collapsed dock. Give C stable
Session, Context, and Review sections with recording controls available throughout.
Keep capabilities, simulated output, provider settings, and failure outcomes equal.
These interaction recommendations are our synthesis, not claims from the skills.

Check setup, readiness, recording, collapse/reopen, errors, transfer review, and
results with keyboard input and screenshots. Preserve reduced motion and explicit
simulation labels. Do not treat stylistic rules as proof of usability.

### Installation and licensing

At the reviewed revision, no hooks, installation scripts, runtime package manifests,
or telemetry were found. Python tooling validates skill metadata; this does not
validate design quality. The README's optional external `npx skills` CLI was not
inspected or run. No extra dependencies are needed for the lab.

The repository uses MIT licensing. Copying substantial source requires retaining
copyright and permission notices; the README's shorthand about attribution does not
remove that requirement. We reference ideas and do not vendor the skill files.
