# Security policy

## Report a vulnerability

Please report security problems privately through
[GitHub's private vulnerability form](https://github.com/mulkatz/annotation-cast/security/advisories/new),
not in a public issue. Describe the impact and the steps to reproduce it with synthetic
data. Do not include real API keys, recordings or private pages.

Annotation Cast is maintained by one person. You can expect a first reply within a week.
Please allow time for a fix before you publish details. There is no bug bounty.

## Supported versions

Only the latest state of `main` and, once published, the latest release receive fixes.

## What matters most here

- Exposure of the OpenRouter API key to a web page, an export or a log
- Recording or transferring data without the user's explicit action
- A web page controlling the extension or reading its panel
- Page content that executes code in the extension or in an exported `report.html`
- Known secret formats that pass the text sanitation

## Known limits, not vulnerabilities

- Audio, images and video are not anonymized. The interface says so before every transfer.
- Text sanitation is based on patterns and cannot detect every secret.
- A website can detect that the extension is installed, because the floating panel needs
  web-accessible files.
- Recorded page text is untrusted input for AI models. Generated findings can be wrong or
  manipulated by page content, so review them before acting on them.

## How the project protects users

- The content security policy of the extension's pages only allows connections to `https://openrouter.ai`,
  and all code ships in the package.
- The API key is limited to trusted extension contexts. The panel on the page never receives it.
- Messages, stored records and model output are validated against schemas.
- Continuous integration scans the full Git history for secrets and never uses real credentials.

The reasoning is documented in the [architecture overview](docs/architecture.md) and the
[architecture decisions](docs/adr/).
