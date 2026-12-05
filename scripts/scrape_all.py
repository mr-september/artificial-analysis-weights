"""Scrape every index Artificial Analysis publishes, for every LLM it lists (open and proprietary).

Sources (all public HTML pages, parsed from their embedded Next.js RSC flight data, no API key):
  /leaderboards/models                    every model: Intelligence Index, Omniscience, benchmark scores, price, speed
  /models/<family>                        every variant of one family: parameters, licence, release date, the six
                                          capability indexes (Finance, Strategy & Ops, Legal, Health, Engineering,
                                          Economics) and the per-benchmark results
  /evaluations/artificial-analysis-*      Progress, Openness, Cyber, Safety and Decision indexes
  /agents/coding-agents, /agents/search-api   Coding Agent Index and Search API quality index (agent / provider level)

Family pages are cached in data/cache/families.json and refetched only when the leaderboard rows of that family change
or the cached copy is older than --max-age days, so a routine sync makes few requests. Requests are spaced by --delay s.

Outputs:
  data/all_models.json   everything, consumed by indexes.html
  data/aa_open.json / data/aa_closed.json   the rows scripts/update.py expects (same format as before)
Stdlib only.
"""
import argparse, datetime as dt, hashlib, json, re, sys, time, urllib.error, urllib.request
from pathlib import Path

BASE = "https://artificialanalysis.ai"
UA = "Mozilla/5.0 (aa-weights data refresh)"
DATA = Path(__file__).resolve().parent.parent / "data"
CACHE = DATA / "cache" / "families.json"
OUT = DATA / "all_models.json"
DEC = json.JSONDecoder()
START = re.compile(r'\{"(?:id|slug|contestantSlug)":"')

# Headline and capability indexes, in display order. scale: max of the axis (None: open-ended).
INDEXES = [
    {"key": "intelligence", "label": "Intelligence Index", "group": "headline", "scale": 100,
     "desc": "Artificial Analysis Intelligence Index: composite of AA's current evaluation suite (agentic, coding, knowledge, reasoning, long context, multimodal)."},
    {"key": "omniscience", "label": "Omniscience Index", "group": "headline", "scale": None, "min": -100,
     "desc": "Knowledge reliability: correct answers minus hallucinations (-100 to 100)."},
    {"key": "progress", "label": "Progress Index", "group": "headline", "scale": None,
     "desc": "Long-run capability index that stays comparable across AA index versions (open-ended scale)."},
    {"key": "openness", "label": "Openness Index", "group": "headline", "scale": 100,
     "desc": "How open the model is: weights, licence, data and methodology disclosure."},
    {"key": "cyber", "label": "Cyber Index", "group": "headline", "scale": 100, "desc": "Offensive and defensive cybersecurity capability."},
    {"key": "safety", "label": "Safety Index", "group": "headline", "scale": 100, "desc": "Refuses harmful requests while complying with benign ones."},
    {"key": "decision", "label": "Decision Index", "group": "headline", "scale": 100, "desc": "Calibrated decisions: when to answer, abstain, ask or call a tool."},
    {"key": "decisionAccuracy", "label": "Decision Accuracy", "group": "headline", "scale": 100, "desc": "Accuracy component of the Decision Index."},
    {"key": "financeAndAccounting", "label": "Finance & Accounting", "group": "capability", "scale": 100, "desc": "Capability index: finance, business, accounting."},
    {"key": "strategyAndOps", "label": "Strategy & Ops", "group": "capability", "scale": 100, "desc": "Capability index: strategy, operations, consulting."},
    {"key": "legal", "label": "Legal", "group": "capability", "scale": 100, "desc": "Capability index: legal work."},
    {"key": "healthcareAndMedical", "label": "Healthcare & Medical", "group": "capability", "scale": 100, "desc": "Capability index: healthcare and medicine."},
    {"key": "engineering", "label": "Engineering", "group": "capability", "scale": 100, "desc": "Capability index: engineering."},
    {"key": "economics", "label": "Economics", "group": "capability", "scale": 100, "desc": "Capability index: economics."},
]
INDEXES.append({"key": "eci", "label": "Epoch Capabilities Index", "group": "headline", "scale": None,
                "desc": "Epoch AI's capability index fitted across dozens of benchmarks, comparable from 2023 to today (CC BY, epoch.ai)."})
INDEXES.insert(1, {"key": "intelligenceV1", "label": "Intelligence Index v1 (frozen)", "group": "headline", "scale": 100,
                   "desc": "The previous Intelligence Index, frozen in late October 2026 when AA replaced it (not comparable with the current index)."})
CAPS = [i["key"] for i in INDEXES if i["group"] == "capability"]

