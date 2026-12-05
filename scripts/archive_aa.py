"""Recover Artificial Analysis' historic data from the Internet Archive (Wayback Machine).

AA replaces its indexes and drops old evaluations over time, so many older models (GPT-3.5, GPT-4, Claude 3, Llama 2/3...)
have little or nothing left on the live site. The Wayback Machine keeps monthly copies of /leaderboards/models since 2024,
each embedding the full table AA published that month. This script takes one snapshot per month, parses every model
object in it, and writes data/aa_archive.json:

  snapshots: ["2024-07-02", ...]
  indexes:   per-snapshot headline indexes, keyed by model id (AA's stable UUID) -> {"2025-03-02": {"intelligence": .., "coding": ..}}
  models:    model id -> name, slug, creator, dates, latest archived benchmark scores, price, speed, parameters

Snapshots never change, so each one is parsed once and cached in data/cache/wayback/. Stdlib only; 3 s between requests.
"""
import argparse, json, re, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = DATA / "cache" / "wayback"
OUT = DATA / "aa_archive.json"
UA = "Mozilla/5.0 (aa-weights data refresh)"
PAGES = ["artificialanalysis.ai/leaderboards/models", "artificialanalysis.ai/models"]
DEC = json.JSONDecoder()
UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
ID_IN = re.compile(r'"id":"[0-9a-f]{8}-[0-9a-f]{4}-')
OBJ = re.compile(r'\{"')

# headline indexes per snapshot (scales change between AA index versions, so they are kept per date)
INDEX_FIELDS = {
    "quality_index": "quality", "intelligence_index": "intelligence", "intelligenceIndex": "intelligence",
    "coding_index": "coding", "codingIndex": "coding", "math_index": "math", "mathIndex": "math",
    "agentic_capabilities_index": "agentic", "agenticIndex": "agentic", "omniscience": "omniscience", "opennessIndex": "openness",
    "chatbot-arena-elo": "arenaElo",
}
# fixed benchmarks: comparable across time, so the latest archived value per model is kept. -> (key, raw value (not 0-1))
BENCH_FIELDS = {
    "mmlu_pro": ("mmlu-pro", False), "mmluPro": ("mmlu-pro", False), "gpqa": ("gpqa-diamond", False), "hle": ("humanitys-last-exam", False),
    "livecodebench": ("livecodebench", False), "scicode": ("scicode", False), "math_500": ("math-500", False), "math500": ("math-500", False),
    "aime": ("aime-2024", False), "aime25": ("aime-2025", False), "aime_25": ("aime-2025", False), "ifbench": ("ifbench", False),
    "lcr": ("artificial-analysis-long-context-reasoning", False), "terminalbench_hard": ("terminalbench-hard", False), "terminalbenchHard": ("terminalbench-hard", False),
    "tau2": ("tau2-bench", False), "mmmu_pro": ("mmmu-pro", False), "mmmuPro": ("mmmu-pro", False), "critpt": ("critpt", False),
    "humaneval": ("humaneval", False), "mmlu": ("mmlu", False), "mt-bench": ("mt-bench", True),
    "mmlu_aa": ("mmlu-aa-2024", False), "gpqa_aa": ("gpqa-aa-2024", False), "math_aa": ("math-aa-2024", False), "humaneval_aa": ("humaneval-aa-2024", False),
    "mgsm_aa": ("mgsm", False), "drop_aa": ("drop", False), "mmmu_pro_aa": ("mmmu-pro", False),
    "gdpvalNormalized": ("gdpval-aa-normalized", True), "terminalBench21": ("terminalbench-2-1", False), "terminalBench40": ("terminalbench-4-0", False),
    "tauBanking": ("tau3-banking", False), "omniscienceAccuracy": ("omniscience-accuracy", False), "omniscienceNonHallucination": ("omniscience-non-hallucination", False),
    "analystAgent": ("aa-analyst-agent", False),
}
PRICE_FIELDS = {"blended_indicative_price": "blended", "price_1m_blended_3_to_1": "blended", "indicative_input_price": "in", "price_1m_input_tokens": "in",
                "indicative_output_price": "out", "price_1m_output_tokens": "out", "price1mInputTokens": "in", "price1mOutputTokens": "out", "price1mBlended3To1": "blended"}
