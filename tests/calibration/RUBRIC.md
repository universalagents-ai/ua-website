# What each check should say: the rubric the hand labels follow

A label is what a careful person would say is true of the site, judged from the raw evidence
(robots.txt, the page as served, the files named below), never from the checker's output.
Each label carries its evidence: what was fetched and what came back.

Verdicts: `pass`, `fail`, `couldnt-check` (the truth can't be known from outside), or
`unlabelled` (a person can't judge it by hand; left out of the agreement count).

## Essentials

- **1 Agents get in.** `pass`: robots.txt lets ClaudeBot, Claude-User, GPTBot, ChatGPT-User and
  PerplexityBot fetch the home page, and a visit with each of their user agents gets the real page.
  `fail`: robots.txt disallows any of them for the home page, or the home page sends them to
  another domain (a login wall). `couldnt-check`: robots.txt allows them, but visits with their
  user agents are refused or challenged; the real agents may be let in by their address, so we
  can't know.
- **2c Readable without JavaScript.** `pass`: the raw HTML (no scripts run) holds the page's real
  words, however few. `fail`: it is a script shell, the words arrive only when JavaScript runs.
- **6 Says what you do.** `pass`: there is a one-line summary an agent can quote that says what the
  business does: the home page's meta description or og:description, or llms.txt's `>` summary line.
  `fail`: there is none, or the only one says nothing about what they do ("Welcome to our site").
- **3 How pricing works.** `pass`: from the home page or llms.txt, or one obvious pricing link on the
  home page, an agent finds a price figure, or a plain statement of how pricing works (free, quotes
  on request, custom pricing). `fail`: neither.
- **5 A next step.** `pass`: llms.txt or the home page has a contact, booking, demo, trial, sign-up,
  register or email link a person could act on, judged by where it points or by its words ("Try
  Claude"). A donate link is not a next step for a buyer. `fail`: none.

## Better

- **2a llms.txt.** `pass`: /llms.txt is served, not as HTML, and is markdown starting with an H1.
- **2b Markdown on request.** `pass`: GET / with `Accept: text/markdown` returns markdown or plain
  text, not HTML.
- **8 Structured data.** `pass`: the home page or one of its first few same-site links has schema.org
  JSON-LD naming the organisation (Organization or a subtype: Corporation, LocalBusiness,
  NewsMediaOrganization, GovernmentOrganization, and so on) with a name and a url.

## Frontier

- **4 An MCP server that answers.** `pass`: the site advertises an MCP endpoint (in llms.txt, page
  text or /.well-known/mcp.json) that answers `initialize` and lists tools, or answers with the
  MCP spec's sign-in (401 with a Bearer `WWW-Authenticate` challenge). `fail`: none advertised, or
  it doesn't answer. A link to a repository or a static JSON file is not an endpoint.
- **10 In the MCP registry.** Only with an MCP endpoint (else `couldnt-check`): `pass` if
  registry.modelcontextprotocol.io lists that URL.
- **11 No hidden instructions.** `couldnt-check` without an MCP endpoint; otherwise `unlabelled`.
- **12 ARD manifest.** `fail` if /.well-known/ard.json is missing; otherwise `unlabelled` (it needs
  the official tester).
- **9 Agent-traffic report** (our own practice). `couldnt-check` if /.well-known/agent-traffic.json
  is missing; `pass` if it is JSON updated within seven days.

## Amendments after the first labelling (4 Dec 2026)

The first pass showed three places where the rubric itself was unclear. Labels were brought to the
amended wording above, and each change is noted in that label's evidence:
a server behind the MCP spec's sign-in answers (4: pass, 11: couldnt-check); a short page with no
scripts is readable (2c: pass); a link's words count as well as its address (5).
