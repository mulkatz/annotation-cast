# 0014: separate human and agent reports from one report model

- Status: accepted; supersedes the single-document part of [0009](0009-consolidated-evidence-report.md)
- Date: 2026-12-14

## Context

`report.md` served people and coding agents at once. People had to read millisecond
times, inline JSON blocks, and long disclaimers before the findings. Agents had to join
`issues.json`, `transcript.json`, `events.json`, and `session.json` themselves to learn
what was said, where the marker was, and which element was under it. Both audiences
need the same facts without the report guessing in prose.

## Decision

- Build one denormalized report model (`findings.json`, schema version 2) from the
  sanitized export data. Every finding carries its verbatim statements, markers with
  CSS region, viewport and pixel density, and DOM candidates with attributes, layout
  styles, and geometry facts computed from captured boxes; images with provenance,
  original path, and one marked copy per drawn marker; cited events; and diagnostics
  near the finding time, each labeled by origin. The model output is named `aiSummary`.
- Render the model twice:
  - `report.html` for people: a self-contained page without scripts or external
    resources, a findings overview first, mm:ss times, marked images with details,
    and technical data in collapsed sections.
  - `report.md` for agents: one self-contained block per finding with stable IDs,
    exact values, and paths, plus a short workflow. No generated prose beyond the
    model output, which stays labeled as unreviewed.
- Diagnostics are never added to model evidence. All console errors, warnings, and
  failed requests are listed once for the session; each finding references those
  within 5 s as "not cited", closest first when capped, with the omitted count.
- `report.md` omits embedded images and the full transcript (it lists statements no
  finding used); paths and `transcript.json` carry the rest.
- Keep `issues.json` (schema version 1), `transcript.json`, `events.json`, and
  `session.json` unchanged for compatibility.
- All captured text is escaped; the HTML forbids scripts through a restrictive CSP.

## Alternatives

- Keep one Markdown document: neither audience is served well.
- HTML only: agents parse Markdown and JSON more reliably than HTML.
- Replace `issues.json` with version 2: breaks existing consumers for no gain.

## Consequences

The bundle gains two files. Report renderers share one model, so the human and agent
views cannot disagree. Nearby diagnostics may be unrelated; the label says so.
