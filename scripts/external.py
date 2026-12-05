"""Merge the external sources into the model list built by scrape_all.py.

- data/aa_archive.json (scripts/archive_aa.py): Artificial Analysis' own past data from the Wayback Machine, matched by AA's
  model UUID (exact). Fills benchmarks, prices, speed, parameters and context that the live site no longer shows, and adds
  models AA has removed.
- data/epoch.json (scripts/epoch.py): Epoch AI benchmarks and the Epoch Capabilities Index, matched by lab + normalised name
  + nearest release date. Epoch models with no Artificial Analysis counterpart (GPT-2, GPT-3, PaLM, LLaMA 1...) are added.
Every filled value is recorded in model["src"] so the UI can say where it came from.
"""
import json, re
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
MONTHS = set("jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august september october november december".split())
DROP = set("chat instruct it hf preview base model the latest exp experimental thinking reasoning non max xhigh high medium low minimal adaptive default fallback effort mode".split())
ORG = {"meta": "meta", "facebook": "meta", "google": "google", "deepmind": "google", "mistral": "mistral", "alibaba": "alibaba", "qwen": "alibaba",
       "deepseek": "deepseek", "anthropic": "anthropic", "openai": "openai", "xai": "xai", "spacexai": "xai", "x": "xai", "microsoft": "microsoft", "amazon": "amazon", "nvidia": "nvidia",
       "cohere": "cohere", "moonshot": "kimi", "kimi": "kimi", "zhipu": "zai", "z": "zai", "tii": "tii", "technology": "tii", "ai21": "ai21", "01": "01ai",
       "baidu": "baidu", "tencent": "tencent", "bytedance": "bytedance", "minimax": "minimax", "ibm": "ibm", "allen": "ai2", "ai2": "ai2", "stepfun": "stepfun"}


def org_key(s):
    w = re.findall(r"[a-z0-9]+", (s or "").lower())
    return ORG.get(w[0], w[0]) if w else ""


def core(name, strict=False):
    """Name tokens without dates and effort levels; the loose form also drops chat/instruct-style suffixes."""
    drop = DROP - {"chat", "instruct", "it", "hf", "base"} if strict else DROP
    toks = re.findall(r"[a-z]+|\d+(?:\.\d+)?", (name or "").lower().replace("'", " "))
    out, prev = [], ""
    for t in toks:
        if t in MONTHS or t in drop or re.fullmatch(r"(19|20)\d\d", t) or (prev in MONTHS and re.fullmatch(r"\d\d", t)) or re.fullmatch(r"0\d{3}|1[0-2]\d\d", t):
            prev = t
            continue
        out.append(t)
        prev = t
    return frozenset(out)


def days(a, b):
    try:
        return abs((date.fromisoformat(a[:10]) - date.fromisoformat(b[:10])).days)
    except (TypeError, ValueError):
        return 10_000


def blank(mid, slug, name, creator, released, open_w, source):
    return {"id": mid, "slug": slug, "family": slug, "familyName": None, "name": name, "short": name, "suffix": None, "creator": creator or "?",
            "color": None, "logo": None, "open": bool(open_w), "reasoning": False, "effort": None, "deprecated": True, "leaderboard": False,
            "featured": False, "released": released, "cutoff": None, "params": None, "active": None, "sizeClass": None, "license": None,
            "weights": None, "context": None, "modal": {}, "price": {}, "speed": {}, "tokens": None, "idx": {}, "bench": {}, "gone": True, "source": source}


PROVIDER_SLUG = re.compile(r"^[a-z0-9-]+_[a-z0-9-]")


def provider_base(a, by_slug):
    """The model an archived provider-endpoint row ('azure_gpt-4o-2024-08-06', 'google_gemini-1-5-pro_vertex') measured."""
    rest = a["slug"].split("_", 1)[1]
    base = re.sub(r"_(vertex|ai-studio|standard|latency-optimized)$", "", rest)
    for b in (base, base.replace("claude-35-", "claude-3-5-"), re.sub(r"-00\d$", "", base)):
        m = by_slug.get(b)
        if not m:
            continue
        first = a.get("firstArchived") or ""
        if m.get("released") and first and m["released"] > first:  # the slug now names a later version (deepseek-r1 = R1 0528)
            older = [o for s_, o in by_slug.items() if re.fullmatch(re.escape(b) + r"-\d{3,4}", s_) and (o.get("released") or "9") <= first]
            m = max(older, key=lambda o: o["released"]) if older else None
        if m:
            return m
    return None


