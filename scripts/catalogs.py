"""Open model catalogs and community leaderboards -> data/catalogs.json (no API keys needed).

- models.dev (github.com/sst/models.dev, MIT): curated per-provider model metadata. Only first-party providers are used
  (Anthropic's entry for Claude, OpenAI's for GPT...), so prices are the lab's own list prices. Gives knowledge cutoff,
  release date, context/output limits, input/output modalities, open-weights flag and USD per 1M tokens.
- OpenRouter /api/v1/models (public): context length, modalities, Hugging Face repo of open models, list prices of the
  model's own lab when it is the only provider route ("org/model" ids; "~org" aliases and router pseudo-models skipped).
- LMArena leaderboard (huggingface.co/datasets/lmarena-ai/leaderboard-dataset, official): human-preference Elo for
  text, webdev, vision, search and document arenas ("overall" category of the latest published leaderboard), plus license.
- LiveBench (livebench.ai, contamination-free, questions refreshed every release): the latest LiveBench 2.0 release
  (overall + category scores, the site's own weighting) and the last release of the original suite for older models.
  There is no documented API; the site publishes these CSV/JSON files openly and the release ids come from its bundle.
- LiteLLM's model catalogue (github.com/BerriAI/litellm, MIT): list prices, context and output limits and modality flags of
  ~7,000 API model ids, including long-deprecated ones (gpt-4-0613, claude-2.1...). First-party providers only.
- Epoch AI "AI Models" database (epoch.ai/data/ai-models, CC BY): parameters, active parameters, training compute, dataset
  size, hardware and country for notable models back to the 1950s; used for the language models in the list.
- Aider polyglot leaderboard (github.com/Aider-AI/aider): percent of 225 Exercism coding tasks solved in two tries.

external.py matches these records to the model list by lab + normalised name and only fills values that are missing;
every filled value is recorded in model["src"]. Each download is best-effort: on failure the previous file is kept.
"""
import json, os, sys, time, urllib.parse, urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
OUT = DATA / "catalogs.json"
UA = "Mozilla/5.0 (aa-weights data refresh)"
MODELS_DEV = "https://models.dev/api.json"
OPENROUTER = "https://openrouter.ai/api/v1/models"
LMARENA = ("https://datasets-server.huggingface.co/filter?dataset=lmarena-ai/leaderboard-dataset&config={}&split=latest&offset={}&length=100&where="
           + urllib.parse.quote("\"category\"='overall'"))
LIVEBENCH = "https://livebench.ai"
LITELLM = "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json"
EPOCH_MODELS = "https://epoch.ai/data/all_ai_models.csv"
LITELLM_FIRST_PARTY = {"openai": "openai", "anthropic": "anthropic", "gemini": "google", "vertex_ai-language-models": "google", "mistral": "mistral",
                       "deepseek": "deepseek", "xai": "xai", "cohere_chat": "cohere", "cohere": "cohere", "moonshot": "kimi", "dashscope": "alibaba",
                       "zai": "zai", "minimax": "minimax", "perplexity": "perplexity", "ai21": "ai21", "amazon_nova": "amazon"}
AIDER = "https://raw.githubusercontent.com/Aider-AI/aider/main/aider/website/_data/polyglot_leaderboard.yml"
# models.dev provider id -> lab (first-party APIs only)
FIRST_PARTY = {"anthropic": "anthropic", "openai": "openai", "google": "google", "mistral": "mistral", "deepseek": "deepseek", "xai": "xai",
               "moonshotai": "kimi", "zhipuai": "zai", "alibaba": "alibaba", "cohere": "cohere", "minimax": "minimax", "stepfun": "stepfun",
               "meta": "meta", "nvidia": "nvidia", "perplexity": "perplexity", "inception": "inception"}
# OpenRouter id prefix -> lab
OR_ORG = {"meta-llama": "meta", "mistralai": "mistral", "z-ai": "zai", "x-ai": "xai", "qwen": "alibaba", "moonshotai": "kimi",
          "bytedance-seed": "bytedance", "amazon": "amazon", "microsoft": "microsoft", "ibm-granite": "ibm", "allenai": "ai2", "nousresearch": "nous"}
