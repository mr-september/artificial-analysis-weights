"""One-off: rebuild data/history_v1.json (and backfill data/live_history.json, see backfill_months) from this repo's git history of data/aa_open.json / aa_closed.json.

Those files were committed every few days until AA replaced its Intelligence Index on 2026-10-28; the history keeps the old
(v1) score of proprietary models too (data/models_v1.json only covers open weights) and rows AA has since deleted.
scrape_all.py reads the result: intelligenceV1 for every model, and removed models are kept, flagged "gone".
"""
import json, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CUTOFF = "2026-10-27"  # last refresh before the index switch


def git(*a):
    return subprocess.run(["git", "-C", str(ROOT), *a], capture_output=True, text=True, check=True).stdout


def main():
    commits = [c.split() for c in git("log", "--format=%h %cs", "--reverse", "--", "data/aa_open.json", "data/aa_closed.json").splitlines() if c]
    hist = {}
    for h, date in commits:
        if date > CUTOFF:
            continue
        for f, open_w in (("data/aa_open.json", True), ("data/aa_closed.json", False)):
            try:
                rows = json.loads(git("show", f"{h}:{f}"))
            except subprocess.CalledProcessError:
                continue
            for r in rows:
                e = hist.setdefault(r["slug"], {"open": open_w})
                e.update({k: r.get(k) for k in ("name", "creator", "family", "reasoning", "context", "released", "price_in", "price_out", "tps")})
                if r.get("index") is not None:
                    e["v1"], e["v1date"] = r["index"], date
                e["lastSeen"] = date
    out = ROOT / "data" / "history_v1.json"
    out.write_text(json.dumps(dict(sorted(hist.items())), indent=0, ensure_ascii=False) + "\n", encoding="utf8")
    print(f"{out}: {len(hist)} models, {sum('v1' in e for e in hist.values())} with an Index v1 score")


def backfill_months():
    """Months between AA's index switch and the first daily sync of this hub: the Intelligence Index (current scale) from the
    committed aa_open/aa_closed rows, last commit of each month, for models the month does not have yet. Measured values
    only (rows flagged "estimated" are skipped). Keyed by AA's model UUID, like the time machine's other sources."""
    models = json.loads((ROOT / "data" / "all_models.json").read_text(encoding="utf8"))["models"]
    by_slug = {m["slug"]: m["id"] for m in models if not m["id"].startswith(("epoch:", "openllm:", "history:", "progress:"))}
    p = ROOT / "data" / "live_history.json"
    hist = json.loads(p.read_text(encoding="utf8")) if p.exists() else {"source": "daily sync of artificialanalysis.ai", "months": {}}
    last = {}
    for h, date in (c.split() for c in git("log", "--format=%h %cs", "--reverse", "--", "data/aa_open.json", "data/aa_closed.json").splitlines() if c):
        if date > CUTOFF:
            last[date[:7]] = (h, date)
    added = 0
    for month, (h, date) in sorted(last.items()):
        rec = hist["months"].setdefault(month, {"date": date, "indexes": {}})
        for f in ("data/aa_open.json", "data/aa_closed.json"):
            try:
                rows = json.loads(git("show", f"{h}:{f}"))
            except subprocess.CalledProcessError:
                continue
            for r in rows:
                mid = by_slug.get(r["slug"])
                if mid and r.get("index") is not None and not r.get("estimated") and "intelligence" not in rec["indexes"].get(mid, {}):
                    rec["indexes"].setdefault(mid, {})["intelligence"] = r["index"]
                    added += 1
    hist["months"] = dict(sorted(hist["months"].items()))
    p.write_text(json.dumps(hist, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")
    print(f"{p}: backfilled {added} Intelligence Index values into {', '.join(sorted(last))}")


if __name__ == "__main__":
    import sys
    backfill_months() if "--months" in sys.argv else main()
