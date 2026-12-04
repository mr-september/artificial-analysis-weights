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


def merge(models, seen_slugs, log):
    by_id = {m["id"]: m for m in models}
    # ---------------------------------------------------------------- AA archive (exact, by UUID)
    p = DATA / "aa_archive.json"
    arch = json.loads(p.read_text(encoding="utf8")) if p.exists() else {"models": {}, "indexes": {}}
    filled = added = 0
    by_slug = {m["slug"]: m for m in models}
    for mid, a in arch["models"].items():
        m = by_id.get(mid) or (by_slug.get(mid[5:]) if mid.startswith("slug:") else None)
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
                src[k] = "archive " + a["lastArchived"]
                filled += 1
        elo = [v.get("arenaElo") for _, v in sorted(arch["indexes"].get(mid, {}).items()) if v.get("arenaElo")]
        if elo and "chatbot-arena-elo" not in m["bench"]:
            m["bench"]["chatbot-arena-elo"] = elo[-1]
            src["chatbot-arena-elo"] = "archive (LMSYS Chatbot Arena Elo as shown by AA)"
        for k, v in a["price"].items():
            if m["price"].get(k) is None:
                m["price"][k] = v
                src["price." + k] = "archive " + a["lastArchived"]
        for k, v in a["speed"].items():
            if m["speed"].get(k) is None:
                m["speed"][k] = v
                src["speed." + k] = "archive " + a["lastArchived"]
        for k in ("params", "active", "context", "released"):
            if m.get(k) is None and a.get(k) is not None:
                m[k] = a[k]
                src[k] = "archive " + a["lastArchived"]
        m["archived"] = [a.get("firstArchived"), a.get("lastArchived")]
    log(f"AA archive: {filled} values filled, {added} models added")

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
    return labels
