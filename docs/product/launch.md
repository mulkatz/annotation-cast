# Product launch preparation

## Positioning

Speak your feedback. Give your coding agent the evidence.
Annotation Cast turns a narrated browser test into an illustrated report with
source statements, screenshots, timestamps, and structured findings.
Audience: makers using coding agents. Personal OpenRouter key required.

## Store listing

Listing text, permission justifications, data disclosures, images, and the submission
checklist live in [Chrome Web Store submission](../chrome-web-store.md). Do not describe
all processing as local or claim complete anonymization anywhere.

## Pilot and launch

Recruit five consenting makers before broad promotion. Observe installation,
key setup, first recording, report inspection, and agent handoff. Record aggregate
completion and friction manually; collect no private sessions by default. Target
four of five completing a first report without coaching. Resolve repeated blockers.
Track GitHub stars and store installs separately from voluntary repeat-use feedback.
1,000 stars is an aspiration, not a forecast.

Prepare an educational launch article: “What a coding agent needs from a browser
bug report.” Show a synthetic example, explain timestamps and evidence ambiguity,
then disclose that Annotation Cast is the author's tool. daily.dev's
[content guidelines](https://docs.daily.dev/content-guidelines/) reject content
primarily used for self-promotion; do not post a disguised advertisement or solicit
coordinated votes. Confirm the intended submission channel before publication.

## Release procedure

1. Run `npm run package`; inspect `.local/annotation-cast-<version>.zip`.
2. Complete browser acceptance and pilot checks; capture only synthetic store assets.
3. Review the website (`site/`), privacy text, store metadata, and release contents.
4. Obtain publication authorization before DNS/deployment, store submission, or posting.
5. Deploy `site/` with the repository's Cloudflare configuration (`wrangler.json`) using an
   authenticated Cloudflare account. No credentials belong in the repository.
6. After store approval, replace preview installation links with the actual listing;
   never invent a listing URL or imply store availability before approval.
