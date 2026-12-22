# Product launch preparation

## Positioning

Speak your feedback. Give your coding agent the evidence.
Annotation Cast turns a narrated browser test into an illustrated report with
source statements, screenshots, timestamps, and structured findings.
Audience: makers using coding agents. Personal OpenRouter key required.

## Store listing draft

**Name:** Annotation Cast

**Short description:** Record narrated web app tests and export evidence-backed findings.

Test your web app naturally. Describe what needs attention, mark a point or a
region, and export an illustrated report for your coding agent. Record one tab
and your microphone; keep source statements and screenshots alongside findings.

Recordings stay local until you explicitly start analysis. Analysis sends audio,
selected images, and sanitized context directly to OpenRouter and its providers.
Bring your own OpenRouter key; connection checks and analysis may incur charges.
Audio and images are not automatically anonymized. AI findings need review.

No account, Annotation Cast backend, or automatic code changes. Sessions remain
local until deleted. Capture lasts up to 30 minutes and excludes tab audio.

## Permissions and disclosures

- activeTab, tabCapture, scripting: capture the explicitly selected page and markers.
- offscreen: continue media recording while controls are closed.
- storage, unlimitedStorage: settings and local session evidence, including media.
- OpenRouter host access: explicit connection verification and analysis requests.
- Optional site access: restore page context after navigation.
- Optional debugger: console and network metadata; no bodies or authentication headers.

Complete dashboard privacy disclosures against actual behavior, including audio,
page content, URLs, selected text, and optional diagnostics. Do not describe all
processing as local or claim complete anonymization. Add the published privacy
URL only after the site is deployed. Supply store screenshots of the final UI,
a reviewer walkthrough, and required publisher/account details before submission.

Official references checked November 10, 2026:
[Store policies](https://developer.chrome.com/docs/webstore/program-policies/policies),
[privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy).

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