ARENAS = {"text": "lmarena-text", "webdev": "lmarena-webdev", "vision": "lmarena-vision", "search": "lmarena-search", "document": "lmarena-document"}
LABELS = {"livebench-overall": "LiveBench 2.0 overall", "livebench-v1-overall": "LiveBench (original suite) overall",
          "lmarena-text": "LMArena Text Elo", "lmarena-webdev": "LMArena WebDev Elo", "lmarena-vision": "LMArena Vision Elo",
          "lmarena-search": "LMArena Search Elo", "lmarena-document": "LMArena Document Elo", "aider-polyglot": "Aider Polyglot (pass@2)"}


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def get(url, raw=False, tries=4):
    err = None
    for k in range(tries):
        try:
            headers = {"User-Agent": UA}
            if "huggingface.co" in url and os.environ.get("HF_TOKEN"):  # optional: higher Hugging Face rate limits
                headers["Authorization"] = "Bearer " + os.environ["HF_TOKEN"]
            b = urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90).read()
            return b.decode("utf8") if raw else json.loads(b)
        except Exception as e:  # noqa: BLE001
            err = e
            time.sleep(30 * (k + 1) if "429" in str(e) else 3 * (k + 1))
    raise RuntimeError(f"{url}: {err}")


def mods(inputs, outputs):
    i, o = set(inputs or ()), set(outputs or ())
    return {"imgIn": "image" in i, "vidIn": "video" in i, "audioIn": "audio" in i, "imgOut": "image" in o, "audioOut": "audio" in o}


def per_m(v, scale=1.0):
    try:
        f = float(v) * scale
    except (TypeError, ValueError):
        return None
    return round(f, 4) if f > 0 else None


def models_dev():
    out, md = [], get(MODELS_DEV)
    for pid, lab in FIRST_PARTY.items():
        p = md.get(pid) or {}
        for mid, m in (p.get("models") or {}).items():
            c, lim, mo = m.get("cost") or {}, m.get("limit") or {}, m.get("modalities") or {}
            out.append({"lab": lab, "id": mid, "name": m.get("name") or mid, "released": m.get("release_date"), "cutoff": m.get("knowledge"),
                        "context": lim.get("context"), "maxOutput": lim.get("output"), "open": m.get("open_weights"),
                        "modal": mods(mo.get("input"), mo.get("output")) if mo else None,
                        "price": {k: v for k, v in (("in", per_m(c.get("input"))), ("out", per_m(c.get("output"))), ("cache", per_m(c.get("cache_read")))) if v}})
    return out


def openrouter():
    out = []
    for m in get(OPENROUTER)["data"]:
        org, _, rest = m["id"].partition("/")
        if not rest or org.startswith("~") or org in ("openrouter", "stealth"):
            continue
        a, p = m.get("architecture") or {}, m.get("pricing") or {}
        out.append({"lab": OR_ORG.get(org, org), "id": m["id"], "name": (m.get("name") or rest).split(": ", 1)[-1], "released": time.strftime("%Y-%m-%d", time.gmtime(m["created"])) if m.get("created") else None,
                    "cutoff": m.get("knowledge_cutoff"), "context": m.get("context_length"), "maxOutput": (m.get("top_provider") or {}).get("max_completion_tokens"),
                    "open": m.get("is_open_weight"), "hf": m.get("hugging_face_id") or None, "modal": mods(a.get("input_modalities"), a.get("output_modalities")),
                    "price": {k: v for k, v in (("in", per_m(p.get("prompt"), 1e6)), ("out", per_m(p.get("completion"), 1e6)), ("cache", per_m(p.get("input_cache_read"), 1e6))) if v}})
    return out


