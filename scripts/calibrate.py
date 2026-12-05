#!/usr/bin/env python3
"""Calibration: how often the agent-readiness checker agrees with a person who checked by hand.

  python3 scripts/calibrate.py run [out.json]     run the checker on tests/calibration/sites.txt
  python3 scripts/calibrate.py compare run.json   compare a run with tests/calibration/labels/*.json

A run can also come from the deployed scorecard (one POST /api/scorecard per site, saved in the
same shape), since that is where visitors' checks run from.

Agreement counts only the checks a person labelled pass or fail and the checker answered pass or
fail. "Couldn't check" is reported on its own: it is never a pass, and never counted as right or wrong.
"""
import importlib.util
import json
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
CAL = os.path.join(ROOT, "tests", "calibration")
spec = importlib.util.spec_from_file_location("agent_check", os.path.join(ROOT, "scripts", "agent-check.py"))
check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check)

# The same cap as the scorecard (api/scorecard.py): a calibration measures what visitors get.
_urlopen = urllib.request.urlopen
urllib.request.urlopen = lambda req, timeout=8, **kw: _urlopen(req, timeout=min(timeout, 8), **kw)

ORDER = ["1", "2c", "6", "3", "5", "2a", "2b", "8", "4", "10", "11", "12", "9"]


def sites():
    with open(os.path.join(CAL, "sites.txt")) as f:
        return [l.split("#")[0].strip() for l in f if l.split("#")[0].strip()]


def run(out):
    def one(site):
        started = time.time()
        try:
            out = {n.split(" ")[0]: {"verdict": v, "detail": d} for n, v, d in check.check_site(site, budget=45)}
        except Exception as e:  # one broken site must not stop the run
            out = {"error": f"{type(e).__name__}: {e}"}
        print(f"  {site}: {time.time() - started:.0f}s", flush=True)
        return site, out
    with ThreadPoolExecutor(10) as pool:
        results = dict(pool.map(one, sites()))
    with open(out, "w") as f:
        json.dump({"ran": date.today().isoformat(), "from": "local", "sites": results}, f, indent=1)
    print(f"wrote {out}")


def labels():
    merged = {}
    folder = os.path.join(CAL, "labels")
    for name in sorted(os.listdir(folder)):
        if name.endswith(".json"):
            with open(os.path.join(folder, name)) as f:
                merged.update(json.load(f)["sites"])
    return merged


def compare(run_path):
    with open(run_path) as f:
        got = json.load(f)["sites"]
    truth = labels()
    per = {c: {"agree": 0, "disagree": 0, "grey": 0} for c in ORDER}
    wrong = []
    missed = 0  # a person could tell pass or fail, but the checker said couldn't check
    for site, checks in truth.items():
        for c in ORDER:
            want = (checks.get(c) or {}).get("verdict")
            have = (got.get(site, {}).get(c) or {}).get("verdict")
            if want not in ("pass", "fail", "couldnt-check") or have is None:
                continue
            if have == "couldnt-check":
                per[c]["grey"] += 1
                missed += want in ("pass", "fail")
            elif want == "couldnt-check":
                continue  # the person couldn't know either; neither right nor wrong
            elif have == want:
                per[c]["agree"] += 1
            else:
                per[c]["disagree"] += 1
                wrong.append((site, c, want, have, checks[c].get("evidence", ""), got[site][c].get("detail", "")))
    agree = sum(p["agree"] for p in per.values())
    total = agree + sum(p["disagree"] for p in per.values())
    print(f"{agree} of {total} verdicts agree with the independent labels ({100 * agree / max(total, 1):.0f}%); "
          f"{sum(p['grey'] for p in per.values())} couldn't-check answers left out, "
          f"{missed} of them where a person could tell\n")
    for c in ORDER:
        p = per[c]
        n = p["agree"] + p["disagree"]
        print(f"  {c:<4} {check.tier(c + ' x'):<11} {p['agree']}/{n} agree" + (f", {p['grey']} couldn't check" if p["grey"] else ""))
    if wrong:
        print("\nDisagreements:")
        for site, c, want, have, ev, det in wrong:
            print(f"  {site} {c}: hand {want}, checker {have}\n    hand: {ev}\n    checker: {det}")
    return {"agree": agree, "total": total, "missed": missed, "per_check": per, "disagreements": len(wrong)}


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "run"
    if cmd == "run":
        run(sys.argv[2] if len(sys.argv) > 2 else os.path.join(CAL, "runs", f"{date.today().isoformat()}-local.json"))
    elif cmd == "compare":
        compare(sys.argv[2])
    else:
        sys.exit(__doc__)
