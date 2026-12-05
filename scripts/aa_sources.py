"""Overlay the two complete Artificial Analysis sources onto the per-model records scrape_all.py builds from family pages.

- data/cache/aa_browser.json (scripts/aa_browser.mjs): the full dataset AA's own pages load in a browser, every model and
  every evaluation. Its values win over everything else.
- data/cache/aa_api.json (scripts/aa_api.py): the official Data API (free tier: Intelligence Index, capability indexes,
  prices, speed, cost to run the index). Only fills values still missing.
"""
import json
from pathlib import Path

CACHE = Path(__file__).resolve().parent.parent / "data" / "cache"
RENAME = {"activeParams": "inferenceParametersActiveBillions"}
CAPS_API = {"artificial_analysis_finance_and_accounting_index": "financeAndAccounting", "artificial_analysis_strategy_and_ops_index": "strategyAndOps",
            "artificial_analysis_legal_index": "legal", "artificial_analysis_healthcare_and_medical_index": "healthcareAndMedical",
            "artificial_analysis_engineering_index": "engineering", "artificial_analysis_economics_index": "economics"}


def _find(o, key, depth=0):
    if depth > 6 or not isinstance(o, dict):
        return None
    if isinstance(o.get(key), dict):
        return o[key]
    for v in o.values():
        r = _find(v, key, depth + 1)
        if r is not None:
            return r
    return None


def overlay(detail, extra, log):
    """detail: model id -> family-page-like dict (mutated). extra: index pages dict (cyber/safety/decision...; mutated)."""
    n_browser = n_api = 0
    p = CACHE / "aa_browser.json"
    if p.exists():
        b = json.loads(p.read_text(encoding="utf8"))
        cyber, safety = extra.get("cyber") or {}, extra.get("safety") or {}
        for bm in b.get("models", []):
            d = detail.setdefault(bm["id"], {})
            for k, v in bm.items():
                if v is None or isinstance(v, (list,)):
                    continue
                if isinstance(v, dict) and k not in ("creator", "release", "effort"):
                    continue
                d[RENAME.get(k, k)] = v
            d["_fam"] = (bm.get("release") or {}).get("slug") or d.get("_fam") or bm["slug"]
            d["_browser"] = True
            if bm.get("opennessIndex") is not None:
                d["openness"] = dict(d.get("openness") or {}, opennessIndex=bm["opennessIndex"])
            pers = _find(bm.get("personalityBenchBreakdown") or {}, "indexScores")
            if pers:
                d["personality"] = pers
            if bm.get("cyberIndex") is not None:
                cyber[bm["slug"]] = {"v": round(bm["cyberIndex"], 3), **{k: bm.get(k) for k in ("cweBench", "cweBenchRefusalRate", "deepsecBench", "deepsecBenchRefusalRate", "cybergymE2e", "cybergymE2eRefusalRate")}}
            if bm.get("safetyIndex") is not None:
                safety[bm["slug"]] = {"v": round(bm["safetyIndex"], 3), "refusal": bm.get("safetyIndexRefusalRate"), "compliance": bm.get("safetyIndexComplianceRate")}
            n_browser += 1
        extra["cyber"], extra["safety"] = cyber, safety
        if b.get("codingAgents"):
            extra["_agentsRaw"] = b["codingAgents"]
        if b.get("decision"):
            extra["_decisionRaw"] = b["decision"]
    p = CACHE / "aa_api.json"
    if p.exists():
        a = json.loads(p.read_text(encoding="utf8"))
        for am in a.get("models", []):
            d = detail.setdefault(am["id"], {})
            ev, pr = am.get("evaluations") or {}, am.get("pricing") or {}
            perf = am.get("performance_v3") or {}  # AA's current measurements; the old "performance" block is empty from 2026-12-10
            old = am.get("performance") or {}
            fill = {
                "slug": am.get("slug"), "name": am.get("name"), "releaseDate": am.get("release_date"),
                "intelligenceIndex": ev.get("artificial_analysis_intelligence_index"),
                "price1mInputTokens": pr.get("price_1m_input_tokens"), "price1mOutputTokens": pr.get("price_1m_output_tokens"),
                "cacheHitPrice": pr.get("price_1m_cache_hit_tokens"),
                "outputSpeed": perf.get("mean_output_tokens_per_second") or old.get("median_output_tokens_per_second"),
                "timeToFirstToken": perf.get("mean_time_to_first_token_seconds") or old.get("median_time_to_first_token_seconds"),
                "timeToFirstAnswerToken": perf.get("mean_time_to_first_answer_token_seconds") or old.get("median_time_to_first_answer_token_seconds"),
            }
            for k, v in fill.items():
                if v is not None and d.get(k) is None:
                    d[k] = v
            caps = {CAPS_API[k]: v for k, v in ev.items() if k in CAPS_API and v is not None}
            if caps:
                d["capabilities"] = {**caps, **(d.get("capabilities") or {})}
            cost = (am.get("artificial_analysis_intelligence_index_cost") or {}).get("cost_per_task") or {}
            if cost.get("total_cost") is not None and not d.get("costTask"):
                d["costTask"] = {"total": cost["total_cost"]}
            if not d.get("creator") and am.get("model_creator"):
                d["creator"] = am["model_creator"]
            d.setdefault("_fam", am.get("slug"))
            n_api += 1
    log(f"AA browser dataset: {n_browser} models; AA API: {n_api} models")