# family-page field -> (leaderboard score key, raw value instead of a 0-1 fraction)
FAMILY_BENCH = {
    "gpqa": ("gpqa-diamond", False), "hle": ("humanitys-last-exam", False), "hleDiamond": ("hle-diamond", False),
    "lcr": ("artificial-analysis-long-context-reasoning", False), "mlcrOverall": ("mlcr-aa", False), "critpt": ("critpt", False),
    "critptAgenticHard": ("critpt-v2-hard", False), "terminalbenchHard": ("terminalbench-hard", False), "terminalBench21": ("terminalbench-2-1", False),
    "terminalBench40": ("terminalbench-4-0", False), "terminalBench41": ("terminalbench-4-1", False), "terminalBenchScience": ("terminal-bench-science", False),
    "tau2": ("tau2-bench", False), "tauBanking": ("tau3-banking", False), "ifbench": ("ifbench", False), "scicode": ("scicode", False),
    "livecodebench": ("livecodebench", False), "aime25": ("aime-2025", False), "mmmuPro": ("mmmu-pro", False), "frontierCode": ("frontiercode", False),
    "frontierCode20": ("frontiercode-2-0", False), "frontierphysics": ("frontierphysics", False), "omniscienceAccuracy": ("omniscience-accuracy", False),
    "omniscienceHallucinationRate": ("omniscience-hallucination-rate", False), "gdpPdfAllPass": ("gdp-pdf", False),
    "automationBenchPartialScore": ("automationbench-aa", False), "analystAgent": ("aa-analyst-agent", False), "healthbench": ("healthbench", False),
    "healthbenchProfessional": ("healthbench-professional", False), "mkaClimbWsr": ("mka", False), "vials": ("vials-aa", False),
    "itBenchSre": ("itbench-aa", False), "apexAgents": ("apex-agents-aa", False), "harveyLab": ("harvey-lab-aa", False),
    "enterpriseOpsGym": ("enterprise-ops-gym-aa", False), "gdpval": ("gdpval-aa-normalized", True), "aa3dElo": ("aa-3d-elo", True),
    "code2videoElo": ("code2video-elo", True), "mmluPro": ("mmlu-pro", False), "math500": ("math-500", False), "aime": ("aime-2024", False),
    "humaneval": ("humaneval", False), "mmlu": ("mmlu", False),
    # fields of the browser dataset
    "briefcaseElo": ("aa-briefcase", True), "itbenchSre": ("itbench-aa", False), "critptAgentic": ("critpt-agentic", False),
    "globalMmluLiteScore": ("global-mmlu-lite", False), "fortress": ("safety-fortress", True), "irisSafety": ("safety-iris", True),
    "cybersecevalFrr": ("safety-cyberseceval-frr", True), "orBenchHard1k": ("safety-or-bench-hard", True), "safetyAdversarial": ("safety-adversarial", True),
    "cweBench": ("cwe-bench-aa", False), "deepsecBench": ("deepsecbench-aa", False), "cybergymE2e": ("cybergym-e2e-aa", False),
    "analystAgentPassAt1": ("aa-analyst-agent-pass1", False),
}
NOT_BENCH = {"parameters", "inferenceParametersActiveBillions", "contextWindowTokens", "intelligenceIndex", "progressIndex", "omniscience",
             "cacheHitPrice", "cacheHitDiscountPercent", "pricePer1k1mpImages", "canonicalIntelligenceIndexTokenCount", "opennessIndex"}
NOT_BENCH_PREFIX = ("price", "intelligenceIndex", "outputTokens", "timeTo", "median", "_")
DERIVED = ("models.dev", "OpenRouter", "LMArena", "LiveBench", "Aider")
LOWER_BETTER = {"omniscience-hallucination-rate"}

# Benchmarks: leaderboard "scores" keys (0-1 fractions unless noted) -> label.
BENCH_LABELS = {
    "humanitys-last-exam": "Humanity's Last Exam", "hle-diamond": "HLE Diamond", "gpqa-diamond": "GPQA Diamond",
    "artificial-analysis-long-context-reasoning": "AA-LCR (long context)", "mlcr-aa": "AA-MLCR", "critpt": "CritPt", "critpt-v2-hard": "CritPt v2 Hard",
    "terminalbench-hard": "Terminal-Bench Hard", "terminalbench-2-1": "Terminal-Bench 2.1", "terminalbench-4-0": "Terminal-Bench 4.0",
    "terminalbench-4-1": "Terminal-Bench 4.1", "terminal-bench-science": "Terminal-Bench Science", "tau2-bench": "τ²-Bench Telecom",
    "tau3-banking": "τ³ Banking", "ifbench": "IFBench", "scicode": "SciCode", "livecodebench": "LiveCodeBench", "aime-2025": "AIME 2025",
    "mmmu-pro": "MMMU Pro", "frontiercode": "FrontierCode", "frontiercode-2-0": "FrontierCode 2.0", "frontierphysics": "FrontierPhysics",
    "omniscience-accuracy": "Omniscience accuracy", "omniscience-non-hallucination": "Omniscience non-hallucination",
    "gdpval-aa-normalized": "GDPval-AA (Elo)", "omniscience-hallucination-rate": "Omniscience hallucination rate", "aa-3d-elo": "AA-3D (Elo)", "code2video-elo": "Code2Video (Elo)", "mmlu-pro": "MMLU-Pro", "math-500": "MATH-500", "aime-2024": "AIME 2024", "humaneval": "HumanEval", "mmlu": "MMLU",
    "mt-bench": "MT-Bench (0-10)", "critpt-agentic": "CritPt (agentic)", "global-mmlu-lite": "Global-MMLU Lite",
    "safety-fortress": "FORTRESS (safety)", "safety-iris": "IRIS Safety", "safety-cyberseceval-frr": "CyberSecEval FRR (safety)", "safety-or-bench-hard": "OR-Bench Hard (over-refusal)",
    "safety-adversarial": "Adversarial safety", "cwe-bench-aa": "CWE-Bench-AA (cyber)", "deepsecbench-aa": "DeepsecBench-AA (cyber)", "cybergym-e2e-aa": "CyberGym E2E (cyber)",
    "aa-analyst-agent-pass1": "AA Analyst Agent pass@1", "chatbot-arena-elo": "Chatbot Arena Elo", "mgsm": "MGSM (multilingual math)", "drop": "DROP",
    "mmlu-aa-2024": "MMLU (AA run, 2024)", "gpqa-aa-2024": "GPQA (AA run, 2024)", "math-aa-2024": "MATH (AA run, 2024)", "humaneval-aa-2024": "HumanEval (AA run, 2024)", "gdp-pdf": "GDP-PDF", "aa-briefcase": "AA-Briefcase (Elo)",
    "automationbench-aa": "AutomationBench", "harvey-lab-aa": "Harvey LAB", "aa-analyst-agent": "AA Analyst Agent",
    "enterprise-ops-gym-aa": "EnterpriseOps-Gym", "healthbench": "HealthBench", "healthbench-professional": "HealthBench Professional",
    "mka": "MKA", "aa-3d": "AA-3D", "vials-aa": "VIALS", "code2video-aa": "Code2Video", "itbench-aa": "ITBench SRE", "apex-agents-aa": "APEX-Agents",
}

