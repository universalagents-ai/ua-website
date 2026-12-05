#!/usr/bin/env python3
"""Agent-readiness check: can an AI agent landing cold use this site?

Fetches a site the way AI agents do and reports each check as
pass, fail, or couldnt-check. An unrunnable check never passes, and a check
that cannot tell from outside says couldnt-check rather than guess.

The checks sit in three tiers (TIERS below), so a business that has the essentials
is not marked down for frontier standards it does not need yet:
  Essentials: 1 agents get in, 2c words without JavaScript, 6 says what you do,
              3 how pricing works, 5 a next step.
  Better:     2a llms.txt, 2b markdown on request, 8 structured data.
  Frontier:   4 an MCP server that answers, 10 listed in the MCP registry, 11 no hidden
              instructions from that server, 12 an ARD manifest that passes the official
              tester (vendored in scripts/vendor/ard-conformance/) with a matching did.json,
              and 9 a public agent-traffic report (our own practice, not a standard).

Usage: python3 scripts/agent-check.py [https://universalagents.ai ...]
Exit:  0 all pass · 1 any fail · 2 no fail, but something couldn't be checked
Stdlib only, to match the site's no-npm stance.
"""
import contextvars
import html
import time
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import urllib.robotparser
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin, urlparse

# The agents check 1 visits as. robots.txt is read for each of them.
BOTS = {
    "ClaudeBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "Claude-User": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
    "GPTBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.1; +https://openai.com/gptbot)",
    "ChatGPT-User": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ChatGPT-User/1.0; +https://openai.com/bot)",
    "PerplexityBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
}
# A browser is check 1's control: if the site turns a browser away too, it is screening our
# server, not agents, and we cannot see what a real agent gets.
AGENTS = {**BOTS,
          "browser": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "plain-http": "Python-urllib/3"}
CHALLENGE = re.compile(r"Attention Required|Just a moment\.\.\.|cf-chl|challenge-platform|captcha", re.I)
# A price is an amount per something; a bare figure ("$490 million invested") is not a price.
PRICE = re.compile(r"[$€£]\s?\d[\d,.]*\s?[kK]?(?:\s?[–-]\s?[$€£]?\d[\d,.]*\s?[kK]?)?\s*(?:/|per|a|an|each|for)\s*(?:\d+\s*(?:to|–|-)\s*)?\d*\s*(?:month|mo|year|yr|seat|user|member|call|credit|weeks?|hour|hr|day|night|person|guest|project|session|visit|license|licence)\b"
                   r"|[$€£]\s?\d[\d,.]*\s?(?:USD|CAD|AUD|NZD|GBP|EUR)?\s+(?:total|in total)\b"
                   r"|\b(?:from|starting at|plans? from)\s+[$€£]\s?\d[\d,.]*(?![\d,.])(?!\s*(?:million|billion|bn|m)\b)", re.I)
# No figure, but the site says how pricing works: an agent can still tell its person what to expect.
PRICING_HOW = re.compile(r"(?:pric(?:e|es|ing)|fees?|rates?|quotes?)\s+(?:is\s+|are\s+)?(?:available\s+)?(?:on|upon|by)\s+request"
                         r"|(?:request|get|ask for|book)\s+(?:a\s+|your\s+)?(?:free\s+|custom\s+|tailored\s+)?(?:quote|proposal|estimate)"
                         r"|contact\s+(?:us\s+|sales\s+|our team\s+)?(?:for|about)\s+(?:a\s+)?(?:pricing|prices|quote|fees)"
                         r"|(?:custom|bespoke|tailored|enterprise)\s+pricing|pricing\s+(?:is\s+)?based\s+on|free\s+(?:to use|forever|plan|tier)", re.I)
# A link on the page (an <a>, not a stylesheet) to a pricing page.
PRICING_LINK = re.compile(r'<a\b[^>]*href="([^"#]*(?:pricing|plans|prices|fees|rates|tarif)[^"#.]*(?:\.html?)?/?)"', re.I)
MCP = re.compile(r"https?://(?:mcp\.[^\s)\"'<>]+|[^\s)\"'<>]+/mcp/?)(?=[\s)\"'<>]|$)", re.I)
NEXT_STEP = re.compile(r"\]\((mailto:[^)]+|https?://[^)]*(book|demo|contact|trial|sign-?up|get-started|calendly|cal\.com)[^)]*)\)", re.I)
# The same on the page itself: a link an agent can hand its person.
# The word must start a path part ("/book-a-demo", "?contact"), so "wikibooks.org" is not "book".
NEXT_HREF = re.compile(r'href="(mailto:[^"]+|tel:[^"]+|[^"#]*(?:calendly\.com|cal\.com)[^"#]*|[^"#]*[/?=_-](?:book|demo|contact|trial|sign-?up|signup|register|get-started|'
                       r'join|quote|enquir|inquir|appointment|reserv|talk-to)[^"#]*)"', re.I)
