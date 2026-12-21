# Testbed: Trailhead Supply

[Back to Annotation Cast](../README.md) · [Testing and acceptance](../docs/testing.md)

A small synthetic shop with eight seeded bugs and one intentional oddity. It answers
two questions with a known answer key instead of gut feeling:

1. **Does the report find what the tester showed?** Compare an export with
   [`ground-truth.json`](ground-truth.json).
2. **Can a coding agent fix the bugs from the report alone?** Give an agent only the
   export and the shop source, then count fixed bugs with a browser check.

The shop is plain HTML, CSS, and JavaScript in [`shop/`](shop). The source has no hints
about the bugs; keep it that way, or the fix test measures nothing.

## Commands

```sh
npm run testbed                 # serve the shop at http://127.0.0.1:4173 (PORT to change)
npm run testbed:check -- --expect-bugs   # original: every bug must still be present
npm run testbed:check -- --dir <copy>    # patched copy: reports fixed bugs, exit 0 at 8/8
```

The check needs Playwright Chromium (`npx playwright install chromium`). The server also
implements the shop's API: `POST /api/newsletter` answers 201, every other `/api/` path 404.

## 1. Record a session (about 10 minutes, a person)

1. Build and load the extension (`npm run build`, then **Load unpacked → dist**).
2. Start `npm run testbed` and open http://127.0.0.1:4173 in a 1280 px or wider window.
3. Click the extension button on the shop tab. Save your OpenRouter key and select
   **Verify connection** if you have not done so in the last 24 hours. Turn on
   **diagnostics** and accept the optional debugger permission when asked, so console
   and network evidence is captured.
4. Start recording and follow the script below. Narrate in your own words, in any
   language; the quoted lines are suggestions. **Double Control** sets a point marker
   at the pointer, **Double Shift** then drag draws a rectangle.
5. Stop, review the transfer overview, run the analysis, and download the ZIP.
   Unpack it into `.local/testbed-runs/<date>/` (ignored by Git).

| Step | Action                                                                      | Marker                   | Say                                                                 |
| ---- | --------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------- |
| 1    | Look at the banner under the header.                                        | Rectangle on the banner  | "The banner says 'shiping', it should be 'shipping'."               |
| 2    | Look at the jacket card.                                                    | Rectangle around card    | "The jacket name runs out of its card into the next one."           |
| 3    | Look at the bottle's sale price.                                            | Point on $24.50          | "I can hardly read the sale price, the grey is far too light."      |
| 4    | Look at the sold-out stove.                                                 | none                     | "The stove is greyed out because it is sold out. That is correct."  |
| 5    | Click **Add to cart** on the daypack. Look at the header badge.             | Point on the badge       | "I added the daypack, but the badge still says zero."               |
| 6    | Set the daypack quantity to 2 and leave the field.                          | Point on the subtotal    | "Two daypacks should be 99.80, the subtotal still shows 49.90."     |
| 7    | Click **Remove** on the daypack line.                                       | Point on Remove          | "Remove does nothing, the daypack is still in the cart."            |
| 8    | Enter `reader@example.com` in the newsletter field and click **Subscribe**. | Point on the status text | "It says I am subscribed. I am not sure the request really worked." |
| 9    | Click **Size guide** in the header, then click the **×** in the dialog.     | Point on the ×           | "The close button does not react, I cannot close the size guide."   |
| 10   | Reload the page to get rid of the dialog, then stop the recording.          | none                     | "That's all."                                                       |

Do not say the bug IDs or read from the answer key: the test checks what Annotation Cast
makes of a normal narration.

## 2. Evaluate the report (agent)

Start a fresh agent that did not write the code under test, and give it this prompt:

```text
You evaluate an Annotation Cast export against a known answer key.
Inputs: the unpacked export in <run-dir> (report.md, report.html, findings.json,
transcript.json, events.json, images) and testbed/ground-truth.json.
Do not run or change anything. For each bug TB-01 … TB-08 decide:
- found: a finding describes the same defect; partial: the defect is mentioned but
  wrong or vague; missed: no finding covers it.
- evidence: are the cited timestamps, frames, marker images, selectors, and
  diagnostics (console error for TB-06, 404 for TB-07) correct and pointing at the
  right element? Open the images to check.
- agent-ready: could a developer act on the finding without watching the video?
Then list every finding that matches no bug: classify it as a reasonable extra
observation, a duplicate, or a false claim. TB-N1 reported as a defect is a false claim.
Output: a table per bug (status, evidence, agent-ready, finding id, note), the extra
findings, totals (found/partial/missed, false claims), and the three most important
problems in the report, each with the export file that shows it.
```

Save the answer next to the export as `evaluation.md`.

## 3. Fix from the report (agent)

The fix agent must not see the answer key, this README, or the check script. Give it
a working directory outside the repository that holds only what it may use:

```sh
FIX="$TMPDIR/testbed-fix-<date>"
mkdir -p "$FIX" && cp -R testbed/shop "$FIX/shop" && cp testbed/server.mjs "$FIX/"
cp -R .local/testbed-runs/<date>/<export> "$FIX/report"
```

Start a fresh coding agent with `$FIX` as its only working directory and this prompt:

```text
Fix the problems described in report/report.md. The app is in shop/; server.mjs
defines the API and must not change. Keep ids and class names. For every change,
name the report finding it addresses; do not fix anything the report does not mention.
```

Count the result: `npm run testbed:check -- --dir "$FIX/shop"`. Compare the agent's
list of changes with the findings: a bug fixed without a matching finding came from
reading the source, not from the report.

**Baseline.** All eight bugs are findable in the source by a careful reader. Run the
same agent once on a fresh copy without `report/` and the prompt "Find and fix bugs in
this shop". The report adds value where the run with the report beats this baseline.

Record per run: date, extension version, models, narration language, found/partial/
missed, false claims, fixed bugs out of 8 (with report and baseline), and cost shown
by OpenRouter.

## Limits

- One recording is one sample. Model output varies, so compare several runs before
  you draw conclusions from a single number.
- Bugs that are not narrated or marked cannot be expected in the report; the answer
  key assumes the script above.
- TB-06 and TB-07 depend on diagnostics. Without them, only the narration and the
  frames can show these bugs.
- The fix check tests behaviour, not code quality. Review the agent's diff as well.
- TB-03 counts as fixed from 3:1 contrast, because the report only says the price is
  hard to read; the check also prints whether WCAG AA 4.5:1 is met.
- The badge also stays stale after a quantity change. The script does not narrate
  that, so the answer key does not count it.