def merge(models, seen_slugs, log):
    by_id = {m["id"]: m for m in models}
    # ---------------------------------------------------------------- AA archive (exact, by UUID)
    p = DATA / "aa_archive.json"
    arch = json.loads(p.read_text(encoding="utf8")) if p.exists() else {"models": {}, "indexes": {}}
    filled = added = 0
    by_slug = {m["slug"]: m for m in models}
    folded = 0
    for mid, a in arch["models"].items():
        m = by_id.get(mid) or (by_slug.get(mid[5:]) if mid.startswith("slug:") else None)
        via = None
        if m is None and PROVIDER_SLUG.match(a.get("slug") or ""):
            # an old per-provider endpoint row ("GPT-4o (Aug), Microsoft Azure"): its data belongs to the model itself
            m, via = provider_base(a, by_slug), a["slug"].split("_", 1)[0]
            if m is None:
                continue
            folded += 1
        if m is None:
            if not a.get("slug") or a["slug"] in seen_slugs or not (a["bench"] or arch["indexes"].get(mid)):
                continue
            m = blank(mid, a["slug"], a.get("name") or a["slug"], a.get("creator"), a.get("released"), a.get("open"), "archive")
            m["color"], m["lastSeen"] = a.get("color"), a.get("lastArchived")
            models.append(m)
            by_id[mid] = m
            seen_slugs.add(a["slug"])
            added += 1
        src = m.setdefault("src", {})
        for k, v in a["bench"].items():
            if k not in m["bench"]:
                m["bench"][k] = v
                src[k] = tag if via else "archive " + a["lastArchived"]
                filled += 1
        elo = [v.get("arenaElo") for _, v in sorted(arch["indexes"].get(mid, {}).items()) if v.get("arenaElo")]
        if elo and "chatbot-arena-elo" not in m["bench"]:
            m["bench"]["chatbot-arena-elo"] = elo[-1]
            src["chatbot-arena-elo"] = "archive (LMSYS Chatbot Arena Elo as shown by AA)"
        first_party = via is None or org_key(via) == org_key(m["creator"]) or (via == "google" and "gemini" in m["slug"])
        tag = "archive " + a["lastArchived"] + (f" ({via} endpoint)" if via else "")
        for k, v in (a["price"].items() if first_party else ()):
            if m["price"].get(k) is None:
                m["price"][k] = v
                src["price." + k] = tag
        for k, v in (a["speed"].items() if first_party else ()):
            if m["speed"].get(k) is None:
                m["speed"][k] = v
                src["speed." + k] = tag
        for k in ("params", "active", "context", "released"):
            if m.get(k) is None and a.get(k) is not None:
                m[k] = a[k]
                src[k] = "archive " + a["lastArchived"]
        if not via:
            m["archived"] = [a.get("firstArchived"), a.get("lastArchived")]
    log(f"AA archive: {filled} values filled, {added} models added, {folded} provider endpoint rows folded into their model")

    # ---------------------------------------------------------------- Epoch AI (lab + name + date)
    p = DATA / "epoch.json"
    if not p.exists():
        return {}
    ep = json.loads(p.read_text(encoding="utf8"))
    strict, loose = {}, {}
    for m in models:
        o = org_key(m["creator"])
        strict.setdefault((o, core(m["name"], True)), []).append(m)
        loose.setdefault((o, core(m["name"])), []).append(m)
    # candidate pairs (group, model, distance); a strict name match beats a loose one, then the nearest release date wins
    pairs = []
    for g, e in ep["groups"].items():
        o = org_key(e.get("org"))
        for rank, (idx, strict_mode) in enumerate(((strict, True), (loose, False))):
            cands = idx.get((o, core(g, strict_mode)), [])
            for v in e["versions"]:
                if cands:
                    break
                cands = idx.get((o, core(v, strict_mode)), [])
            if cands:
                for c in cands:
                    dd = days(c.get("released"), e.get("date")) if e.get("date") and c.get("released") else 200
                    if dd <= 400:
                        pairs.append((rank, dd, g, c["family"], c))
                break
    taken_fam, assigned = set(), {}
    for rank, dd, g, fam, c in sorted(pairs, key=lambda t: (t[0], t[1])):
        if g in assigned or fam in taken_fam:
            continue
        assigned[g] = fam
        taken_fam.add(fam)
    fam_models = {}
    for m in models:
        fam_models.setdefault(m["family"], []).append(m)
    matched = added = 0
    for g, e in ep["groups"].items():
        if g in assigned:
            best = fam_models[assigned[g]]  # every effort variant of the matched model family
            matched += 1
        else:
            s_ = "epoch-" + re.sub(r"[^a-z0-9]+", "-", g.lower()).strip("-")
            if s_ in seen_slugs:
                continue
            m = blank("epoch:" + g, s_, g, e.get("org"), (e.get("date") or "")[:10] or None, e.get("open"), "epoch")
            best = [m]
            models.append(m)
            seen_slugs.add(s_)
            added += 1
        for m in best:
            src = m.setdefault("src", {})
            m["epoch"] = g
            for k, v in e["bench"].items():
                if k not in m["bench"]:
                    m["bench"][k] = v
                    src[k] = "Epoch AI (" + g + ")"
            if e.get("eci") is not None:
                m["idx"]["eci"] = round(e["eci"], 2)
                src["eci"] = "Epoch AI (" + g + ")"
            if e.get("compute"):
                m["compute"] = e["compute"]
    log(f"Epoch AI: {matched} groups matched to existing models, {added} added")
    labels = {b["key"]: b["label"] for b in ep["benchmarks"]}

    # ---------------------------------------------------------------- Open LLM Leaderboard (exact, by Hugging Face repo)
    p = DATA / "openllm.json"
    if p.exists():
        ol = json.loads(p.read_text(encoding="utf8"))
        labels.update(ol["labels"])
        by_repo = {}
        for m in models:
            w = m.get("weights") or ""
            if "huggingface.co/" in w:
                by_repo.setdefault(w.split("huggingface.co/")[-1].strip("/").lower(), []).append(m)
        matched = added = 0
        for repo, r in ol["models"].items():
            targets = by_repo.get(repo)
            if not targets:
                if not r["official"]:
                    continue
                s_ = "hf-" + re.sub(r"[^a-z0-9]+", "-", repo).strip("-")
                if s_ in seen_slugs:
                    continue
                org, name = r["repo"].split("/", 1) if "/" in r["repo"] else ("?", r["repo"])
                m = blank("openllm:" + repo, s_, name, org, r.get("date"), True, "openllm")
                m["weights"] = "https://huggingface.co/" + r["repo"]
                if isinstance(r.get("params"), (int, float)) and r["params"] > 0:
                    m["params"] = round(r["params"], 2)
                targets = [m]
                models.append(m)
                seen_slugs.add(s_)
                added += 1
            else:
                matched += 1
            for m in targets:
                src = m.setdefault("src", {})
                for k, v in r["bench"].items():
                    if k not in m["bench"]:
                        m["bench"][k] = v
                        src[k] = "Open LLM Leaderboard (" + r["repo"] + ")"
        log(f"Open LLM Leaderboard: {matched} repos matched, {added} official models added")
    labels.update(merge_catalogs(models, log))
    return labels


