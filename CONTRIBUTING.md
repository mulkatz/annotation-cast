# Contributing

Thank you for helping. Bug reports with clear steps are as valuable as code.

## Report a bug or suggest an idea

Open an [issue](https://github.com/mulkatz/annotation-cast/issues/new/choose) and use the
matching form. Never attach real recordings, private screenshots, API keys or exported
sessions; reproduce the problem with a sample page instead. Report security problems
[privately](SECURITY.md).

For anything larger than a small fix, open an issue before you write code, so we can agree on
the approach. The [concept](CONCEPT.md) describes the agreed scope.

## Set up

You need Node.js 22.12 or newer and Chrome or Chromium 120 or newer.

```sh
npm ci
npm run build
```

Load `dist` as an unpacked extension in `chrome://extensions`. After each rebuild, select
**Reload** on the extension card and reload the tested page. The
[architecture overview](docs/architecture.md) explains where things live.

## Check your change

```sh
npm run verify                    # required: format, lint, types, tests, build, secret scan
npx playwright install chromium   # once, for the browser suites
npm run test:ui                   # interface, keyboard, accessibility
npm run test:floating             # panel and dock on a real page
npm run test:media                # recording, mocked analysis, export
```

Run the browser suites that cover your change; CI runs all of them. [Testing](docs/testing.md)
lists the rest. Tests use synthetic data, and providers are blocked or mocked. Live provider
tests cost money, need your own key and never run by default.

## Expectations for a pull request

- One topic per pull request, with a test for changed behavior.
- Explain the problem a user has, not only the code change, and list the checks you ran.
- Update the affected documentation, and add a line to the [changelog](CHANGELOG.md) if users
  notice the change.
- Interface changes include a screenshot with synthetic content and follow the
  [interface quality checks](docs/ui-quality.md).
- Changes to architecture, permissions, privacy, providers or export formats need an
  [architecture decision](docs/adr/).
- Code, interface text, documentation and commits are in English. Commit messages are
  lowercase [Conventional Commits](https://www.conventionalcommits.org), such as
  `fix(ui): keep recording controls visible`.

Using a coding agent is fine. You are responsible for the result, and the agent should follow
[AGENTS.md](AGENTS.md).

By contributing, you agree that your work is licensed under the [MIT License](LICENSE) and that
you follow the [code of conduct](CODE_OF_CONDUCT.md).
