# What a coding agent needs from a browser bug report

A screenshot can show a broken state. It rarely explains how you reached it,
what you expected, or which part matters. A long conversation supplies that
context, but makes it easy to separate the explanation from its evidence.

A useful handoff connects three things: the observation, the state of the page,
and the source that supports the claim. Keep these together when asking a
coding agent to investigate.

## Capture the observation before interpreting the cause

“The button label is clipped after I resize the window” is an observation.
“The flex container has the wrong minimum width” is a hypothesis. An agent can
investigate both, but should not confuse an untested explanation with a fact.

Record a short reproduction, say what you see, and mark the affected region.
Use a synthetic example when sharing publicly. Keep source quotes and frame
timestamps so that someone else can check your interpretation.

## A nearby screenshot is a candidate, not proof

You may describe a hover state after the pointer has moved away. A screenshot
captured at the moment you speak can therefore show the wrong state. Preserve
before-and-after evidence and distinguish images explicitly cited by analysis
from nearby frames offered as candidates. Missing evidence should stay missing;
it should not become an invented reproduction step.

## Make the report portable

Give the agent a readable entry point with relative image links, alongside
structured findings and timestamps. Ask it to inspect the images, distinguish
observations from hypotheses, and reconcile contradictory requests before
changing code. A generated report is an input to investigation, not proof that
a proposed fix is correct.

## Where Annotation Cast fits

I am building Annotation Cast to make that workflow easier: narrate a browser
session, mark relevant regions, then export an illustrated report and its
sources. It is open source and uses your own OpenRouter key. Recording stays
local until analysis; analysis transfers audio, selected images, and sanitized
context to the provider. Images and audio are not automatically anonymized,
and generated findings still need review.

The current preview can be explored on
[GitHub](https://github.com/mulkatz/annotation-cast). It does not automatically
fix your code. The interesting question is whether a traceable handoff helps
you and your agent make a better decision about what to change.

---

Editorial status: unpublished draft. Add a final synthetic example and demo of
the shipped UI after pilot validation. Check the selected daily.dev channel's
rules before submission; do not publish this draft automatically.