# ---------------------------------------------------------------------------- open catalogs + community leaderboards
LAB_HINTS = (("claude", "anthropic"), ("gpt", "openai"), ("chatgpt", "openai"), ("o1", "openai"), ("o3", "openai"), ("o4", "openai"),
             ("gemini", "google"), ("gemma", "google"), ("grok", "xai"), ("llama", "meta"), ("deepseek", "deepseek"), ("qwen", "alibaba"),
             ("qwq", "alibaba"), ("mistral", "mistral"), ("codestral", "mistral"), ("magistral", "mistral"), ("devstral", "mistral"),
             ("kimi", "kimi"), ("glm", "zai"), ("command", "cohere"), ("minimax", "minimax"), ("nova", "amazon"), ("phi", "microsoft"))


def cat_key(name, strict):
    """core() of a name written in catalog style too: 'claude-opus-4-6' == 'Claude Opus 4.6', dates and 'experimental' dropped."""
    n = (name or "").lower().split("/")[-1]
    n = re.sub(r"\b20\d\d[-_]?\d\d[-_]?\d\d\b", " ", n)
    n = re.sub(r"[-_ ](0\d|1[0-2])[-_]\d\d\b", " ", n)
    n = re.sub(r"(?<=\d)[-_](?=\d\b)", ".", n).replace("experimental", "exp")
    n = re.sub(r"\bit\b", "instruct", n)  # Gemma-3-27B-IT == Gemma 3 27B Instruct
    return core(n, strict)


def lab_of(name):
    first = re.findall(r"[a-z]+", (name or "").lower().split("/")[-1])
    w = re.findall(r"[a-z]+\d?", (name or "").lower())
    for hint, lab in LAB_HINTS:
        if (first and first[0] == hint) or (w and w[0] == hint):
            return lab
    return ""


