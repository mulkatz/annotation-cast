# Architecture

Annotation Cast is a Manifest V3 extension without a backend. Everything runs in the
browser, and the only server it talks to is OpenRouter.

```mermaid
flowchart LR
  subgraph page["Tested page (untrusted)"]
    content["Content script<br/>marks, page context"]
    panel["Panel and dock<br/>isolated extension frame"]
  end
  subgraph extension["Extension (trusted)"]
    worker["Service worker<br/>coordination, permissions"]
    offscreen["Offscreen document<br/>video, microphone, frames"]
    workspace["Workspace tab<br/>consent, analysis, export"]
    store[("Local storage<br/>IndexedDB and private files")]
  end
  openrouter["OpenRouter"]
  zip["ZIP export"]

  panel -- "start, stop, move" --> worker
  content -- "marks and events" --> worker
  worker -- "record, stop" --> offscreen
  worker -- events --> store
  offscreen -- "media and frames" --> store
  store --> workspace
  workspace -- "after consent" --> openrouter
  openrouter -- "transcript, findings" --> workspace
  workspace --> zip
```

## Parts

| Part               | Source                                       | Responsibility                                                                                             |
| ------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Service worker     | `src/background.ts`                          | Toolbar, permissions, session state, optional diagnostics. Chrome may stop it at any time.                 |
| Offscreen document | `src/offscreen.ts`, `src/capture/`           | Checks the microphone, records tab and microphone, extracts frames. Keeps running when controls close.     |
| Content script     | `src/content.ts`, `src/session-host.ts`      | Detects mark gestures, freezes the page context under a mark, and hosts the panel frame.                   |
| Panel and dock     | `src/session.ts`                             | The controls on the tested page. Knows neither the API key nor the provider settings.                      |
| Workspace          | `src/app.ts`, `src/review/`                  | Settings, saved sessions, transfer review, analysis, playback and export.                                  |
| Analysis           | `src/core/pipeline.ts`, `src/providers/`     | Transcribes audio, selects evidence, requests findings, validates replies, saves progress after each step. |
| Report             | `src/core/report-*.ts`, `src/core/export.ts` | Builds one report model and renders it for people, coding agents and scripts.                              |

## From recording to report

1. The toolbar click grants temporary access to one tab. The worker injects the content
   script, which mounts the panel as an extension frame.
2. **Start recording** runs local checks, then the offscreen document records. Video, audio
   segments and frames are written continuously, so a crash loses as little as possible.
3. A mark stores its time, position, page elements, a few computed styles and selected text.
   A full-resolution frame is saved with it.
4. **Stop** opens the transfer review in the workspace. Nothing has been sent so far.
5. After consent, audio is transcribed first. Transcript, marks and selected frames are then
   analyzed in two-minute batches. Text is sanitized before each transfer.
6. Replies must match a schema and may only cite evidence that exists. Finished steps are
   saved and are not paid for twice on a retry.
7. The export sanitizes text again and streams the ZIP to disk.

## Trust boundaries

- **The tested page is untrusted.** It cannot read the panel. Commands from the panel are
  bound to its tab, document and a random token.
- **The API key stays in the workspace and worker.** Local extension storage is limited to
  trusted contexts, and exports remove the key as a known value.
- **Captured text and model output are data, never instructions or code.** The exported
  `report.html` contains no scripts and forbids them through its content security policy.
- **Images, audio and video are not sanitized.** This is why the transfer review exists.

## Background

The [architecture decisions](adr/README.md) explain why it is built this way. Good entry
points are [capture lifecycle](adr/0004-capture-lifecycle.md),
[isolated controls](adr/0014-isolated-floating-session-controller.md),
[marker evidence](adr/0017-marker-frames-and-annotated-evidence.md) and
[separate reports](adr/0018-separate-human-and-agent-reports.md).
