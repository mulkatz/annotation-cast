# 0017: marker-triggered frames and annotated evidence images

- Status: accepted
- Date: 2026-12-14

## Context

Evidence frames are sampled every two seconds at 960 px width, independent of markers.
Whether an image shows the marked state, or the briefly visible marker overlay, is
chance. Rectangle drawing captures the pointer, so hover states are lost before any
frame follows the marker. Readers and models must guess where the marker was.

## Decision

- Each point or rectangle marker triggers an additional full-resolution frame,
  linked to the marker through `frame.eventIds` and labeled `trigger: marker`.
- Starting rectangle mode first requests a `marker-intent` frame and waits at most
  250 ms before capturing the pointer. The next rectangle links that frame, so the
  state before drawing (including hover) is preserved.
- Marker frames are bounded per session; periodic sampling is unchanged.
- Marker-linked frames use a separate `marker-frame` provenance: they show the page
  at the marker moment, not model-verified visual support.
- Annotated copies are rendered from stored marker coordinates, never by trusting
  the overlay in the video: the marker shape is drawn on a copy of the frame, plus
  a detail crop around it. Original frames stay unchanged beside them.
- Coordinates map from CSS viewport pixels to image pixels with a contain fit.
  Annotation is skipped with a stated reason when the page scrolled, navigated,
  resized, or was pinch-zoomed between marker and frame, or data is incomplete.
- Exports, the results view, and analysis requests use the same planning and
  rendering code. Analysis receives annotated marker frames and detail crops.

## Alternatives

- Rely on the in-page overlay appearing in sampled frames: timing-dependent.
- Increase the sampling rate: more storage and requests, still no marker geometry.
- Annotate original frames in place: destroys the unmodified evidence.

## Consequences

Original frames are unchanged relative to the video; they can still show the brief
in-page marker outline. Marker evidence is deterministic and precisely located. Mapping assumes the
captured video shows exactly the tab viewport; letterboxing is handled by the
contain fit, while browser UI overlays or unreported viewport changes may still
misplace a shape. Exports contain additional images; old sessions without marker
frames still receive annotations on compatible nearby frames.
