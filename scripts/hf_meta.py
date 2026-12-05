"""Hugging Face repo metadata for every open-weights model with a repo link -> data/hf_meta.json.

For each repo: license, total parameters (safetensors header), context length (config.json), input modalities (pipeline
tag / vision config), creation date. A released checkpoint does not change, so a repo is fetched once and kept for good;
a repo that failed (private, deleted, rate limit) is retried after 30 days. Uses HF_TOKEN when set (higher rate limits).
external.py fills only values the model does not have yet, and records the source.
"""
import json, sys, time
from pathlib import Path

import hf

DATA = Path(__file__).resolve().parent.parent / "data"
OUT = DATA / "hf_meta.json"
CTX_KEYS = ("max_position_embeddings", "n_positions", "max_sequence_length", "seq_length", "max_seq_len", "model_max_length", "n_ctx")
VISION = ("image-text-to-text", "visual-question-answering", "image-to-text", "video-text-to-text", "any-to-any")


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def context_of(cfg):
    if not isinstance(cfg, dict):
        return None
    for c in (cfg, cfg.get("text_config") or {}, cfg.get("llm_config") or {}, cfg.get("language_config") or {}):
        for k in CTX_KEYS:
            v = c.get(k)
            if isinstance(v, int) and 512 <= v <= 50_000_000:
                rs = c.get("rope_scaling") or {}
                f = rs.get("factor") if isinstance(rs, dict) and rs.get("type", rs.get("rope_type")) in ("yarn", "dynamic", "longrope") else None
                orig = rs.get("original_max_position_embeddings") if isinstance(rs, dict) else None
                return int(orig * f) if f and orig and orig * f > v else v
    return None


def fetch(repo):
    d = hf.get(f"models/{repo}")
    if not d:
        return None
    cfg = hf.config(repo)
    st = d.get("safetensors") or {}
    card = d.get("cardData") or {}
    tag = d.get("pipeline_tag")
    vision = tag in VISION or bool(isinstance(cfg, dict) and (cfg.get("vision_config") or cfg.get("visual")))
    return {"license": card.get("license") or next((t[8:] for t in d.get("tags", []) if t.startswith("license:")), None),
            "licenseName": card.get("license_name"), "params": round(st["total"] / 1e9, 3) if st.get("total") else None,
            "context": context_of(cfg), "pipeline": tag, "imgIn": vision, "created": (d.get("createdAt") or "")[:10] or None,
            "gated": d.get("gated") or False, "t": int(time.time())}


def main(repos, budget=400):
    old = json.loads(OUT.read_text(encoding="utf8")) if OUT.exists() else {}
    now, n, failed = time.time(), 0, 0
    for repo in sorted(set(repos)):
        e = old.get(repo)
        if e and (not e.get("error") or now - e.get("t", 0) < 30 * 86400):
            continue
        if n >= budget:  # spread a large first run over several daily syncs
            break
        n += 1
        try:
            r = fetch(repo)
        except Exception:  # noqa: BLE001
            r = None
        old[repo] = r or {"error": True, "t": int(now)}
        failed += r is None
        time.sleep(0.25)
        if n % 50 == 0:
            OUT.write_text(json.dumps(old, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")
            log(f"hf_meta: {n} repos fetched")
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(old, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")
    tmp.replace(OUT)
    log(f"hf_meta: {n} repos fetched now ({failed} unavailable), {len(old)} known")