INDEX_PAGES = {
    "progress": "/evaluations/artificial-analysis-progress-index",
    "openness": "/evaluations/artificial-analysis-openness-index",
    "cyber": "/evaluations/artificial-analysis-cyber-index",
    "safety": "/evaluations/artificial-analysis-safety-index",
    "decision": "/evaluations/artificial-analysis-decision-index",
    "codingAgents": "/agents/coding-agents",
    "searchApi": "/agents/search-api",
}


def atomic_write(path, text):
    """Write via a temp file + rename so a crash, a backup or the web server never sees a half-written file."""
    tmp = path.with_name(f".{path.name}.tmp")
    tmp.write_text(text, encoding="utf8")
    tmp.replace(path)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def fetch(path, tries=4):
    url = path if path.startswith("http") else BASE + path
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en"})
            return urllib.request.urlopen(req, timeout=90).read().decode("utf8")
        except urllib.error.HTTPError as e:
            if e.code == 404:
                raise
            err = e
        except Exception as e:  # noqa: BLE001
            err = e
        time.sleep(5 * (k + 1))
    raise RuntimeError(f"{url}: {err}")


def flight_text(html):
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)</script>', html, re.S)
    return "".join(json.loads('"' + c + '"') for c in chunks)


def objects(text, need):
    """Every JSON object in the flight text that starts with an id/slug key and contains `need`."""
    for m in START.finditer(text):
        try:
            o = DEC.raw_decode(text, m.start())[0]
        except ValueError:
            continue
        if isinstance(o, dict) and need in o:
            yield o


def num(v, nd=4):
    return round(v, nd) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def leaderboard():
    text = flight_text(fetch("/leaderboards/models"))
    i = text.find('"initialModels":')
    if i < 0:
        sys.exit("leaderboard: initialModels not found (page layout changed)")
    rows = DEC.raw_decode(text, i + len('"initialModels":'))[0]
    if len(rows) < 100:
        sys.exit(f"leaderboard: only {len(rows)} models, refusing to continue")
    return rows


def family_models(slug):
    """Every model object on /models/<slug>, keyed by model id: all variants of that family (current and deprecated),
    plus the handful of chart-default models every page embeds."""
    text = flight_text(fetch(f"/models/{slug}"))
    out = {}
    for o in objects(text, "capabilities"):
        keep = {k: v for k, v in o.items() if not isinstance(v, (dict, list)) or k in ("capabilities", "effort", "release", "openness", "intelligenceIndexOutputTokensPerTask")}
        cpt = o.get("intelligenceIndexCostPerTask")
        if isinstance(cpt, dict) and isinstance(cpt.get("cost"), dict):
            keep["costTask"] = cpt["cost"]
        pb = o.get("personalityBench")
        if isinstance(pb, dict) and isinstance(pb.get("indexScores"), dict):
            keep["personality"] = pb["indexScores"]
        keep["creator"] = {k: (o.get("creator") or {}).get(k) for k in ("name", "slug", "color", "logo")}
        keep["_fam"] = (o.get("release") or {}).get("slug") or slug
        prev = out.get(o["id"])
        if prev is None or len(keep) > len(prev):
            out[o["id"]] = keep
    own = {k: v for k, v in out.items() if v["_fam"] == slug}
    return own or out  # drop the chart-default models embedded in every page; they have their own family pages


def sitemap_families():
    """Every /models/<slug> page listed in AA's sitemap (current and deprecated models)."""
    xml = fetch("/sitemap.xml")
    return sorted(set(re.findall(r"<loc>https://artificialanalysis\.ai/models/([a-z0-9][a-z0-9.-]*)</loc>", xml)) - {"recommend", "releases", "comparisons"})


def fingerprint(rows):
    return hashlib.sha1(json.dumps(sorted(rows, key=lambda r: r["id"]), sort_keys=True).encode()).hexdigest()[:16]


