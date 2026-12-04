"""Hugging Face Open LLM Leaderboard v2 -> data/openllm.json.

The leaderboard (open-llm-leaderboard/contents, frozen since 2025) scored ~4,500 open-weights models on IFEval, BBH,
MATH Lvl 5, GPQA, MuSR and MMLU-PRO (normalised 0-100 scores, as displayed on the leaderboard). Only models from their
official provider are kept, plus any model whose repo an Artificial Analysis entry links to (matched exactly by repo id
in external.py). Fetched through the public datasets-server JSON API at most once a month. Stdlib only.
"""
import json, sys, time, urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
OUT = DATA / "openllm.json"
API = "https://datasets-server.huggingface.co/rows?dataset=open-llm-leaderboard/contents&config=default&split=train&offset={}&length=100"
UA = "Mozilla/5.0 (aa-weights data refresh)"
SCORES = {"IFEval": "openllm-ifeval", "BBH": "openllm-bbh", "MATH Lvl 5": "openllm-math-lvl-5", "GPQA": "openllm-gpqa", "MUSR": "openllm-musr", "MMLU-PRO": "openllm-mmlu-pro", "Average ⬆️": "openllm-average"}
LABELS = {"openllm-ifeval": "IFEval (Open LLM Leaderboard)", "openllm-bbh": "BBH (Open LLM Leaderboard)", "openllm-math-lvl-5": "MATH Lvl 5 (Open LLM Leaderboard)",
          "openllm-gpqa": "GPQA (Open LLM Leaderboard)", "openllm-musr": "MuSR (Open LLM Leaderboard)", "openllm-mmlu-pro": "MMLU-Pro (Open LLM Leaderboard)",
          "openllm-average": "Open LLM Leaderboard average"}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def get(url, tries=6):
    for k in range(tries):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60).read())
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(30 * (k + 1) if "429" in str(e) else 5 * (k + 1))
    raise RuntimeError(f"{url}: {err}")


def main(max_age_days=30, keep_repos=()):
    if OUT.exists() and time.time() - OUT.stat().st_mtime < max_age_days * 86400:
        return
    rows, off = [], 0
    try:
        while True:
            page = get(API.format(off))
            rows += [r["row"] for r in page["rows"]]
            off += 100
            if off >= page.get("num_rows_total", 0) or not page["rows"]:
                break
            time.sleep(2)
    except Exception as e:  # noqa: BLE001
        log(f"openllm: download failed ({e}); keeping the previous file")
        return
    keep = {r.lower() for r in keep_repos}
    out = {}
    for r in rows:
        repo = (r.get("fullname") or "").strip()
        if not repo or r.get("Flagged") or (not r.get("Official Providers") and repo.lower() not in keep):
            continue
        rec = {"repo": repo, "official": bool(r.get("Official Providers")), "params": r.get("#Params (B)"), "moe": r.get("MoE"),
               "date": (r.get("Upload To Hub Date") or r.get("Submission Date") or "")[:10] or None, "type": r.get("Type"),
               "bench": {k: round(float(r[c]), 2) for c, k in SCORES.items() if isinstance(r.get(c), (int, float))}}
        prev = out.get(repo.lower())
        if prev is None or rec["bench"].get("openllm-average", 0) > prev["bench"].get("openllm-average", 0):  # best precision run
            out[repo.lower()] = rec
    tmp = OUT.with_name("." + OUT.name + ".tmp")
    tmp.write_text(json.dumps({"source": "Hugging Face Open LLM Leaderboard v2 (open-llm-leaderboard/contents)", "labels": LABELS, "models": out},
                              separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")
    tmp.replace(OUT)
    log(f"openllm.json: {len(out)} models kept of {len(rows)} rows")


if __name__ == "__main__":
    main(max_age_days=0)
