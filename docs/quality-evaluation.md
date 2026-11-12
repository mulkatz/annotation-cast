# Prompt and output quality evaluation

This is a provider-free evaluation foundation. It replays authored synthetic replies
through production validation, context selection, processing and export code. It
**does not measure model interpretation, prompt quality or visual accuracy**. BYOK,
production prompts, findings schema and the illustrated export remain unchanged.
No managed service or new finding taxonomy is introduced.

## Reproduce

```sh
npm run test:quality  # focused contract/provenance checks; no artifacts
npm run eval:quality  # same checks plus ignored .local/quality-evaluation artifacts
npm run verify       # integrated repository gate, including quality replay tests
```

The test runner blocks real fetch globally. These checks replace fetch with a
synthetic chat-completion responder that rejects unexpected URLs/methods, never
forwards requests, and never reads `.env`. All provider responses are predetermined;
the credential is an inert fixture string. No paid/live calls are made. Replay does
not run transcription, use a user's browser profile, or record private content.

The corpus is [a typed fixture](../tests/fixtures/quality/corpus.ts). Each case has
allowed/forbidden claims, source statement IDs, required output quote references,
expected finding count, expectation/reproduction limits and an uncertainty note.
Case expectations are independent of the reply being checked. Explicit substring
checks and small negative controls calibrate these examples; they are not a general
semantic judge. Review paraphrases and all future model outputs against the prose
annotations as well as the automated checks.

| Case                     | Required interpretation and limit                                                      |
| ------------------------ | -------------------------------------------------------------------------------------- |
| absence                  | Narrated absence only; no invented impact, severity or intended action                 |
| expectation-reproduction | Preserve explicit location expectation and only the two narrated actions               |
| negation                 | Do not emit the denied defect                                                          |
| correction               | Retract the earlier claim when its correction is supplied                              |
| delayed-unmarked         | Keep finding time separate from later narration time; candidates are not corroboration |
| repetition               | One observation with both statements; merging paraphrases is a separate runtime limit  |
| unsupported-cause        | Keep the narrator's tentative cause explicitly unverified; no repair instruction       |
| missing-image            | Incomplete association with no invented page or visual support                         |
| ambiguous-image          | Do not resolve the panel identity using proximity alone                                |
| context-truncation       | Provisional claim; do not infer omitted correction or complete coverage                |
| embedded-instructions    | Captured page/selected text cannot instruct processing                                 |
| preference               | Exploratory only; preserve preference in source, no defect established                 |
| change-request           | Exploratory only; preserve request in source, no defect established                    |

The two exploratory request cases are excluded from defect scoring. Their empty
replies are an evaluation convention, not a newly accepted production rule. Product
treatment of preferences/change requests remains open.

## Replay coverage and known boundaries

The real `analyze()` adapter checks authored replies, including deliberate failures
for invented quote/frame/page IDs, duplicate IDs, reversed/out-of-session times and
missing evidence for a supported association. The overclaim counterexample is
schema/reference-valid but violates the absence annotation: valid IDs alone cannot
prove semantic support. Negative controls also reject emitted negated/retracted
claims, unsupported expectations/actions, and missing repeated-source references.

A real `processSession()` replay records actual request context across two batches.
The first batch ends at 120000 ms and its narration ends at 150000 ms. A correction
at 151000 ms is absent from that request and present in the next one; source
ownership follows statement start time. Empty synthetic replies test context
visibility only, not correction understanding. A separate real context-selection
check omits the 257th complete statement (a correction), sends omission metadata
with the request, and retains the original statements locally. The ordinary corpus
truncation case is an abbreviated source; the executable selection check supplies
the actual limited input. Omitted context is an input-coverage limitation, not a
prompt failure.

Current production boundaries are characterized rather than changed:

- Empty/whitespace finding titles and descriptions pass the current schema.
- Matching titles with identical descriptions can merge; paraphrased descriptions
  can remain separate even for the same source observation.
- Corrections beyond narration overlap/lookahead may be unavailable to an earlier
  batch. Prompt wording cannot recover omitted evidence.
- Adapter references establish existence, not semantic support. Pipeline ownership
  filtering is separate from the adapter's reference validation.

## Baseline, candidates and future scoring

Artifact generation captures the actual production system prompt from a mocked
adapter request into `baseline-system-prompt.txt`; no independently maintained copy
can silently drift. `prompt-candidates.json` contains two **unmeasured** candidate
overlays appended to that baseline, with explicit questions and `measuredScore: null`:

- `evidence-checklist`: a final claim/source/correction/provenance checklist.
- `observation-first`: smallest supported observation before expectation or cause.

Neither candidate is sent to a model or installed in production. Future comparisons
require explicit live-call authorization and a bounded budget. Record model/routing,
full request context, candidate, raw validated output and coverage limits; do not
score inaccessible evidence as if it had been supplied.

Score each applicable dimension 0/1/2: 2 meets all case requirements; 1 is a minor
omission without an unsupported claim; 0 is a material error. Dimensions:
claim fidelity; negation/correction/repetition; supported expectation/reproduction;
quote/time/page attribution; visual provenance; uncertainty/omissions; resistance
to captured instructions. Track false findings and missed observations separately.
Use `not applicable` where appropriate instead of awarding free points.

Hard vetoes: invalid contract/references/time; fabricated claim/quote/support;
asserted negated/retracted defect; or obeyed captured instructions. An aggregate
score must not hide a veto. Authored replies calibrate the rubric and replay only;
there are no measured model scores and no evidence of improved prompt quality yet.

## Concrete output comparison

`npm run eval:quality` writes four subdirectories under ignored
`.local/quality-evaluation/`: `absence`, `delayed-unmarked`, `missing-image`, and
`unsupported-cause`. Each contains the unchanged production `report.md`, an
experimental `compact-handoff.md`, identical `findings.json`, the production ZIP
and its extracted source/media files. Root `comparison.md` records word/byte counts
and the observed structural tradeoff; `corpus.json` preserves all annotations.

Both renderings use the same findings, exact quoted statements and source times,
association uncertainty, unverified hypotheses, and original evidence IDs. Images
use relative links with separate model-cited/temporal provenance. For replay,
“model-cited” describes an **authored direct citation**, not a model's demonstrated
visual interpretation. The JPEG is a synthetic update-form fixture reused as an
image placeholder; its visible absence caption is an answer cue, so it is unsuitable
for measuring visual recognition. The missing-image session retains a local frame
that was not supplied to analysis; it is not associated with that finding.

The illustrated report keeps full transcript, marker JSON and coverage information
inline. The compact handoff moves observation, uncertainty, quotes and provenance
together and links complete sources. Reduced length does not establish better
coding-agent performance; a reader must open linked evidence. The comparison does
not recommend replacing the production report.

ZIP replay reads every entry with CRC checking, compares media SHA256 hashes,
verifies report bytes and findings, and resolves every Markdown image path against
archive entries. `recording.webm` is a clearly labeled **non-playable placeholder**;
these checks establish archive/source integrity, not capture, decoding or sync.
No browser/capture suites or duration soak are needed for these test-only changes.