def index_page(key):
    text = flight_text(fetch(INDEX_PAGES[key]))
    if key == "progress":
        return {o["slug"]: {"v": num(o["progressIndex"], 3), "name": o.get("name"), "short": o.get("shortName"), "released": o.get("releaseDate"),
                            "creator": (o.get("creator") or {}).get("name"), "color": (o.get("creator") or {}).get("color"), "logo": (o.get("creator") or {}).get("logo"),
                            "familyName": (o.get("release") or {}).get("name")}
                for o in objects(text, "progressIndex") if "slug" in o and num(o["progressIndex"]) is not None}
    if key == "openness":
        return {o["slug"]: num(o["opennessIndex"], 3) for o in objects(text, "opennessIndex") if "slug" in o and num(o["opennessIndex"]) is not None}
    if key in ("cyber", "safety"):
        f = key + "Index"
        res = {}
        for o in objects(text, f):
            if "slug" in o and num(o[f]) is not None:
                res[o["slug"]] = {"v": num(o[f], 3), **({"refusal": num(o.get("safetyIndexRefusalRate")), "compliance": num(o.get("safetyIndexComplianceRate"))} if key == "safety" else
                                                        {k2: num(o.get(k2)) for k2 in ("cweBench", "cweBenchRefusalRate", "deepsecBench", "deepsecBenchRefusalRate", "cybergymE2e", "cybergymE2eRefusalRate")})}
        return res
    if key == "decision":
        return {o["modelSlug"]: {"v": num(o["indexScore"], 3), "acc": num(o.get("accuracyIndexScore"), 3), "name": o.get("name"),
                                 "creator": o.get("creatorName"), "host": o.get("hostName"), "color": o.get("creatorColor"), "kind": o.get("kind"),
                                 "cost": num(o.get("costPerTaskUsd"), 6), "timeMs": num(o.get("timePerTaskMs"), 0),
                                 "scores": {k: num(v, 3) for k, v in (o.get("scores") or {}).items() if num(v) is not None}}
                for o in objects(text, "indexScore") if o.get("modelSlug")}
    if key == "codingAgents":
        out = {}
        for o in objects(text, "indexScore"):
            if not o.get("agentName") or num(o.get("indexScore")) is None:
                continue
            disp = o.get("display") or {}
            out[o["id"]] = {"agent": o["agentName"], "model": disp.get("model") or (o.get("model") or {}).get("name"),
                            "label": o.get("displayLabel") or f'{o["agentName"]} - {disp.get("model")}',
                            "provider": o.get("provider"), "color": (o.get("agentCreator") or {}).get("color"),
                            "index": round(100 * o["indexScore"], 2) if o["indexScore"] <= 1 else num(o["indexScore"], 2), "default": bool(o.get("isDefault")),
                            "modelSlug": ((o.get("agentRelease") or {}).get("key") or ":").split(":", 1)[1] or None,
                            "cost": num((o.get("mean") or {}).get("costUsd"), 3), "time": num((o.get("mean") or {}).get("agentWallTimeSec"), 1),
                            "steps": num((o.get("mean") or {}).get("steps"), 1), "tokens": num((o.get("mean") or {}).get("totalTokens"), 0)}
        return sorted(out.values(), key=lambda r: -r["index"])
    if key == "searchApi":
        out = {}
        for o in objects(text, "aaSearchQualityIndex"):
            if num(o.get("aaSearchQualityIndex")) is None:
                continue
            out[o["id"]] = {"provider": o.get("providerName"), "variant": o.get("providerVariant"), "answerModel": o.get("answerModelName"),
                            "index": round(100 * o["aaSearchQualityIndex"], 2), "browsecomp": num(o.get("browsecompAccuracy")),
                            "deepsearchqa": num(o.get("deepsearchqaAvgF1")), "lift": num(o.get("qualityIndexLiftVsModelOnly")),
                            "latency": num(o.get("avgLatencyS"), 2), "baseline": bool(o.get("isBaseline")), "native": bool(o.get("isNativeSearch"))}
        return sorted(out.values(), key=lambda r: -r["index"])
    raise KeyError(key)