def merge_catalogs(models, log):
    """Fill missing metadata from models.dev / OpenRouter and add LMArena + Aider scores (data/catalogs.json, catalogs.py)."""
    p = DATA / "catalogs.json"
    if not p.exists():
        return {}
    cat = json.loads(p.read_text(encoding="utf8"))
    strict, loose, any_lab = {}, {}, {}
    for m in models:
        o = org_key(m["creator"])
        for idx, st in ((strict, True), (loose, False)):
            idx.setdefault((o, cat_key(m["name"], st)), []).append(m)
        any_lab.setdefault(cat_key(m["name"], True), []).append(m)

    def targets(lab, name, released=None, strict_only=False):
        o = org_key(lab) or lab_of(name)
        for idx, st in ((strict, True),) if strict_only else ((strict, True), (loose, False)):
            c = idx.get((o, cat_key(name, st)))
            if c:
                # a catalog entry released far from the model is another model with a recycled name
                return [m for m in c if not (released and m.get("released") and days(released, m["released"]) > 200)]
        if o and not name.lower().startswith(o):  # "nova-lite" (LiteLLM) == "Amazon Nova Lite" (AA)
            for idx, st in ((strict, True),) if strict_only else ((strict, True), (loose, False)):
                c = idx.get((o, cat_key(o + " " + name, st)))
                if c:
                    return [m for m in c if not (released and m.get("released") and days(released, m["released"]) > 200)]
        if not o:  # unknown lab (e.g. a bare LiveBench id): accept a name that only one lab uses
            c = any_lab.get(cat_key(name, True), [])
            if len({org_key(m["creator"]) for m in c}) == 1:
                return c
        return []

    filled = {}

    def put(m, field, value, label):
        src = m.setdefault("src", {})
        if "." in field:
            grp, k = field.split(".")
            if (m.get(grp) or {}).get(k) is not None:
                return
            m.setdefault(grp, {})[k] = value
        else:
            if m.get(field) not in (None, {}, ""):
                return
            m[field] = value
        src[field] = label
        filled[field] = filled.get(field, 0) + 1

    hit = {"models.dev": 0, "openrouter": 0, "litellm": 0}
    for source, label in (("models.dev", "models.dev"), ("openrouter", "OpenRouter"), ("litellm", "LiteLLM catalogue")):
        for r in cat.get(source, []):
            ts = targets(r["lab"], r["name"], r.get("released"))
            if not ts:
                ts = targets(r["lab"], r["id"], r.get("released"))
            hit[source] += bool(ts)
            tag = f"{label} ({r['id']})"
            for m in ts:
                for f in ("cutoff", "context", "maxOutput"):
                    if r.get(f):
                        put(m, f, r[f] if f != "cutoff" else str(r[f])[:10], tag)
                if r.get("released") and not m.get("released"):
                    put(m, "released", r["released"][:10], tag)
                if r.get("modal") and not m.get("modal"):
                    put(m, "modal", r["modal"], tag)
                if r.get("hf") and m.get("open") and not m.get("weights"):
                    put(m, "weights", "https://huggingface.co/" + r["hf"], tag)
                pr = m.setdefault("price", {})
                if pr.get("in") is None and pr.get("out") is None and r["price"].get("in") is not None and r["price"].get("out") is not None:
                    for k in ("in", "out", "cache"):
                        if r["price"].get(k) is not None:
                            put(m, "price." + k, r["price"][k], tag)
                    if pr.get("blended") is None:
                        put(m, "price.blended", round((3 * pr["in"] + pr["out"]) / 4, 4), tag + ", 3:1 blend")
    # Hugging Face repo metadata (hf_meta.py): exact, by the model's weights repo
    p2 = DATA / "hf_meta.json"
    if p2.exists():
        meta, n_hf = json.loads(p2.read_text(encoding="utf8")), 0
        for m in models:
            w = m.get("weights") or ""
            r = meta.get(w.split("huggingface.co/")[-1].strip("/")) if "huggingface.co/" in w else None
            if not r or r.get("error"):
                continue
            n_hf += 1
            tag = "Hugging Face (" + w.split("huggingface.co/")[-1].strip("/") + ")"
            if r.get("license"):
                put(m, "license", r["licenseName"] if r["license"] == "other" and r.get("licenseName") else r["license"], tag)
            if r.get("params"):
                put(m, "params", r["params"], tag)
            if r.get("context"):
                put(m, "context", r["context"], tag)
            if not m.get("modal") and r.get("pipeline"):
                put(m, "modal", {"imgIn": bool(r.get("imgIn")), "vidIn": False, "audioIn": False, "imgOut": False, "audioOut": False}, tag)
        log(f"catalogs: Hugging Face metadata for {n_hf} models")

    # Epoch AI models database: parameters and training facts (exact lab + name, release within 200 days)
    n_ep = 0
    for r in cat.get("epochModels", []):
        ts = targets(r["lab"], r["name"], r.get("released"), strict_only=True)
        if not ts:
            continue
        n_ep += 1
        tag = f"Epoch AI models database ({r['name']})"
        for m in ts:
            if r.get("params") and not m.get("params"):
                put(m, "params", r["params"], tag)
            if r.get("active") and not m.get("active") and r["active"] != r.get("params"):
                put(m, "active", r["active"], tag)
            if r.get("training") and not m.get("training"):
                put(m, "training", r["training"], tag)
            if r.get("released") and not m.get("released"):
                put(m, "released", r["released"], tag)
    log(f"catalogs: Epoch AI models database matched {n_ep} models")

    # leaderboards: an arena entry goes to the variant it measured -- same effort level, same dated version, same
    # thinking/non-thinking mode. Values for the other effort levels are left to the UI's labelled sibling fallback.
    order = ["minimal", "low", "medium", "high", "xhigh", "max"]

    def effort_of(name):
        w = re.findall(r"[a-z]+", name.lower())
        return next((e for e in reversed(order) if e in w), None)

    def entry_date(name):
        d = re.search(r"\b(20\d\d)-?(\d\d)-?(\d\d)\b", name)
        return f"{d[1]}-{d[2]}-{d[3]}" if d else None

    def thinking(name):
        n = name.lower()
        return False if re.search(r"non[- ]?(reasoning|thinking)|no[- ]thinking", n) else True if re.search(r"thinking|reasoning", n) else None

    scored = {}
    for source, label in (("lmarena", "LMArena"), ("livebench", "LiveBench"), ("aider", "Aider polyglot leaderboard")):
        for r in cat.get(source, []):
            cands = targets(r.get("lab") or "", r["name"], strict_only=True)  # "GPT-5 Chat" is not GPT-5
            if not cands and r.get("id"):
                cands = targets(r.get("lab") or "", r["id"], strict_only=True)
            t = thinking(r["name"])
            cands = [m for m in cands if t is None or (thinking(m["name"]) == t if thinking(m["name"]) is not None else not (t and m.get("reasoning") is False))]
            dte = entry_date(r["name"]) or (entry_date(r.get("command") or "") if source == "aider" else None)
            if dte:
                cands = [m for m in cands if not m.get("released") or days(dte, m["released"]) <= 60]
            elif len({(m.get("released") or "")[:7] for m in cands}) > 1 and max(days(a["released"], b["released"]) for a in cands for b in cands
                                                                               if a.get("released") and b.get("released")) > 60:
                continue  # undated entry, several dated versions of the model: cannot tell which one was measured
            eff = effort_of(r["name"])
            if eff:
                exact = [m for m in cands if (m.get("effort") or "").lower() == eff]
                if not exact and cands:
                    top = max(cands, key=lambda m: order.index(m["effort"].lower()) if (m.get("effort") or "").lower() in order else -1)
                    exact = [m for m in cands if m.get("effort") == top.get("effort")]
                cands = exact
            else:  # no effort stated: the model's default/unsuffixed entry, else its highest effort level (others borrow in the UI)
                plain = [m for m in cands if not m.get("effort") and thinking(m["name"]) is not False]  # not the "(Non-reasoning)" variant
                if not plain and cands:
                    top = max(cands, key=lambda m: order.index(m["effort"].lower()) if (m.get("effort") or "").lower() in order else -1)
                    plain = [m for m in cands if m.get("effort") == top.get("effort")]
                cands = plain
            when = cat.get("lmarenaPublished", {}) if source == "lmarena" else {}
            for m in cands:
                for k, v in r["bench"].items():
                    if m["bench"].get(k) is None or v > m["bench"][k] and (m.get("src") or {}).get(k, "").startswith(label):
                        m["bench"][k] = v
                        m.setdefault("src", {})[k] = f"{label} ({r['name']}, {when.get(k) or r.get('date')})"
                        scored[k] = scored.get(k, 0) + 1
                if source == "lmarena" and r.get("license") and not m.get("license"):
                    put(m, "license", r["license"], f"{label} ({r['name']})")
    log(f"catalogs: models.dev {hit['models.dev']}/{len(cat.get('models.dev', []))} and OpenRouter {hit['openrouter']}/{len(cat.get('openrouter', []))} entries matched; "
        f"filled {sum(filled.values())} values {filled}; scores {scored}")
    return cat.get("labels", {})
