"""POST /api/scorecard {"url": "https://example.com"}: runs scripts/agent-check.py against a site and
returns its checks as JSON. No model, no storage: the address is fetched and forgotten.

The address comes from a stranger, so the server must never be steered at itself: every connection,
redirects included, resolves through a guard that refuses any address that is not on the public
internet (loopback, private ranges, link-local and cloud metadata). The guard wraps getaddrinfo,
and the connection uses the very addresses it checked, so a name cannot change between check and use.
"""
import importlib.util
import ipaddress
import json
import os
import socket
import time
import urllib.request
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("agent_check", os.path.join(HERE, "..", "scripts", "agent-check.py"))
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)

PER_FETCH = 8  # seconds; the check's own 20 is for a person at a terminal, not a page waiting
BUDGET = 45  # seconds for the whole run: under the function's 60 (vercel.json), with room to reply
MAX_BODY = 2_000

_resolve = socket.getaddrinfo


def public_only(host, *args, **kwargs):
    answers = _resolve(host, *args, **kwargs)
    for *_, sockaddr in answers:
        if not ipaddress.ip_address(sockaddr[0].split("%")[0]).is_global:
            raise socket.gaierror(f"{host} is not on the public internet")
    return answers


socket.getaddrinfo = public_only

_urlopen = urllib.request.urlopen
urllib.request.urlopen = lambda req, timeout=PER_FETCH, **kw: _urlopen(req, timeout=min(timeout, PER_FETCH), **kw)

# Check 12 runs the vendored ARD tester as a separate process, outside this guard. That is safe because
# the check fetches the manifest itself (guarded) and hands the tester a local file: manifest mode on a
# file makes no network call (scripts/vendor/ard-conformance/conformance/bin/conformance-test, main()).


def site_from(raw):
    raw = (raw or "").strip()
    if not raw or len(raw) > 200:
        return None
    if "://" not in raw:
        raw = "https://" + raw
    u = urlparse(raw)
    if u.scheme not in ("http", "https") or not u.hostname or u.username or u.password or u.port not in (None, 80, 443):
        return None
    if "." not in u.hostname:
        return None
    return f"{u.scheme}://{u.hostname}/"


class handler(BaseHTTPRequestHandler):
    def reply(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
            raw = json.loads(self.rfile.read(min(length, MAX_BODY)) or b"{}").get("url") if length <= MAX_BODY else None
        except (ValueError, AttributeError):
            raw = None
        site = site_from(raw)
        if not site:
            return self.reply(400, {"error": "Enter a website address, like example.com."})
        try:
            public_only(urlparse(site).hostname, 443)
        except OSError:
            return self.reply(422, {"error": "We can't reach that address on the public internet."})
        started = time.time()
        try:
            results = check.check_site(site, budget=BUDGET)
        except Exception as e:  # a check that breaks on an odd site must not take the page down
            print(json.dumps({"evt": "scorecard-error", "error": type(e).__name__}))
            return self.reply(502, {"error": "The check stopped partway on that site. Try again, or try another address."})
        tiers = check.tier_summary(results)
        rows = [{"name": n, "tier": check.tier(n), "verdict": v, "detail": d} for n, v, d in results]
        print(json.dumps({"evt": "scorecard", "checks": len(rows), "ms": int((time.time() - started) * 1000)}))
        return self.reply(200, {
            "site": site,
            "results": rows,
            "tiers": tiers,
            "overall": check.overall(tiers),
        })

    def do_GET(self):
        self.reply(405, {"error": "POST {\"url\": \"example.com\"}"})