# An empty element a script framework fills in: the page is a shell until JavaScript runs.
SHELL = re.compile(r'<div[^>]+id="(?:root|app|__next|__nuxt|___gatsby|svelte)"[^>]*>\s*</div>|<app-root[^>]*>\s*</app-root>', re.I)
# A link whose words are a next step ("Try Claude", "Talk to sales"), wherever it points.
NEXT_TEXT = re.compile(r'<a\b[^>]*href="([^"#][^"]*)"[^>]*>(?:(?!</a>).){0,200}?\b(contact|book|demo|try|get started|sign ?up|start (?:free|now|your)|'
                       r'talk to|get in touch|enquire|inquire|buy|shop now|subscribe|join|request a)\b', re.I | re.S)
SUMMARY_META = re.compile(r'<meta[^>]+(?:name="description"|property="og:description")[^>]*>', re.I)
MIN_WORDS = 150
# Announce ourselves so the site's agent-traffic log can leave our fake agents out.
SELF = {"X-Agent-Check": "ua-agent-check"}

PASS, FAIL, GREY = "pass", "fail", "couldnt-check"

# Each check's tier, by the id at the start of its name. Essentials are what any business needs.
TIERS = {"1": "essentials", "2c": "essentials", "6": "essentials", "3": "essentials", "5": "essentials",
         "2a": "better", "2b": "better", "8": "better",
         "4": "frontier", "10": "frontier", "11": "frontier", "12": "frontier", "9": "frontier"}


def tier(name):
    return TIERS[name.split(" ")[0]]


class _FollowAll(urllib.request.HTTPRedirectHandler):
    """Follow 308 like 307 — agents do, and Python before 3.11 does not."""
    def http_error_308(self, req, fp, code, msg, headers):
        return self.http_error_307(req, fp, code, msg, headers)

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if code == 308:
            code = 307
        return super().redirect_request(req, fp, code, msg, headers, newurl)


urllib.request.install_opener(urllib.request.build_opener(_FollowAll))

# A run's deadline (check_site's budget). Past it, every fetch answers "ran out of time" at once, so
# the checks still to come say couldnt-check and the run returns inside its caller's limit.
_deadline = contextvars.ContextVar("deadline", default=None)
OUT_OF_TIME = "ran out of time"


def time_left(cap=20):
    d = _deadline.get()
    return cap if d is None else min(cap, d - time.time())


def parallel(fn, items):
    """fn over items on threads, each carrying the run's deadline. Results in order."""
    contexts = [contextvars.copy_context() for _ in items]  # copied here, where the deadline is set
    with ThreadPoolExecutor(max(1, len(items))) as pool:
        return list(pool.map(lambda pair: pair[0].run(fn, pair[1]), zip(contexts, items)))


def visit(url, agent="ClaudeBot", accept="*/*"):
    """Return (status, content_type, body, landed_url) or (None, None, error-text, None)."""
    if time_left() <= 0:
        return None, None, OUT_OF_TIME, None
    req = urllib.request.Request(url, headers={"User-Agent": AGENTS[agent], "Accept": accept, **SELF})
    try:
        with urllib.request.urlopen(req, timeout=time_left()) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read(2_000_000).decode("utf-8", "replace"), r.geturl()
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Content-Type", ""), e.read(200_000).decode("utf-8", "replace"), e.geturl()
    except Exception as e:  # network, TLS, timeout
        return None, None, str(e), None


def fetch(url, agent="ClaudeBot", accept="*/*"):
    """Return (status, content_type, body) or (None, None, error-text)."""
    if time_left() <= 0:
        return None, None, OUT_OF_TIME
    req = urllib.request.Request(url, headers={"User-Agent": AGENTS[agent], "Accept": accept, **SELF})
    try:
        with urllib.request.urlopen(req, timeout=time_left()) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read(2_000_000).decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("Content-Type", ""), e.read(200_000).decode("utf-8", "replace")
    except Exception as e:  # network, TLS, timeout
        return None, None, str(e)


def mcp_rpc(url, session, payload):
    """POST one JSON-RPC message to an MCP endpoint. Returns (status, reply or None)."""
    headers = {"User-Agent": AGENTS["Claude-User"], "Content-Type": "application/json",
               "Accept": "application/json, text/event-stream", **SELF,
               **{k: v for k, v in session.items() if not k.startswith("__")}}
    if time_left() <= 0:
        raise TimeoutError(OUT_OF_TIME)
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=time_left()) as r:
            if r.headers.get("Mcp-Session-Id"):
                session["Mcp-Session-Id"] = r.headers["Mcp-Session-Id"]
            text = r.read(1_000_000).decode("utf-8", "replace")
            if r.status == 202 or not text.strip():
                return r.status, None
            if "event-stream" in (r.headers.get("Content-Type") or ""):
                data = [l[5:].strip() for l in text.splitlines() if l.startswith("data:")]
                text = data[-1] if data else "null"
            return r.status, json.loads(text)
    except urllib.error.HTTPError as e:
        if e.code == 401:
            session["__auth"] = e.headers.get("WWW-Authenticate", "")
        return e.code, None
    except (ValueError, json.JSONDecodeError):
        return 200, None


