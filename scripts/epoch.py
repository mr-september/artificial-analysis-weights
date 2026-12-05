"""Epoch AI benchmarking hub -> data/epoch.json (CC BY 4.0, credit: Epoch AI, 'Capabilities & benchmarking', epoch.ai/benchmarks).

Epoch publishes ~90 benchmarks (classic ones like MMLU, GSM8K, HellaSwag, BBH, ARC and modern ones like GPQA Diamond,
FrontierMath, ARC-AGI, METR time horizons) for ~1,300 model versions back to GPT-2, plus the Epoch Capabilities Index (ECI),
a single score comparable across eras. This fills the gaps Artificial Analysis leaves for older models.

Output, keyed by Epoch model group (e.g. "GPT-3.5 Turbo (Jan 2024)"):
  {org, date, open, compute, eci, versions: [...], bench: {"epoch-mmlu": 70.0, ...}}  (scores in %)
and the benchmark list with labels. Downloaded at most once a week (data/cache/epoch_benchmark_data.zip). Stdlib only.
"""
import csv, io, json, re, sys, time, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
ZIP = DATA / "cache" / "epoch_benchmark_data.zip"
OUT = DATA / "epoch.json"
URL = "https://epoch.ai/data/benchmark_data.zip"
UA = "Mozilla/5.0 (aa-weights data refresh)"


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def slug(s):
    return "epoch-" + re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def fnum(v):
    try:
        return float(str(v).strip().rstrip("%"))
    except ValueError:
        return None


def main(max_age_days=7):
    ZIP.parent.mkdir(parents=True, exist_ok=True)
    if not ZIP.exists() or time.time() - ZIP.stat().st_mtime > max_age_days * 86400:
        try:
            raw = urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": UA}), timeout=120).read()
            zipfile.ZipFile(io.BytesIO(raw)).testzip()
            ZIP.write_bytes(raw)
            log(f"epoch: downloaded {len(raw) // 1024} KB")
        except Exception as e:  # noqa: BLE001
            if not ZIP.exists():
                log(f"epoch: download failed ({e}) and no cached copy; skipping")
                return
            log(f"epoch: download failed ({e}); using the cached copy")
    z = zipfile.ZipFile(ZIP)
    names = {Path(n).name: n for n in z.namelist()}
    rd = lambda name: list(csv.DictReader(io.TextIOWrapper(z.open(names[name]), encoding="utf8", errors="replace")))  # noqa: E731

    meta = {r["model_version"].strip(): r for r in rd("model_metadata.csv")}
    groups = {}

    def group_of(version, row=None):
        m = meta.get(version.strip())
        g = (m or {}).get("model_group") or (row or {}).get("Model version") or version
        e = groups.setdefault(g.strip(), {"versions": [], "bench": {}})
        if version.strip() not in e["versions"]:
            e["versions"].append(version.strip())
        src = m or {}
        e.setdefault("org", src.get("organization") or (row or {}).get("Organization"))
        e.setdefault("date", src.get("date") or (row or {}).get("Release date"))
        acc = src.get("accessibility") or ""
        e.setdefault("open", "open weights" in acc.lower())
        comp = fnum(src.get("training_compute_flop") or (row or {}).get("Training compute (FLOP)") or "")
        if comp and not e.get("compute"):
            e["compute"] = comp
        return e

    benches = []
    for b in rd("benchmark_metadata.csv"):
        f, col = b.get("source_file"), b.get("score_column")
        if not f or not col or f not in names:
            continue
        scale = fnum(b.get("scale")) or 1.0
        key, n = slug(b["benchmark"]), 0
        for row in rd(f):
            v = fnum(row.get(col, ""))
            ver = (row.get("Model version") or "").strip()
            if v is None or not ver:
                continue
            pct = round(v * scale * 100, 2)
            e = group_of(ver, row)
            if pct > e["bench"].get(key, -1e9):  # best version of the group
                e["bench"][key] = pct
            n += 1
        if n:
            benches.append({"key": key, "label": b["benchmark"] + " (Epoch)", "n": n, "eci": b.get("in_eci") == "True"})
    for r in rd("eci_scores.csv"):
        g = groups.setdefault(r["Model"].strip(), {"versions": [], "bench": {}})
        g["eci"] = fnum(r["eci"])
        g.setdefault("org", r.get("Organization"))
        g.setdefault("date", r.get("date"))
        g.setdefault("open", "open" in (r.get("Model accessibility") or "").lower())
        for v in (r.get("model_versions") or "").replace(";", ",").split(","):
            if v.strip() and v.strip() not in g["versions"]:
                g["versions"].append(v.strip())
    groups = {k: v for k, v in groups.items() if v["bench"] or v.get("eci") is not None}
    out = {"source": "Epoch AI, 'Capabilities & benchmarking', epoch.ai/benchmarks (CC BY 4.0)", "benchmarks": sorted(benches, key=lambda b: -b["n"]), "groups": groups}
    tmp = OUT.with_name("." + OUT.name + ".tmp")
    tmp.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf8")
    tmp.replace(OUT)
    log(f"epoch.json: {len(groups)} model groups, {len(benches)} benchmarks, {sum(1 for g in groups.values() if g.get('eci') is not None)} with ECI")


if __name__ == "__main__":
    main()
