# 0019: replace the retired analysis model

- Status: accepted; supersedes the analysis model choice in [0003](0003-provider-and-sanitization.md)
- Date: 2026-12-14

## Context

A live readiness check on 2026-12-14 failed with HTTP 404 for `google/gemini-2.5-flash`.
OpenRouter's public model list no longer offers it; only `-lite` and `-image` variants
remain. Transcription with `openai/whisper-large-v3` still passed the same check.
Gemini 3 models think before answering, and thinking tokens count against the
request's `max_tokens` (12,000), which could truncate the structured result.

## Decision

- Use `google/gemini-3.8-flash` for analysis: the current Flash tier with image input,
  strict structured output, and temperature support (Google AI Studio endpoints).
- Send `reasoning: { effort: 'low', exclude: true }` so thinking stays bounded and its
  text never enters the response.
- Keep the readiness probe as the proof of compatibility; documentation is not enough.

## Alternatives

- `google/gemini-3.5-flash-lite`: same price as the retired model, but a lower tier for
  visual grounding of markers and crops.
- `google/gemini-2.5-flash-lite`: cheapest, older and weaker; not chosen.
- Default reasoning effort: higher quality is unproven and risks exhausting the
  token budget on large batches.

## Consequences

Analysis costs about 2.75 times more per token (0.825/4.125 USD per million input/
output tokens versus 0.30/2.50). The bounded live journey cost 0.012–0.014 USD per run.
A stored readiness verification for the old model no longer matches, so users run
the connection check once more. Model retirement can recur; the readiness check and
its HTTP 404 message ("model or endpoint is unavailable") remain the detection path.