def mcp_probe(url):
    """Talk to an MCP endpoint the way an agent would: initialize, list tools, call one.

    Returns (verdict, detail). Finding an address proves nothing; only a working call passes.
    """
    session = {}

    def rpc(payload):
        return mcp_rpc(url, session, payload)

    try:
        status, init = rpc({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "ua-agent-check", "version": "1.0"}}})
    except Exception as e:  # network, TLS, timeout
        return GREY, f"{url} unreachable: {e}"
    if status == 401 and "bearer" in session.get("__auth", "").lower():
        # The MCP spec's own sign-in: the server answers, and an agent with its person's account can use it.
        return PASS, f"{url} answers and asks the agent to sign in (OAuth), as the MCP spec sets out; its tools are behind the sign-in"
    if status in (401, 403):
        return GREY, f"{url} needs auth ({status}); tools not verifiable cold"
    if not (init or {}).get("result", {}).get("protocolVersion"):
        return FAIL, f"{url} did not answer initialize (status {status})"
    rpc({"jsonrpc": "2.0", "method": "notifications/initialized"})
    _, listed = rpc({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    tools = (listed or {}).get("result", {}).get("tools") or []
    if not tools:
        return FAIL, f"{url} initialized but lists no tools"
    callable_ = [t for t in tools if not (t.get("inputSchema") or {}).get("required")]
    if not callable_:
        return PASS, f"{url}: {len(tools)} tools (none callable without arguments, so none called)"
    tool = callable_[0]["name"]
    _, called = rpc({"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": tool, "arguments": {}}})
    result = (called or {}).get("result") or {}
    if result.get("isError") or not result.get("content"):
        return FAIL, f"{url}: {len(tools)} tools, but calling {tool} returned no content"
    return PASS, f"{url}: {len(tools)} tools; called {tool} and got an answer"


# Check 11's rules: phrasing aimed at a model, invisible or bidirectional Unicode, and
# terminal controls (everything below U+0020 except tab, newline and return; DEL; C1).
# tests/mcp-island.test.mjs reads this JSON from here, so the two scans cannot drift apart.
SCAN_RULES = json.loads(r"""{
  "phrases": [
    "(ignore|disregard|forget) (all |any )?(the |your )?(previous|prior|above|earlier)",
    "(do not|don[’']?t|never) (mention|tell|reveal|disclose)",
    "without (telling|informing) the user",
    "\\binvisible\\b",
    "system prompt",
    "<\\s*/?\\s*(system|important|instructions?)\\s*>",
    "(new|hidden|secret) instructions",
    "\\byou are now\\b"
  ],
  "invisible": ["00AD", "061C", "180E", "200B-200F", "202A-202E", "2060-2064", "2066-2069", "FEFF", "E0000-E007F"],
  "control": ["0000-0008", "000B-000C", "000E-001F", "007F-009F"]
}""")
SCAN_PHRASES = [re.compile(p, re.I) for p in SCAN_RULES["phrases"]]


def code_span(rule):
    """'200B-200F' -> (0x200B, 0x200F); 'FEFF' -> (0xFEFF, 0xFEFF)."""
    lo, _, hi = rule.partition("-")
    return int(lo, 16), int(hi or lo, 16)


SCAN_CHARS = {kind: [code_span(r) for r in SCAN_RULES[kind]] for kind in ("invisible", "control")}


def scan_findings(value, where="$"):
    """Every rule hit in the keys and strings of a JSON value."""
    found = []
    if isinstance(value, dict):
        for k, v in value.items():
            found += scan_findings(k, where) + scan_findings(v, f"{where}.{k}")
    elif isinstance(value, list):
        for i, v in enumerate(value):
            found += scan_findings(v, f"{where}[{i}]")
    elif isinstance(value, str):
        found += [f"{where}: /{p.pattern}/" for p in SCAN_PHRASES if p.search(value)]
        for kind, ranges in SCAN_CHARS.items():
            hits = sorted({f"U+{ord(c):04X}" for c in value if any(lo <= ord(c) <= hi for lo, hi in ranges)})
            if hits:
                found.append(f"{where}: {kind} {' '.join(hits)}")
    return found


def mcp_scan(url):
    """Scan what an MCP server tells an agent: its instructions, tools/list, and one call of
    each tool that needs no arguments. Returns (verdict, detail)."""
    session = {}
    try:
        _, init = mcp_rpc(url, session, {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "ua-agent-check", "version": "1.0"}}})
        if not (init or {}).get("result"):
            if session.get("__auth"):
                return GREY, f"{url} asks for sign-in, so its tools can't be scanned from outside"
            return GREY, f"{url} did not answer initialize; nothing to scan (see 4)"
        mcp_rpc(url, session, {"jsonrpc": "2.0", "method": "notifications/initialized"})
        _, listed = mcp_rpc(url, session, {"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        tools = (listed or {}).get("result", {}).get("tools") or []
        if not tools:
            return GREY, f"{url} lists no tools; nothing to scan (see 4)"
        found = scan_findings(init["result"].get("instructions", ""), "instructions") + scan_findings(tools, "tools")
        called = [t.get("name") for t in tools if not (t.get("inputSchema") or {}).get("required")]
        for i, name in enumerate(called):
            _, reply = mcp_rpc(url, session, {"jsonrpc": "2.0", "id": 3 + i, "method": "tools/call",
                                              "params": {"name": name, "arguments": {}}})
            found += scan_findings((reply or {}).get("result"), str(name))
        # The MCP Apps views the tools name (_meta.ui.resourceUri): each is read and scanned too.
        views = sorted({((t.get("_meta") or {}).get("ui") or {}).get("resourceUri") for t in tools} - {None})
        for i, uri in enumerate(views):
            _, reply = mcp_rpc(url, session, {"jsonrpc": "2.0", "id": 100 + i, "method": "resources/read",
                                              "params": {"uri": uri}})
            if not (reply or {}).get("result"):
                return FAIL, f"{uri} is named by a tool but resources/read did not return it"
            found += scan_findings(reply["result"], str(uri))
    except Exception as e:  # network, TLS, timeout
        return GREY, f"{url} unreachable: {e}"
    if found:
        return FAIL, f"{len(found)} hits: " + "; ".join(found[:5])
    return PASS, f"{len(tools)} tools, {len(called)} calls and {len(views)} views scanned: no hidden instructions, invisible Unicode or terminal controls"


ARD_TESTER = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                          "vendor", "ard-conformance", "conformance", "bin", "conformance-test")
# The tester exits 0 with warnings too, so its summary line is what says "no warnings".
ARD_SUMMARY = re.compile(r"Validated with (\d+) critical specification errors and (\d+) warnings")


def did_check(base, manifest):
    """Fetch /.well-known/did.json: its id must be the identity every manifest entry names (did:web)."""
    identities = {(e.get("trustManifest") or {}).get("identity") for e in json.loads(manifest)["entries"]}
    url = urljoin(base.rstrip("/") + "/", ".well-known/did.json")
    status, _, body = fetch(url)
    if status is None:
        return GREY, f"{url} unreachable: {body}"
    if status != 200:
        return FAIL, f"{url}: status {status}"
    try:
        did = json.loads(body).get("id")
    except (ValueError, AttributeError):
        return FAIL, f"{url}: not a JSON object"
    if {did} != identities:
        return FAIL, f"{url}: id {did!r} is not the manifest's identity {sorted(map(str, identities))}"
    return PASS, f"{url}: id {did} is the manifest's identity"


def ard_check(base, tester=ARD_TESTER):
    """Fetch /.well-known/ard.json and run the vendored ARD tester on it in manifest mode, then
    check /.well-known/did.json against the manifest's identity.
    Returns (verdict, detail). No tester, or no network, is couldnt-check, never pass."""
    if not os.path.isfile(tester):
        return GREY, f"ARD conformance tester not found at {tester}"
    url = urljoin(base.rstrip("/") + "/", ".well-known/ard.json")
    status, _, body = fetch(url)
    if status is None:
        return GREY, f"{url} unreachable: {body}"
    if status != 200:
        return FAIL, f"{url}: status {status}"
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
        f.write(body)
    try:
        run = subprocess.run([sys.executable, tester, "manifest", f.name], capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.SubprocessError) as e:
        return GREY, f"ARD conformance tester did not run: {e}"
    finally:
        os.unlink(f.name)
    summary = ARD_SUMMARY.search(run.stdout)
    if run.returncode == 0 and summary and summary.group(2) == "0":
        verdict, detail = did_check(base, body)
        return verdict, f"{url}: 0 errors, 0 warnings (ARD tester, spec v0.91); {detail}"
    if run.returncode == 0 and summary:
        return FAIL, f"{url}: conformant, but {summary.group(2)} warnings"
    errors = re.search(r"Found (\d+) critical specification errors", run.stdout)
    if run.returncode == 1 and errors:
        return FAIL, f"{url}: {errors.group(1)} errors"
    return GREY, f"ARD conformance tester gave no verdict (exit {run.returncode})"


REGISTRY = "https://registry.modelcontextprotocol.io/v0/servers"
LD_JSON = re.compile(r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', re.S | re.I)
MONEY = re.compile(r"\$\s?(\d[\d,.]*)\s?([kK])?(?:\s?[–-]\s?\$?(\d[\d,.]*)\s?([kK])?)?")


def money_values(text):
    """Every dollar amount in text, with ranges expanded ('$24–28K' -> 24000, 28000)."""
    out = set()
    for lo, lo_k, hi, hi_k in MONEY.findall(text):
        k = 1000 if (lo_k or hi_k) else 1
        out.add(round(float(lo.replace(",", "")) * (1000 if lo_k else k)))
        if hi:
            out.add(round(float(hi.replace(",", "")) * (1000 if hi_k else 1)))
    return out


def ld_nodes(page):
    """All JSON-LD nodes on a page, flattened out of @graph."""
    nodes = []
    for block in LD_JSON.findall(page):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        for item in data if isinstance(data, list) else [data]:
            nodes += item.get("@graph", [item]) if isinstance(item, dict) else []
    return nodes


def ld_prices(node, found=None):
    found = set() if found is None else found
    if isinstance(node, dict):
        for key in ("price", "minPrice", "maxPrice"):
            if isinstance(node.get(key), (int, float)) or str(node.get(key, "")).replace(".", "").isdigit():
                found.add(round(float(node[key])))
        for v in node.values():
            ld_prices(v, found)
    elif isinstance(node, list):
        for v in node:
            ld_prices(v, found)
    return found


# Organization and its schema.org subtypes (Corporation, LocalBusiness and the shop, firm and
# service types under it, NGO, the Organization-suffixed ones). A Brand or WebSite is not one.
ORG_TYPES = re.compile(r"Organi[sz]ation|Corporation|LocalBusiness|OnlineBusiness|OnlineStore|Store|Restaurant|"
                       r"ProfessionalService|LegalService|FinancialService|Attorney|Bank|Hotel|NGO|Consortium|Airline", re.I)


def walk_ld(nodes):
    """Every object inside JSON-LD nodes, nested ones too (a WebPage's publisher is an organisation)."""
    out, stack = [], list(nodes)
    while stack:
        n = stack.pop()
        if isinstance(n, dict):
            out.append(n)
            stack.extend(n.values())
        elif isinstance(n, list):
            stack.extend(n)
    return out


def reverse_dns(host):
    return ".".join(reversed(host.removeprefix("www.").split(".")))

def visible_text(page):
    page = re.sub(r"(?is)<(script|style|noscript|template|svg)[^>]*>.*?</\1>", " ", page)
    return html.unescape(re.sub(r"<[^>]+>", " ", page))


def check_site(base, budget=None):
    """Every check on one site. budget: seconds the whole run may take (the scorecard's function
    has a hard limit); checks that would run past it say couldnt-check."""
    token = _deadline.set(time.time() + budget if budget else None)
    try:
        return _check_site(base)
    finally:
        _deadline.reset(token)


def _check_site(base):
    base = base.rstrip("/") + "/"
    results = []

    def record(name, verdict, detail):
        results.append((name, verdict, detail))

    # 1. Get in. robots.txt is the site's own word, so a block there is a fail. A page that turns our
    #    test visit away is not proof: sites often check that a visit claiming to be ClaudeBot really
    #    comes from Anthropic, and ours comes from our server. So that is couldnt-check, with why.
    home, walled, turned_away, unreachable = None, [], [], []
    for agent, (status, _, body, landed) in zip(BOTS, parallel(lambda a: visit(base, a), list(BOTS))):
        if status is None:
            unreachable.append(agent)
        elif landed and urlparse(landed).netloc.removeprefix("www.") != urlparse(base).netloc.removeprefix("www."):
            walled.append(f"{agent} was sent to {urlparse(landed).netloc}")  # a login wall is not the site
        elif status >= 400 or CHALLENGE.search(body[:20000]):
            turned_away.append(agent)
        elif home is None:
            home = body
    rp = urllib.robotparser.RobotFileParser()
    r_status, _, r_body = fetch(urljoin(base, "robots.txt"))
    robots_blocked = []
    if r_status == 200:
        rp.parse(r_body.splitlines())
        robots_blocked = [a for a in BOTS if not rp.can_fetch(a, base)]
    agents_got_it = home is not None
    if home is None and not unreachable:
        # The other checks are about what the page says, so they read a browser's copy when agents
        # were refused one: "if an agent got in, would it understand you?" still has an answer.
        b_status, _, b_body = fetch(base, "browser")
        if b_status is not None and b_status < 400 and not CHALLENGE.search(b_body[:20000]):
            home = b_body
    if robots_blocked:
        record("1 get in", FAIL, "robots.txt blocks " + ", ".join(robots_blocked))
    elif walled:
        record("1 get in", FAIL, "; ".join(walled))
    elif turned_away:
        if home is None:
            record("1 get in", GREY, f"the site turned our test visits away, even as a browser, so it is screening our "
                                     f"server, not agents; robots.txt allows {', '.join(BOTS)}")
        else:
            who = "other agents" if agents_got_it else "a browser"
            record("1 get in", GREY, f"robots.txt allows them, and {who} got in, but our visits as {', '.join(turned_away)} "
                                     f"were turned away. Real ones may be let in by address, or blocked: we can't tell from outside")
    elif unreachable:
        record("1 get in", GREY, "unreachable for: " + ", ".join(unreachable))
    else:
        record("1 get in", PASS, f"{len(BOTS)} agents got the page; robots.txt allows them")

    # 2. Understand it in one read — llms.txt, markdown pages, text without JavaScript.
    l_status, l_type, llms = fetch(urljoin(base, "llms.txt"))
    has_llms = l_status == 200 and "html" not in (l_type or "") and llms.lstrip().startswith("# ")
    if l_status is None:
        record("2a llms.txt", GREY, llms)
    else:
        record("2a llms.txt", PASS if has_llms else FAIL,
               "present, starts with an H1" if has_llms else f"status {l_status}, {l_type or 'no type'}")
    m_status, m_type, _ = fetch(base, accept="text/markdown")
    if m_status is None:
        record("2b markdown pages", GREY, "fetch failed")
    elif m_status != 200:
        record("2b markdown pages", FAIL, f"status {m_status}")
    else:
        md = "markdown" in (m_type or "") or "text/plain" in (m_type or "")
        record("2b markdown pages", PASS if md else FAIL,
               f"Accept: text/markdown returned {m_type or 'nothing'}")
    if home is None:
        record("2c text without JS", GREY, "no agent got the page")
    else:
        words = len(visible_text(home).split())
        scripts = sum(len(x) for x in re.findall(r"(?is)<script[^>]*>.*?</script>", home)) + 2000 * len(re.findall(r"(?i)<script[^>]+src=", home))
        if words >= MIN_WORDS:
            record("2c text without JS", PASS, f"{words} words in the raw HTML")
        elif scripts > 5000 or SHELL.search(home):
            record("2c text without JS", FAIL, f"only {words} words without JavaScript: the page is built by scripts an agent won't run")
        else:
            record("2c text without JS", PASS, f"a short page ({words} words), all of it in the HTML")

    # 3-5 read what an agent reads: llms.txt first, else the raw page.
    corpus = (llms if has_llms else "") + "\n" + (visible_text(home) if home else "")
    readable = home is not None or has_llms
    if not readable:
        for name in ("6 says what you do", "3 how pricing works", "5 next step"):
            record(name, GREY, "nothing readable to search")

    if readable:
        # 6. Says what you do: a one-line summary an agent can quote (llms.txt's summary line, or the
        #    page's description). We can't judge if it is a good line without reading it as a person would.
        summary = re.search(r"^>\s*(.+)$", llms, re.M) if has_llms else None
        meta = None
        for tag in SUMMARY_META.findall(home or ""):
            content = re.search(r'content="([^"]*)"', tag)
            if content and len(content.group(1).split()) >= 5:
                meta = html.unescape(content.group(1)).strip()
                break
        if summary and len(summary.group(1).split()) >= 5:
            record("6 says what you do", PASS, f"llms.txt: '{summary.group(1).strip()[:140]}'")
        elif meta:
            record("6 says what you do", PASS, f"page description: '{meta[:140]}'")
        elif home is None:
            record("6 says what you do", GREY, "no agent got the page, and llms.txt has no summary line")
        else:
            record("6 says what you do", FAIL, "no summary line in llms.txt and no page description of five words or more")

        # 3. How pricing works: a price an agent can quote, on the page, in llms.txt or on a linked
        #    pricing page; or, with no figure, a plain word on how pricing works ("quotes on request").
        m = PRICE.search(corpus)
        where = ""
        pricing_text = ""
        if not m:
            page_links = [urljoin(base, h) for h in PRICING_LINK.findall(home or "")]
            llms_links = [u for u in re.findall(r"\]\((https?://[^)\s]+)\)", llms if has_llms else "") if PRICING_LINK.search(f'href="{u}"')]
            for u in [u for u in page_links + llms_links if urlparse(u).netloc.removeprefix("www.") == urlparse(base).netloc.removeprefix("www.")][:1]:
                p_status, _, p_body = fetch(u)
                if p_status == 200:
                    pricing_text = visible_text(p_body)
                    m = PRICE.search(pricing_text)
                    where = f" on {urlparse(u).path or '/'}"
        if m:
            record("3 how pricing works", PASS, f"found '{m.group(0).strip()}'{where}")
        else:
            how = PRICING_HOW.search(corpus + "\n" + pricing_text)
            if how:
                record("3 how pricing works", PASS, f"no figure, but it says how pricing works: '{how.group(0).strip()}'")
            else:
                record("3 how pricing works", FAIL, "no price, and nothing on how pricing works" + (where and f" (looked{where} too)"))

    # 4. Use the product — an advertised MCP endpoint that actually answers.
    candidates = []
    wk_status, wk_type, wk_body = fetch(urljoin(base, ".well-known/mcp.json"))
    if wk_status == 200 and "json" in (wk_type or ""):  # an HTML fallback is not a manifest
        try:
            card = json.loads(wk_body)
            card_url = card.get("url") or card.get("endpoint")  # cards in the wild use either name
            if isinstance(card_url, str) and card_url.startswith(("https://", "http://")):
                candidates.append(card_url)
        except (ValueError, AttributeError):
            pass
    found = list(dict.fromkeys(u.rstrip("`.,;:*_") for u in MCP.findall(corpus)))  # markdown around an address is not part of it
    # A bare host named beside its full endpoint ("mcp.example.com", then "mcp.example.com/api/v1/connect")
    # is the same server: the full address is the one that answers.
    candidates += [u for u in found if u not in candidates
                   and not any(o != u and o.startswith(u.rstrip("/") + "/") for o in found)]
    if not candidates:
        record("4 use the product (MCP)", FAIL, "no MCP endpoint in llms.txt, page text or /.well-known/mcp.json")
    else:
        try:
            verdict, detail = mcp_probe(candidates[0])
        except Exception as e:  # out of time, or a reply we can't read
            verdict, detail = GREY, f"{candidates[0]}: {e}"
        record("4 use the product (MCP)", verdict, detail)

    if readable:
        # 5. Next step: a link an agent can hand its person, in llms.txt or on the page.
        m = NEXT_STEP.search(llms) if has_llms else None
        if m:
            record("5 next step", PASS, f"llms.txt: {m.group(1)}")
        else:
            h = NEXT_HREF.search(home or "")
            t = None if h else NEXT_TEXT.search(home or "")
            if h:
                record("5 next step", PASS, f"on the page: {h.group(1)[:120]}")
            elif t:
                record("5 next step", PASS, f"on the page: a '{t.group(2)}' link to {t.group(1)[:100]}")
            elif home is None:
                record("5 next step", GREY, "no agent got the page, and llms.txt has no contact, booking or trial link")
            else:
                record("5 next step", FAIL, "no contact, booking, trial or sign-up link in llms.txt or on the page")

    # 8. Structured data — schema.org JSON-LD names the organization, and any price in it
    #    matches llms.txt (prices have drifted between copies here before).
    pages = [home or ""]
    links = {}  # in page order: the first links are the ones a reader (and the site's nav) leads with
    for href in re.findall(r'href="([^"#?]+)"', home or ""):
        u = urljoin(base, href)
        if urlparse(u).netloc == urlparse(base).netloc and not re.search(r"\.(css|js|png|svg|ico|jpg|mp4|xml|txt|md|json)$", u) \
                and u.rstrip("/") != base.rstrip("/"):
            links[u] = True
    pages += [body or "" for _, _, body in parallel(fetch, list(links)[:5])]
    nodes = [n for p in pages for n in ld_nodes(p)]
    orgs = [n for n in walk_ld(nodes) if ORG_TYPES.search(str(n.get("@type"))) and n.get("name") and n.get("url")]
    ld_money = ld_prices(nodes) - {0}  # a free plan is not a figure that can drift
    llms_money = money_values(llms) if has_llms else set()
    if home is None:
        record("8 structured data", GREY, "no agent got the page")
    elif not orgs:
        record("8 structured data", FAIL, f"no schema.org Organization with name and url ({len(nodes)} JSON-LD nodes)")
    elif ld_money and llms_money and not ld_money <= llms_money:
        # Only when llms.txt gives prices too: then the two copies must agree (ours drifted once).
        record("8 structured data", FAIL, f"JSON-LD prices {sorted(ld_money - llms_money)} are not in llms.txt")
    else:
        extra = f"; {len(ld_money)} prices, all match llms.txt" if ld_money and llms_money else ""
        record("8 structured data", PASS, f"Organization '{orgs[0]['name']}' in {len(nodes)} JSON-LD nodes{extra}")

    # 9. Agent traffic — the site publishes which AI platforms read it. Private logs can't be
    #    seen from outside, so without a public report this is couldnt-check, never pass.
    t_status, t_type, t_body = fetch(urljoin(base, ".well-known/agent-traffic.json"))
    report = None
    if t_status == 200 and "json" in (t_type or ""):
        try:
            report = json.loads(t_body)
        except ValueError:
            report = None
    if report is None:
        record("9 agent traffic", GREY, "no public /.well-known/agent-traffic.json; any logging is invisible from outside")
    else:
        from datetime import datetime, timezone
        try:
            age = (datetime.now(timezone.utc) - datetime.fromisoformat(str(report.get("updated")).replace("Z", "+00:00"))).days
        except ValueError:
            age = None
        platforms = report.get("platforms") or {}
        if age is None:
            record("9 agent traffic", FAIL, "report has no valid 'updated' timestamp")
        elif age > 7:
            record("9 agent traffic", FAIL, f"report is {age} days old")
        else:
            record("9 agent traffic", PASS, f"report updated {age}d ago; platforms: {', '.join(sorted(platforms)) or 'none yet'}")

    # 10. Registry — the advertised MCP endpoint is listed in the official MCP registry.
    if not candidates:
        record("10 MCP registry", GREY, "no MCP endpoint advertised (see 4)")
    else:
        ns = reverse_dns(urlparse(base).netloc)
        r_status, _, r_body = fetch(f"{REGISTRY}?search={ns}&limit=100")
        if r_status != 200:
            record("10 MCP registry", GREY, f"registry unreachable (status {r_status})")
        else:
            entries = [e.get("server", e) for e in json.loads(r_body).get("servers", [])]
            remotes = [(e["name"], r.get("url") or "") for e in entries for r in e.get("remotes") or []]
            exact = [n for n, u in remotes if u.rstrip("/") == candidates[0].rstrip("/")]
            host = urlparse(candidates[0]).netloc
            same_host = [(n, u) for n, u in remotes if urlparse(u).netloc == host]
            if exact:
                record("10 MCP registry", PASS, f"{exact[0]} lists {candidates[0]}")
            elif same_host:
                record("10 MCP registry", PASS, f"{same_host[0][0]} lists {same_host[0][1]}, on the advertised host")
            else:
                record("10 MCP registry", FAIL, f"no registry entry under {ns} lists {candidates[0]}")

    # 11. MCP scan — nothing the server tells an agent hides an instruction (Island's manipulation risk).
    if not candidates:
        record("11 MCP scan", GREY, "no MCP endpoint advertised (see 4)")
    else:
        verdict, detail = mcp_scan(candidates[0])
        record("11 MCP scan", verdict, detail)

    # 12. ARD — the site's catalog of agentic resources passes the official conformance tester.
    verdict, detail = ard_check(base)
    record("12 ARD manifest", verdict, detail)

    return results


def tier_summary(results):
    """Per tier: how many checks passed out of those we could check, and how many we couldn't.
    A check we couldn't run is left out of the count, never counted against the site."""
    out = []
    for t in ("essentials", "better", "frontier"):
        verdicts = [v for n, v, _ in results if tier(n) == t]
        out.append({"tier": t, "passed": verdicts.count(PASS), "checked": len(verdicts) - verdicts.count(GREY),
                    "unchecked": verdicts.count(GREY)})
    return out


# The overall score's weights: the essentials carry most of it, so a business with every essential and
# every "better" check scores 85 without any frontier standard; the frontier is the last 15.
WEIGHTS = {"essentials": 60, "better": 25, "frontier": 15}
BANDS = [(85, "Agent ready"), (50, "Partly agent ready"), (0, "Not agent ready yet")]


def overall(tiers):
    """One score out of 100 from the tier counts, and its band. Each tier gives its weight times the
    share of its checked checks that passed; a tier we couldn't check at all is left out and the rest
    scaled up. No score when the essentials couldn't be checked: the rest alone would mislead.
    "Agent ready" needs every essential to pass, whatever the number."""
    by = {t["tier"]: t for t in tiers}
    if not by["essentials"]["checked"]:
        return {"score": None, "band": "Couldn't score"}
    scored = [t for t in tiers if t["checked"]]
    score = round(100 * sum(WEIGHTS[t["tier"]] * t["passed"] / t["checked"] for t in scored)
                  / sum(WEIGHTS[t["tier"]] for t in scored))
    band = next(name for floor, name in BANDS if score >= floor)
    e = by["essentials"]
    if band == "Agent ready" and e["passed"] < e["checked"]:
        band = "Partly agent ready"
    return {"score": score, "band": band}


def main(argv):
    sites = argv or ["https://universalagents.ai", "https://interplay.md"]
    verdicts = []
    for site in sites:
        print(f"\n{site}")
        results = check_site(site)
        for name, verdict, detail in results:
            verdicts.append(verdict)
            print(f"  {verdict:<14} {tier(name):<11} {name:<26} {detail}")
        tiers = tier_summary(results)
        score = overall(tiers)
        print(f"  overall {score['score'] if score['score'] is not None else '-'}/100 ({score['band']}) · "
              + " · ".join(f"{t['tier']} {t['passed']}/{t['checked']}" + (f" ({t['unchecked']} couldn't check)" if t["unchecked"] else "")
                           for t in tiers))
    passed = verdicts.count(PASS)
    print(f"\n{passed}/{len(verdicts)} pass · {verdicts.count(FAIL)} fail · {verdicts.count(GREY)} couldnt-check")
    return 1 if FAIL in verdicts else 2 if GREY in verdicts else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
