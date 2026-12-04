"""One-off: rebuild data/history_v1.json from this repo's git history of data/aa_open.json / aa_closed.json.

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


if __name__ == "__main__":
    main()