def lmarena():
    out, published = {}, {}
    for cfg, key in ARENAS.items():
        off = 0
        while True:
            page = get(LMARENA.format(cfg, off))
            for r in (x["row"] for x in page["rows"]):
                if r.get("category") != "overall" or r.get("rating") is None:
                    continue
                e = out.setdefault((r.get("organization") or "").lower() + "|" + r["model_name"], {"lab": (r.get("organization") or "").lower(), "name": r["model_name"],
                                                                                                   "license": r.get("license"), "bench": {}, "votes": {}})
                e["bench"][key] = round(r["rating"], 1)
                e["votes"][key] = int(r.get("vote_count") or 0)
                published[key] = r.get("leaderboard_publish_date")
            off += 100
            if off >= page.get("num_rows_total", 0) or not page["rows"]:
                break
            time.sleep(2)
    return list(out.values()), published


def _num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def livebench():
    import csv, io, re
    page = get(LIVEBENCH + "/", raw=True)
    bundle = get(LIVEBENCH + "/" + re.search(r'src="\.?/?(static/js/main\.[0-9a-f]+\.js)"', page)[1], raw=True)
    v2 = json.loads(re.search(r"\bYt=(\[[^\]]*\])", bundle)[1])
    v1 = json.loads(re.search(r'\ben=\[\.\.\.(\["20[^\]]*\])', bundle)[1])
    meta = {m[1]: (m[2], m[3]) for m in re.finditer(r'"([^"]+)":\{url:"[^"]*",(?:huggingface:"[^"]*",)?organization:"([^"]+)",displayName:"([^"]+)"', bundle)}
    out = {}

    def add(model, key, value, release):
        org, disp = meta.get(model, ("", model))
        e = out.setdefault(model, {"lab": org.lower(), "name": disp, "id": model, "date": release, "bench": {}})
        e["bench"][key] = round(value, 1)

    def scores(table, cats, weights):
        for r in csv.DictReader(io.StringIO(table)):
            per = {}
            for cat, cols in cats.items():
                vals = [_num(r.get(c)) for c in cols]
                if vals and all(v is not None for v in vals):
                    per[cat] = sum(vals) / len(vals)
            yield r["model"], per, (sum(v * weights.get(c, 1) for c, v in per.items()) / sum(weights.get(c, 1) for c in per)
                                    if len(per) == len(cats) else None)

    # LiveBench 2.0: newest release
    rel = v2[-1]
    cats = get(f"{LIVEBENCH}/data/{rel}/categories.json")
    weights = cats.pop("_overall_weights", {}) or {}
    date = f"{rel[:4]}-{rel[4:6]}-{rel[6:]}"
    for model, per, overall in scores(get(f"{LIVEBENCH}/data/{rel}/table.csv", raw=True), cats, weights):
        if overall is not None:
            add(model, "livebench-overall", overall, date)
        for cat, v in per.items():
            k = "livebench-" + re.sub(r"[^a-z0-9]+", "-", cat.lower()).strip("-")
            LABELS.setdefault(k, f"LiveBench 2.0: {cat}")
            add(model, k, v, date)
    # original suite: last release, overall = mean of the category averages (as the site computed it)
    d1 = v1[-1].replace("-", "_")
    for model, _, overall in scores(get(f"{LIVEBENCH}/v1/table_{d1}.csv", raw=True), get(f"{LIVEBENCH}/v1/categories_{d1}.json"), {}):
        if overall is not None:
            add(model, "livebench-v1-overall", overall, v1[-1])
    return list(out.values())