SPEED_FIELDS = {"median_throughput_tokens_per_second": "tps", "median_output_speed": "tps", "medianOutputTokensPerSecond": "tps", "outputSpeed": "tps",
                "median_time_to_first_chunk_seconds": "ttft", "median_time_to_first_chunk": "ttft", "medianTimeToFirstTokenSeconds": "ttft"}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def get(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "identity"})
            raw = urllib.request.urlopen(req, timeout=120).read()
            if raw[:2] == b"\x1f\x8b":
                import gzip
                raw = gzip.decompress(raw)
            return raw.decode("utf8", "replace")
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(10 * (k + 1))
    raise RuntimeError(f"{url}: {err}")


def snapshots(page):
    """One 200-OK capture per month."""
    rows = json.loads(get(f"https://web.archive.org/cdx/search/cdx?url={page}&output=json&fl=timestamp&filter=statuscode:200&collapse=timestamp:6"))
    return [r[0] for r in rows[1:]]


def flight_text(html):
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)</script>', html, re.S)
    out = []
    for c in chunks:
        try:
            out.append(json.loads('"' + c + '"'))
        except ValueError:
            pass
    return "".join(out) or html


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def parse(text):
    """Every model object (AA UUID + a name + at least one score / price / speed field) in one snapshot."""
    found = {}
    keys = set(INDEX_FIELDS) | set(BENCH_FIELDS) | set(PRICE_FIELDS) | set(SPEED_FIELDS)
    # object keys are not always in the same order (alphabetical in late 2025), so try every object start that has a model id nearby
    for m in OBJ.finditer(text):
        win = text[m.start():m.start() + 6000]
        if '"name":"' not in win or not (ID_IN.search(win) or '"slug":"' in win):
            continue
        try:
            o = DEC.raw_decode(text, m.start())[0]
        except ValueError:
            continue
        if not isinstance(o, dict) or not o.get("name") or not (keys & o.keys()):
            continue
        uid = o.get("id") if isinstance(o.get("id"), str) and UUID_RE.fullmatch(o["id"]) else None
        if not uid and not isinstance(o.get("slug"), str):
            continue
        key = uid or "slug:" + o["slug"]  # late-2026 pages key models by slug only
        cr = o.get("model_creators") or o.get("creator") or o.get("modelCreator") or {}
        rel = o.get("release") or {}
        rec = {
            "name": o.get("name"), "short": o.get("short_name") or o.get("shortName"), "slug": o.get("slug") or rel.get("slug"),
            "creator": (cr.get("name") if isinstance(cr, dict) else None) or o.get("modelCreatorName") or o.get("model_creator_name"),
            "color": (cr.get("color") if isinstance(cr, dict) else None) or o.get("modelCreatorColor"),
            "released": o.get("release_date") or o.get("releaseDate"),
            "open": (o.get("open_weights") not in (None, "Proprietary")) if "open_weights" in o else o.get("isOpenWeights"),
            "reasoning": o.get("reasoning_model", o.get("isReasoning")),
            "context": num(o.get("context_window_tokens", o.get("contextWindowTokens"))),
            "params": num(o.get("parameters") or o.get("totalParameters")), "active": num(o.get("inference_parameters_active") or o.get("activeParams") or o.get("activeParameters")),
            "idx": {v: num(o.get(k)) for k, v in INDEX_FIELDS.items() if num(o.get(k)) is not None},
            "bench": {}, "price": {}, "speed": {},
        }
        for k, (b, raw) in BENCH_FIELDS.items():
            v = num(o.get(k))
            if v is not None:
                rec["bench"][b] = round(v if raw or v > 1.0 else 100 * v, 2)
        for k, f in PRICE_FIELDS.items():
            if num(o.get(k)) is not None:
                rec["price"][f] = num(o.get(k))
        for k, f in SPEED_FIELDS.items():
            if num(o.get(k)) is not None:
                rec["speed"][f] = round(num(o.get(k)), 2)
        prev = found.get(key)
        score = lambda r: len(r["idx"]) + len(r["bench"]) + len(r["price"]) + len(r["speed"])  # noqa: E731
        if prev is None or score(rec) > score(prev):
            found[key] = rec
    return found


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--delay", type=float, default=3.0)
    ap.add_argument("--limit", type=int, default=0, help="fetch at most N new snapshots this run (0 = all)")
    a = ap.parse_args(argv)
    CACHE.mkdir(parents=True, exist_ok=True)
    fetched = 0
    for page in PAGES:
        try:
            stamps = snapshots(page)
        except Exception as e:  # noqa: BLE001
            log(f"CDX {page} failed: {e}")
            continue
        tag = page.split("/", 1)[1].replace("/", "_")
        for ts in stamps:
            f = CACHE / f"{tag}_{ts}.json"
            if f.exists():
                continue
            if a.limit and fetched >= a.limit:
                break
            time.sleep(a.delay)
            try:
                models = parse(flight_text(get(f"https://web.archive.org/web/{ts}id_/https://{page}")))
            except Exception as e:  # noqa: BLE001
                log(f"  {page} {ts} failed: {e}")
                continue
            if not models:  # layout not understood or a placeholder page: do not cache, retry on a later run
                log(f"  {page} {ts[:8]}: no models parsed")
                continue
            f.write_text(json.dumps({"page": page, "ts": ts, "models": models}, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
            fetched += 1
            log(f"  {page} {ts[:8]}: {len(models)} models")

    # merge: indexes per snapshot date, everything else = latest archived value
    # start from the saved archive so a lost or partial cache can never shrink it; cached snapshots are merged on top
    old = json.loads(OUT.read_text(encoding="utf8")) if OUT.exists() else {}
    snaps, idx, models = set(old.get("snapshots", [])), old.get("indexes", {}), old.get("models", {})
    files = sorted(CACHE.glob("*.json"), key=lambda p: p.stem.rsplit("_", 1)[1])
    slug2id = {}
    for f in files:
        for k, r in json.loads(f.read_text(encoding="utf8"))["models"].items():
            if not k.startswith("slug:") and r.get("slug"):
                slug2id[r["slug"]] = k
    for f in files:
        s = json.loads(f.read_text(encoding="utf8"))
        date = f"{s['ts'][:4]}-{s['ts'][4:6]}-{s['ts'][6:8]}"
        if s["models"]:
            snaps.add(date)
        for mid, r in s["models"].items():
            if mid.startswith("slug:"):
                mid = slug2id.get(mid[5:], mid)
            if r["idx"]:
                idx.setdefault(mid, {})[date] = r["idx"]
            m = models.setdefault(mid, {"firstArchived": date, "bench": {}, "price": {}, "speed": {}})
            m["firstArchived"] = min(m.get("firstArchived") or date, date)
            m["lastArchived"] = max(m.get("lastArchived") or date, date)
            for k in ("name", "short", "slug", "creator", "color", "released", "open", "reasoning", "context", "params", "active"):
                if r.get(k) is not None:
                    m[k] = r[k]
            for k in ("bench", "price", "speed"):
                m[k].update(r[k])
    out = {"source": "web.archive.org copies of artificialanalysis.ai", "snapshots": sorted(snaps), "indexes": idx, "models": models}
    tmp = OUT.with_name("." + OUT.name + ".tmp")
    tmp.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")
    tmp.replace(OUT)
    log(f"aa_archive.json: {len(models)} models from {len(snaps)} monthly snapshots ({fetched} fetched now)")


if __name__ == "__main__":
    main()
