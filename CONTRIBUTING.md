# Contributing

Annotation Cast is an early-preview Chrome extension. Start with the
[concept](CONCEPT.md), [architecture decisions](docs/adr/), and
[agent instructions](AGENTS.md). Keep changes focused and preserve the local-first,
explicit-transfer workflow.

## Develop and check

Use Node.js 22.12 or newer and Chrome/Chromium 120 or newer.

```sh
npm ci
npm run verify
npx playwright install chromium
npm run test:ui
npm run test:browser
npm run test:media
```

Load `dist` as an unpacked extension. After rebuilding, reload it in
`chrome://extensions`. The extension build clears `dist`; rebuild the landing with
`npm run build:landing` afterward. More capture, gesture, lifecycle, and export
checks are documented in [testing](docs/testing.md).

Automated checks use synthetic data and block or mock provider calls. Live provider
tests require explicit opt-in and your own credentials; they may cost money. Never
put credentials, real sessions, private screenshots, or sensitive logs in commits,
issues, pull requests, or test artifacts. Put local scratch work under `.local/`.

## Propose a change

Explain the user-visible problem and expected behavior. Include concise reproduction
steps for a bug and the checks you actually ran. Use synthetic screenshots for UI
changes. Follow [UI and UX quality checks](docs/ui-quality.md) for interaction work;
do not treat a saved screenshot or an axe pass as proof of complete usability.

Keep code, UI copy, documentation, and commit messages in English. Use lowercase
semantic commit messages, such as `fix(ui): keep recording controls visible`.
Significant architecture or privacy changes need an ADR; routine details do not.
Before committing, inspect the staged diff and run `npm run secrets`.

Report ordinary bugs in GitHub issues without private data. Do not post suspected
credentials, private recordings, or exploitable security details in a public issue.
A dedicated private security-reporting channel must be established before a broad
public launch; do not assume private vulnerability reporting is enabled.
