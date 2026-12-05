# How accurate is the agent-readiness check?

We ran the checker (`scripts/agent-check.py`, the engine behind universalagents.ai/scorecard) on 30
public websites and compared each verdict with an independent judgement of the same site.

**Result (4 Dec 2026, run from the deployed scorecard): 265 of 269 verdicts agree (99%).**
The same run from a laptop: 266 of 269.

## How the labels were made

- **The set.** `sites.txt`: 30 public sites. Some are agent-native companies, some big consumer
  sites, some professional services and public bodies. Two are controls: our own site and
  example.com. No client, prospect or partner of ours is on it.
- **Who labelled.** Three separate AI reviewers (Claude agents) each took ten sites. They worked
  from the raw evidence they fetched themselves with curl: robots.txt, the page as served, the
  files each check names. They never saw the checker's code or its answers.
- **The rules.** `RUBRIC.md` says what each verdict means. The labels, each with its evidence, are
  in `labels/`.
- **Review.** Every disagreement between checker and label was reviewed against the site itself.
  Where the checker was wrong, the rule was fixed and the case added to
  `tests/agent-check-cases.test.mjs`, which runs in CI on every pull request. Where the label was
  wrong or the rubric unclear, the change is noted in that label's evidence.

A person has not re-checked every label. That is the next step to make this figure stronger.

## How it is counted

`python3 scripts/calibrate.py compare runs/<run>.json`

- **Agreement** counts the checks where the label and the checker both said pass or fail. Checks a
  person can't judge by hand (11, the MCP scan, and 12 when a manifest exists) are left out.
- **"Couldn't check" is never counted as right or wrong.** The run gave 104 such answers. In 7 of
  them a person could tell, so these are the misses to watch:
  - GitHub turned away our server's visits, even as a browser. It screens by address, so we can't see what agents get.
  - McKinsey was too slow for the 45-second budget.
  - Cloudflare's "MCP" file is a static manifest, not an endpoint.

| Check | Tier | Agree |
|---|---|---|
| 1 Agents get in | Essentials | 26 / 26 |
| 2c Readable without JavaScript | Essentials | 24 / 25 |
| 6 Says what you do | Essentials | 25 / 26 |
| 3 How pricing works | Essentials | 24 / 26 |
| 5 A next step | Essentials | 26 / 26 |
| 2a llms.txt | Better | 28 / 28 |
| 2b Markdown on request | Better | 25 / 25 |
| 8 Structured data | Better | 25 / 25 |
| 4 An MCP server that answers | Frontier | 29 / 29 |
| 10 In the MCP registry | Frontier | 6 / 6 |
| 12 ARD manifest | Frontier | 26 / 26 |
| 9 Agent-traffic report (our practice) | Frontier | 1 / 1 |

## The disagreements left, and why

- **Mailchimp, 6.** Its llms.txt summary line ("Comprehensive analysis and documentation of web
  content") never says what Mailchimp does. A pattern can find a summary line but can't judge
  whether it says anything. Judging that needs a model to read it, as an agent would.
- **Wikipedia, 3.** The labeller counted "the free encyclopedia" as saying how pricing works. The
  checker's list of pricing phrases doesn't, for the same reason.
- **Airbnb, 2c and 3.** Airbnb serves a different page depending on where the visitor is. The
  scorecard's server got a country hand-off page, while the labeller got the listings.

## What the first round caught, now fixed

The first comparison found these, and each now has a test:

- **1:** a turned-away test visit counted as a block. Sites often check that a visit claiming to
  be an agent comes from that agent's network, which ours doesn't. So it is now couldnt-check,
  with a browser visit as the control. When robots.txt blocks agents, the checks about content
  now read a browser's copy of the page.
- **2c:** a short page with no scripts (example.com) counted as a script shell.
- **3:** the checker missed a price on a linked pricing page, a listing total, and a word on how
  pricing works ("pricing on request"). It once took a stylesheet named pricing for the pricing
  page.
- **5:** the checker only looked in llms.txt. It now reads the page's links by address or by their
  words ("Try Claude"), and "wikibooks.org" no longer counts as a booking link.
- **4, 10:** the checker failed an MCP server that asks for sign-in the way the MCP spec says. It
  also missed a server card's `endpoint` field, read a markdown backtick into an address, and
  failed a registry entry on the same host.
- **8:** a free plan ($0) failed the price match. The checker missed organisations nested in a
  page's data or named by a subtype (Corporation, LocalBusiness), and read the first links in
  alphabetical order instead of page order.
- **Time:** one site took 138 seconds, over the function's limit. A run now has a 45-second
  budget, the agent visits happen side by side, and anything left past the budget says
  couldnt-check.

## Rerun it

```
python3 scripts/calibrate.py run            # from here, with the scorecard's 8-second fetch cap
python3 scripts/calibrate.py compare tests/calibration/runs/<file>.json
```

Sites change, so a rerun can disagree because a site changed rather than the checker. Read the
evidence before changing a rule.