def variant_regex():
    return re.compile(r"-(non-reasoning|reasoning|low|medium|high|xhigh|minimal|adaptive|max)$")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--delay", type=float, default=1.5, help="seconds between AA requests")
    ap.add_argument("--max-age", type=float, default=7, help="refetch a cached family page of a current model after this many days")
    ap.add_argument("--max-age-old", type=float, default=30, help="same for families with no model on the current leaderboard (deprecated)")
    ap.add_argument("--full", action="store_true", help="refetch every family page")
    ap.add_argument("--archive-limit", type=int, default=6, help="new Wayback snapshots to fetch per run")
    a = ap.parse_args(argv)
    now = time.time()

    rows = leaderboard()
    log(f"leaderboard: {len(rows)} models")
    # complete datasets, best-effort: the full catalogue as AA's pages load it in a browser, and the official API (needs AA_API_KEY)
    import subprocess, aa_api
    here = Path(__file__).resolve().parent
    try:
        r = subprocess.run(["node", str(here / "aa_browser.mjs")], capture_output=True, text=True, timeout=600)
        log((r.stderr.strip().splitlines() or ["aa_browser: no output"])[-1] + ("" if r.returncode == 0 else f" (exit {r.returncode}; keeping the previous copy)"))
    except Exception as e:  # noqa: BLE001
        log(f"aa_browser failed ({e}); keeping the previous copy")
    try:
        aa_api.main()
    except Exception as e:  # noqa: BLE001
        log(f"AA API failed: {e}")
    fams = {}
    for r in rows:
        fams.setdefault(r["release"]["slug"], []).append(r)
    try:
        time.sleep(a.delay)
        listed = sitemap_families()
        log(f"sitemap: {len(listed)} model families")
    except Exception as e:  # noqa: BLE001
        log(f"sitemap failed ({e}); using the families already cached")
        listed = []
    cache = json.loads(CACHE.read_text(encoding="utf8")) if CACHE.exists() else {}
    for fam in listed + list(cache):
        fams.setdefault(fam, [])

    fetched = failed = 0
    todo = []
    for fam, frs in sorted(fams.items()):
        fp, c = fingerprint(frs), cache.get(fam)
        age = a.max_age if frs else a.max_age_old
        if c and not a.full and c.get("fp") == fp and now - c.get("t", 0) < age * 86400:
            continue
        todo.append((fam, fp))
    log(f"family pages to fetch: {len(todo)} of {len(fams)}")
    for i, (fam, fp) in enumerate(todo):
        time.sleep(a.delay)
        try:
            ms = family_models(fam)
        except urllib.error.HTTPError as e:
            if e.code == 404:  # page removed: keep what we had, retry in max-age-old days
                cache.setdefault(fam, {"models": {}})
                cache[fam].update(fp=fp, t=now)
                continue
            failed += 1
            log(f"  family {fam} failed: {e}")
            continue
        except Exception as e:  # noqa: BLE001
            failed += 1
            log(f"  family {fam} failed: {e}")
            continue
        cache[fam] = {"fp": fp, "t": now, "models": ms}
        fetched += 1
        if fetched % 25 == 0:
            log(f"  {fetched} family pages fetched ({i + 1}/{len(todo)})")
            CACHE.parent.mkdir(exist_ok=True)
            atomic_write(CACHE, json.dumps(cache, separators=(",", ":"), ensure_ascii=False))
    CACHE.parent.mkdir(exist_ok=True)
    atomic_write(CACHE, json.dumps(cache, separators=(",", ":"), ensure_ascii=False))
    log(f"family pages: {fetched} fetched, {failed} failed, {len(fams) - len(todo)} from cache")
    if todo and failed > 0.3 * len(todo) and failed > 10:
        sys.exit("too many family pages failed; keeping the previous data")

    extra = {}
    for key in INDEX_PAGES:
        time.sleep(a.delay)
        try:
            extra[key] = index_page(key)
            log(f"{key}: {len(extra[key])} entries")
        except Exception as e:  # noqa: BLE001
            log(f"{key} page failed: {e}")
            extra[key] = None
    old = json.loads(OUT.read_text(encoding="utf8")) if OUT.exists() else {}
    for key in ("codingAgents", "searchApi"):
        if extra[key] is None:
            extra[key] = old.get(key, [])

    # every model object from every family page; a model's own family page wins over embeds elsewhere
    detail = {}
    for fam, c in cache.items():
        for mid, m in c.get("models", {}).items():
            if mid not in detail or m.get("_fam") == fam:
                detail[mid] = dict(m)
    # the complete datasets: AA's pages as a browser loads them (every model, every evaluation) and the official API
    import aa_sources
    aa_sources.overlay(detail, extra, log)
    lb = {r["id"]: r for r in rows}
    v1 = frozen_v1()
    old_by_slug = {m["slug"]: m for m in old.get("models", [])}
    lb_max = {}
    for r in rows:
        for k, v in (r.get("scores") or {}).items():
            if num(v) is not None:
                lb_max[k] = max(lb_max.get(k, 0), v)

    models, seen_slugs = [], set()
    for mid in list(lb) + [i for i in detail if i not in lb]:
        r, d = lb.get(mid, {}), detail.get(mid, {})
        rel = r.get("release") or {}
        slug = d.get("slug") or rel.get("slug")
        if not slug or slug in seen_slugs:
            continue
        seen_slugs.add(slug)
        g = lambda k, rk=None: r.get(rk or k) if (rk or k) in r and r.get(rk or k) is not None else d.get(k)  # noqa: E731
        idx = {"intelligence": num(g("intelligenceIndex"), 3), "omniscience": num(g("omniscience"), 3), "progress": num(d.get("progressIndex"), 3)}
        pr = (extra.get("progress") or {}).get(slug)
        if pr:
            idx["progress"] = pr["v"]
        op = d.get("openness") if isinstance(d.get("openness"), dict) else {}
        idx["openness"] = num(op.get("opennessIndex"), 3)
        for key in ("cyber", "safety"):
            src = extra.get(key)
            if src is not None and slug in src:
                idx[key] = src[slug]["v"]
        dec = (extra.get("decision") or {}).get(slug)
        if dec:
            idx["decision"], idx["decisionAccuracy"] = dec["v"], dec["acc"]
        for k in CAPS:
            idx[k] = num((d.get("capabilities") or {}).get(k), 3)
        if slug in v1:
            idx["intelligenceV1"] = v1[slug]
        prev = old_by_slug.get(slug, {}).get("idx", {})
        for key in ("cyber", "safety", "decision", "decisionAccuracy", "progress"):  # an index page that failed this time: keep last known values
            src_key = "decision" if key == "decisionAccuracy" else key
            if extra.get(src_key) is None and key in prev and idx.get(key) is None:
                idx[key] = prev[key]
        idx = {k: v for k, v in idx.items() if v is not None}

        bench = {}
        for f, (k, raw) in FAMILY_BENCH.items():
            v = num(d.get(f), 6)
            if v is not None:
                bench[k] = round(v, 2) if raw else round(100 * v, 2)
        for f, v in ({} if d.get("_browser") else d).items():  # any other benchmark-looking field on older pages
            if f in FAMILY_BENCH or f in NOT_BENCH or f.startswith(NOT_BENCH_PREFIX) or num(v) is None or not 0 <= v <= 1:
                continue
            bench[re.sub(r"(?<!^)(?=[A-Z])", "-", f).lower()] = round(100 * v, 2)
        for k, v in (r.get("scores") or {}).items():
            if num(v) is not None:
                bench[k] = round(v, 2) if lb_max.get(k, 0) > 1.5 else round(100 * v, 2)
        safety = (extra.get("safety") or {}).get(slug)
        cyb = (extra.get("cyber") or {}).get(slug)
        eff = d.get("effort") or {}
        cr = d.get("creator") or {}
        name = r.get("name") or d.get("name") or (pr or {}).get("name") or slug
        models.append({
            "id": mid, "slug": slug, "family": rel.get("slug") or d.get("_fam") or slug, "familyName": rel.get("name") or (d.get("release") or {}).get("name"),
            "name": name, "short": r.get("shortName") or d.get("shortName") or name, "suffix": r.get("suffix", d.get("suffix")),
            "creator": r.get("modelCreatorName") or cr.get("name") or "?", "color": r.get("modelCreatorColor") or cr.get("color"), "logo": r.get("modelCreatorLogo") or cr.get("logo"),
            "open": bool(g("isOpenWeights")), "reasoning": bool(g("isReasoning")), "effort": eff.get("label"),
            "deprecated": bool(g("deprecated")), "leaderboard": mid in lb, "featured": bool(d.get("chartDefaultSelected")),
            "released": d.get("releaseDate") or (pr or {}).get("released"), "cutoff": d.get("knowledgeCutoffDate"),
            "params": num(d.get("parameters", r.get("parameters")), 3), "active": num(d.get("inferenceParametersActiveBillions"), 3),
            "sizeClass": d.get("sizeClass"), "license": d.get("licenseName"), "weights": d.get("modelWeightsSourceUrl"),
            "context": g("contextWindowTokens"),
            "modal": {k: bool(d.get(f)) for k, f in (("imgIn", "inputModalityImage"), ("vidIn", "inputModalityVideo"), ("audioIn", "inputModalitySpeech"),
                                                      ("imgOut", "outputModalityImage"), ("audioOut", "outputModalitySpeech"))} if d else {},
            "price": {"in": num(g("price1mInputTokens")), "out": num(g("price1mOutputTokens")), "blended": num(d.get("price1mBlended0To3To1")),
                      "cache": num(g("cacheHitPrice")), "task": num(r.get("intelligenceIndexCostPerTask")) if num(r.get("intelligenceIndexCostPerTask")) is not None else num((d.get("costTask") or {}).get("total")), "class": r.get("priceClass")},
            "speed": {"tps": num(r.get("outputSpeed") if r.get("outputSpeed") is not None else d.get("outputSpeed"), 1), "ttft": num(r.get("timeToFirstToken") if r.get("timeToFirstToken") is not None else d.get("timeToFirstToken"), 2), "ttfa": num(r.get("timeToFirstAnswerToken") if r.get("timeToFirstAnswerToken") is not None else d.get("timeToFirstAnswerToken"), 2),
                      "task": num(g("intelligenceIndexTimePerTask"), 1)},
            "tokens": num((d.get("intelligenceIndexOutputTokensPerTask") or {}).get("output") if isinstance(d.get("intelligenceIndexOutputTokensPerTask"), dict) else d.get("intelligenceIndexOutputTokensPerTask"), 0),
            "tokensTask": {k: num(v, 0) for k, v in d["intelligenceIndexOutputTokensPerTask"].items()} if isinstance(d.get("intelligenceIndexOutputTokensPerTask"), dict) else None,
            "costTask": {k: num(v, 5) for k, v in d["costTask"].items() if k in ("total", "input", "cacheRead", "cacheWrite", "nonCacheInput", "reasoning", "answer", "output")} if isinstance(d.get("costTask"), dict) else None,
            "personality": {k: num(v, 2) for k, v in d["personality"].items()} if isinstance(d.get("personality"), dict) else None,
            "idx": idx, "bench": bench,
            **({"openness": {k: v for k, v in op.items() if k != "opennessIndex"}} if op else {}),
            **({"safetyDetail": {"refusal": safety.get("refusal"), "compliance": safety.get("compliance")}} if safety else {}),
            **({"cyberDetail": {k: v for k, v in cyb.items() if k != "v"}} if cyb else {}),
            **({"decisionDetail": dec["scores"]} if dec and dec.get("scores") else {}),
        })
    # models only known from the Progress Index page (no family page): name, lab, date and the index itself
    for slug, pr in (extra.get("progress") or {}).items():
        if slug in seen_slugs:
            continue
        seen_slugs.add(slug)
        models.append({"id": "progress:" + slug, "slug": slug, "family": slug, "familyName": pr.get("familyName"), "name": pr.get("name") or slug,
                       "short": pr.get("short") or pr.get("name") or slug, "suffix": None, "creator": pr.get("creator") or "?", "color": pr.get("color"),
                       "logo": pr.get("logo"), "open": False, "openUnknown": True, "reasoning": False, "effort": None, "deprecated": True, "leaderboard": False,
                       "featured": False, "released": pr.get("released"), "cutoff": None, "params": None, "active": None, "sizeClass": None, "license": None,
                       "weights": None, "context": None, "modal": {}, "price": {}, "speed": {}, "tokens": None,
                       "idx": {"progress": pr["v"], **({"intelligenceV1": v1[slug]} if slug in v1 else {})}, "bench": {}})
    # other sources: AA's own archived data (Wayback Machine), Epoch AI and the Open LLM Leaderboard. Each refresh is
    # best-effort: a failed download keeps the previously saved file, so a source being down never removes data.
    import archive_aa, catalogs, epoch, external, hf_meta, openllm
    hf_repo = lambda m: (m.get("weights") or "").split("huggingface.co/")[-1].strip("/") if "huggingface.co/" in (m.get("weights") or "") else None
    for name, fn in (("AA archive", lambda: archive_aa.main(["--limit", str(a.archive_limit)])), ("Epoch AI", epoch.main),
                     ("models.dev / OpenRouter / LMArena / LiveBench / Aider / LiteLLM / Epoch models", catalogs.main),
                     ("Hugging Face repo metadata", lambda: hf_meta.main([hf_repo(m) for m in models if hf_repo(m)])),
                     ("Open LLM Leaderboard", lambda: openllm.main(keep_repos=[m["weights"].split("huggingface.co/")[-1].strip("/") for m in models if "huggingface.co/" in (m.get("weights") or "")]))):
        try:
            fn()
        except Exception as e:  # noqa: BLE001
            log(f"{name} refresh failed: {e}")
    ext_labels = external.merge(models, seen_slugs, log)

    # The local database only grows: a model AA drops (or that a broken scrape misses) keeps its last known data, flagged "gone".
    today = dt.date.today().isoformat()
    old_models = {m["slug"]: m for m in old.get("models", [])}
    kept_vals = 0
    for m in models:
        prev = old_models.get(m["slug"], {})
        m["firstSeen"] = prev.get("firstSeen") or today
        m["lastSeen"] = today
        # value-level retention: a score, price or field AA (or another source) stops publishing keeps its last known value
        src = m.setdefault("src", {})
        for grp in ("idx", "bench", "price", "speed"):
            for k, v in (prev.get(grp) or {}).items():
                key = k if grp in ("idx", "bench") else f"{grp}.{k}"
                # values matched from data/catalogs.json are re-derived every run (that file keeps its data when a download fails)
                if ((prev.get("src") or {}).get(key) or "").startswith(DERIVED):
                    continue
                if v is not None and (m.get(grp) or {}).get(k) is None:
                    m.setdefault(grp, {})[k] = v
                    src[key] = (prev.get("src") or {}).get(key) or f"kept: last published {prev.get('lastSeen', 'earlier')}"
                    kept_vals += 1
        for k in ("params", "active", "context", "maxOutput", "cutoff", "training", "released", "license", "weights", "costTask", "tokensTask", "personality", "cyberDetail", "safetyDetail", "epoch", "compute", "archived"):
            if m.get(k) is None and prev.get(k) is not None:
                m[k] = prev[k]
                kept_vals += 1
        if not src:
            del m["src"]
    kept = 0
    for slug, om in old_models.items():
        if slug in seen_slugs or (om.get("source") == "archive" and external.PROVIDER_SLUG.match(slug)):  # provider rows are folded now
            continue
        om = dict(om, gone=True)
        om.setdefault("lastSeen", old.get("generated", today)[:10])
        models.append(om)
        seen_slugs.add(slug)
        kept += 1
    if kept or kept_vals:
        log(f"retention: kept {kept} models no longer published and {kept_vals} values no longer published")
    # models AA deleted before this database existed, recovered from the repo's git history (Index v1 era)
    for slug, e in history_v1().items():
        if slug in seen_slugs:
            continue
        seen_slugs.add(slug)
        models.append({"id": "history:" + slug, "slug": slug, "family": e.get("family") or slug, "familyName": None, "name": e.get("name") or slug,
                       "short": e.get("name") or slug, "suffix": None, "creator": e.get("creator") or "?", "color": None, "logo": None,
                       "open": bool(e.get("open")), "reasoning": bool(e.get("reasoning")), "effort": None, "deprecated": True, "leaderboard": False,
                       "featured": False, "released": e.get("released"), "cutoff": None, "params": None, "active": None, "sizeClass": None, "license": None,
                       "weights": None, "context": e.get("context"), "modal": {}, "price": {"in": e.get("price_in"), "out": e.get("price_out")},
                       "speed": {"tps": e.get("tps")}, "tokens": None, "idx": {"intelligenceV1": e["v1"]} if e.get("v1") is not None else {}, "bench": {},
                       "gone": True, "lastSeen": e.get("lastSeen")})
    models.sort(key=lambda m: (-(m["idx"].get("intelligence") or -1), -(m["idx"].get("progress") or -1), m["name"]))
    present = {k for m in models for k in m["bench"]}
    elo = {k for k in present if any(m["bench"].get(k, 0) > 150 for m in models)}
    out = {
        "generated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "source": BASE, "count": len(models),
        "indexes": [dict(i, n=sum(1 for m in models if i["key"] in m["idx"])) for i in INDEXES],
        "benchmarks": [{"key": k, "label": BENCH_LABELS.get(k) or ext_labels.get(k) or k.replace("-", " ").title(), "source": next((s_ for p_, s_ in (("epoch-", "epoch"), ("openllm-", "openllm"), ("lmarena-", "lmarena"), ("livebench-", "livebench"), ("aider-", "aider")) if k.startswith(p_)), "aa"), "elo": k in elo, "lower": k in LOWER_BETTER,
                        "n": sum(1 for m in models if k in m["bench"])}
                       for k in sorted(present, key=lambda k: -sum(1 for m in models if k in m["bench"]))],
        "models": models, "codingAgents": extra["codingAgents"], "searchApi": extra["searchApi"],
        "decisionModels": sorted(({"slug": k, **{f: v for f, v in d.items() if f != "scores"}} for k, d in (extra.get("decision") or {}).items()), key=lambda r: -(r["v"] or 0))
                          if extra.get("decision") is not None else old.get("decisionModels", []),
    }
    if old.get("count") and len(models) < 0.8 * old["count"]:
        sys.exit(f"refusing to overwrite all_models.json: {len(models)} models vs {old['count']} before")
    atomic_write(OUT, json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n")
    # this hub's own monthly record of AA's live indexes (the time machine's newest months: Wayback copies of AA's current
    # layout only hold the ~25-130 models its pages embed). The current month is overwritten by each sync; older months stay.
    hist_p = DATA / "live_history.json"
    hist = json.loads(hist_p.read_text(encoding="utf8")) if hist_p.exists() else {"source": "daily sync of artificialanalysis.ai", "months": {}}
    month = {}
    for m in models:
        if m.get("gone") or m["id"].startswith(("epoch:", "openllm:", "history:", "progress:")):
            continue
        v = {k: round(x, 3) for k, x in m["idx"].items() if k not in ("eci", "intelligenceV1") and isinstance(x, (int, float))}
        if v:
            month[m["id"]] = v
    if month:
        hist["months"][today[:7]] = {"date": today, "indexes": month}
        atomic_write(hist_p, json.dumps(hist, separators=(",", ":"), ensure_ascii=False) + "\n")
    log(f"all_models.json: {len(models)} models ({sum(m['open'] for m in models)} open weights, {sum(m['deprecated'] for m in models)} deprecated); "
        + ", ".join(f'{i["key"]}={i["n"]}' for i in out["indexes"]) + f"; {len(out['benchmarks'])} benchmarks")

    # rows for scripts/update.py (open-weights chart): current leaderboard models only, same format the old scrape_aa.py produced
    variant = variant_regex()
    by_id = {m["id"]: m for m in models}
    open_rows, closed = [], []
    for r in rows:
        m = by_id.get(r["id"])
        if not m or m["deprecated"]:
            continue
        fam = m["slug"]
        while variant.search(fam):
            fam = variant.sub("", fam)
        (open_rows if m["open"] else closed).append({
            "slug": m["slug"], "family": fam, "name": m["name"], "creator": m["creator"], "reasoning": m["reasoning"],
            "index": m["idx"].get("intelligence"), "estimated": False,
            "context": m["context"], "released": m["released"], "price_in": m["price"]["in"], "price_out": m["price"]["out"], "tps": m["speed"]["tps"],
        })
    for lst, name in ((open_rows, "aa_open.json"), (closed, "aa_closed.json")):
        lst.sort(key=lambda x: x["slug"])
        atomic_write(DATA / name, json.dumps(lst, indent=1, ensure_ascii=False) + "\n")
    log(f"{len(open_rows)} open-weights rows, {len(closed)} proprietary rows for the open-weights chart")


def history_v1():
    p = DATA / "history_v1.json"
    return json.loads(p.read_text(encoding="utf8")) if p.exists() else {}


def frozen_v1():
    """slug -> Intelligence Index v1 score: data/history_v1.json (every model, from the repo's git history before the index
    switch), overridden by the frozen 2026-10-25 snapshot data/models_v1.json (open weights)."""
    out = {s: e["v1"] for s, e in history_v1().items() if e.get("v1") is not None}
    p = DATA / "models_v1.json"
    if not p.exists():
        return out
    for m in json.loads(p.read_text(encoding="utf8")).get("models", []):
        for v in m.get("variants", []):
            if v.get("index") is not None:
                out[v["slug"]] = v["index"]
    return out


def catalogue():
    """slug -> family-page model object (parameters, licence, weights URL...): what update.py used to read from one model page."""
    cache = json.loads(CACHE.read_text(encoding="utf8")) if CACHE.exists() else {}
    return {m["slug"]: m for c in cache.values() for m in c["models"].values() if m.get("slug")}


if __name__ == "__main__":
    main()
