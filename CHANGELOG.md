# Changelog

Notable changes for people who use Annotation Cast. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

First public preview, prepared as version 0.1.0.

### Added

- Record one browser tab and the microphone for up to 30 minutes, with a floating panel and a
  movable recording dock on the tested page.
- Mark a point with a double tap on Ctrl, or an area with a double tap on Shift.
- Review of everything that would be sent, with explicit consent before each analysis.
- Transcription and analysis through your own OpenRouter key, with saved progress for retries.
- Export as a ZIP: `report.html` for people, `report.md` and `findings.json` for coding
  agents, plus the recording, transcript, events and screenshots.
- Local playback of a recording together with its transcript, marks and images.
- Optional console and network diagnostics.
- A prompt for your coding agent after the download, and ZIP files named after the project.
- Local removal of known secret formats from text before transfer and export.

### Fixed

- Marks and clicks are recorded on plain `http://` pages outside localhost, such as a
  development server on the local network.
- The Home key returns the recording dock to its default place without losing keyboard focus.
- Console messages that contain `\|` no longer break the diagnostics table in `report.md`.
- Keyboard order matches the visible order in narrow windows.
- Console and network diagnostics can be turned on. Chrome refused the permission before,
  so it is now part of the installation.
- A saved key is checked in the panel, without leaving the tested page.
- A recording that cannot start says why directly above the button, with a one-click fix
  for a blocked microphone or blocked diagnostics.
- A recording starts without a spoken microphone check. If nothing is heard in the first ten
  seconds, the dock says so while the recording continues.
- An earlier setup error no longer appears above a later, successful recording.
- A failed or canceled connection check gives advice for the connection, not the microphone.
- A recording without recognized speech is no longer described as having nothing to report.
- An analysis that was interrupted, or that runs in another tab, is named as such.

[Unreleased]: https://github.com/mulkatz/annotation-cast/commits/main