def litellm():
    import re
    out = []
    for mid, v in get(LITELLM).items():
        if not isinstance(v, dict) or v.get("mode") != "chat":
            continue
        prov = v.get("litellm_provider")
        if prov in ("bedrock", "bedrock_converse") and re.match(r"^(us\.|eu\.|apac\.)?amazon\.", mid):  # Amazon's own models are sold on Bedrock
            prov, mid_name = "amazon_nova", re.sub(r"^(us\.|eu\.|apac\.)?amazon\.|-v\d+(:\d+)?$", "", mid)
        elif prov not in LITELLM_FIRST_PARTY:
            continue
        else:
            mid_name = mid
        name = mid_name.split("/")[-1]
        mods_in = [k for k, f in (("image", "supports_vision"), ("audio", "supports_audio_input"), ("video", "supports_video_input")) if v.get(f)]
        out.append({"lab": LITELLM_FIRST_PARTY[prov], "id": mid, "name": name, "released": None, "cutoff": None,
                    "context": v.get("max_input_tokens") or (v.get("max_tokens") if (v.get("max_tokens") or 0) > 16384 else None), "maxOutput": v.get("max_output_tokens"),
                    "open": None, "modal": mods(["text", *mods_in], ["text", *(["audio"] if v.get("supports_audio_output") else [])]),
                    "deprecated": v.get("deprecation_date"),
                    "price": {k: x for k, x in (("in", per_m(v.get("input_cost_per_token"), 1e6)), ("out", per_m(v.get("output_cost_per_token"), 1e6)),
                                                ("cache", per_m(v.get("cache_read_input_token_cost"), 1e6))) if x}})
    return sorted(out, key=lambda r: bool(re.match(r"^(eu|apac|jp|au|ca)\.", r["id"])))  # list (US) prices first: values only fill gaps


def epoch_models():
    import csv, io
    out = []
    for r in csv.DictReader(io.StringIO(get(EPOCH_MODELS, raw=True))):
        if "Language" not in (r.get("Domain") or "") and "Multimodal" not in (r.get("Domain") or ""):
            continue
        p, a = _num(r.get("Parameters")), _num(r.get("Active parameters"))
        rec = {"lab": (r.get("Organization") or "").split(",")[0].strip().lower(), "name": r["Model"], "released": (r.get("Publication date") or "")[:10] or None,
               "params": round(p / 1e9, 3) if p else None, "active": round(a / 1e9, 3) if a else None,
               "training": {k: v for k, v in (("computeFlop", _num(r.get("Training compute (FLOP)"))), ("datasetSize", _num(r.get("Training dataset size (total)"))),
                                              ("hardware", r.get("Training hardware") or None), ("hardwareCount", _num(r.get("Hardware quantity"))),
                                              ("hours", _num(r.get("Training time (hours)"))), ("costUsd2023", _num(r.get("Training compute cost (2023 USD)"))),
                                              ("country", r.get("Country (of organization)") or None), ("baseModel", r.get("Base model") or None)) if v},
               "accessibility": r.get("Model accessibility") or None, "hf": r.get("Hugging Face developer id") or None, "link": r.get("Link") or None}
        if rec["params"] or rec["training"]:
            out.append(rec)
    return out


def aider():
    import yaml  # PyYAML (present on the host); only this source needs it
    best = {}
    for r in yaml.safe_load(get(AIDER, raw=True)) or []:
        name, v = (r.get("model") or "").strip(), r.get("pass_rate_2")
        if name and isinstance(v, (int, float)) and v > best.get(name, (-1, ""))[0]:
            best[name] = (v, str(r.get("date") or ""), r.get("command") or "")
    return [{"name": n, "date": d, "command": c, "bench": {"aider-polyglot": round(v, 1)}} for n, (v, d, c) in best.items()]


def main(max_age_days=1):
    old = json.loads(OUT.read_text(encoding="utf8")) if OUT.exists() else {}
    if old and time.time() - OUT.stat().st_mtime < max_age_days * 86400 - 3600:
        return
    out = dict(old)
    for name, fn in (("models.dev", models_dev), ("openrouter", openrouter),
                     ("lmarena", lmarena), ("livebench", livebench), ("aider", aider), ("litellm", litellm),
                     ("epochModels", epoch_models)):
        try:
            res = fn()
            if name == "lmarena":
                res, out["lmarenaPublished"] = res
            if res:
                out[name] = res
                log(f"catalogs: {name} {len(res)} records")
        except Exception as e:  # noqa: BLE001
            log(f"catalogs: {name} download failed ({e}); keeping the previous data")
    out["labels"] = {**old.get("labels", {}), **LABELS}
    out["generated"] = time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime())
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")
    tmp.replace(OUT)


if __name__ == "__main__":
    main(max_age_days=0)
