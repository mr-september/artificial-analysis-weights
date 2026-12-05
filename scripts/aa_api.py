"""Artificial Analysis Data API (official) -> data/cache/aa_api.json.

Needs an API key in the environment variable AA_API_KEY (create one at https://artificialanalysis.ai/api-key-management-redirect).
The sync service reads it from ~/.config/aa-weights/aa.env, which the web UI's Settings dialog, Server Panel's config editor
and `aa-weights set-api-key` all write. Without a key this does nothing.

The free tier (100 requests a day) serves /language/models/free: Intelligence Index, the six capability indexes, cost to run
the index, prices and speed. If the key has a paid tier, /language/models (every evaluation) is used instead. A run makes a
handful of requests and is skipped if the cached copy is less than 20 hours old. Attribution: data from Artificial Analysis.
"""
import json, os, sys, time, urllib.error, urllib.request
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
OUT = DATA / "cache" / "aa_api.json"
BASE = "https://artificialanalysis.ai/api/v2"
UA = "aa-weights data refresh"


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def get(path, key):
    req = urllib.request.Request(BASE + path, headers={"x-api-key": key, "User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read()), r.headers.get("X-RateLimit-Remaining")


def fetch_all(path, key):
    rows, page, remaining = [], 1, None
    while True:
        body, remaining = get(f"{path}?page={page}&page_size=200", key)
        rows += body.get("data", [])
        pg = body.get("pagination") or {}
        if not pg.get("has_more") or page >= 20:
            return rows, body.get("tier"), remaining
        page += 1
        time.sleep(1)


def main(max_age_hours=20):
    key = os.environ.get("AA_API_KEY", "").strip()
    if not key:
        log("AA API: no AA_API_KEY configured; skipping")
        return
    if OUT.exists() and time.time() - OUT.stat().st_mtime < max_age_hours * 3600:
        log("AA API: cached copy is recent; skipping")
        return
    rows, tier, remaining = None, None, None
    for path in ("/language/models", "/language/models/free"):  # full data if the key's tier allows it
        try:
            rows, tier, remaining = fetch_all(path, key)
            break
        except urllib.error.HTTPError as e:
            if e.code in (401, 403) and path.endswith("/models"):
                continue
            log(f"AA API: {path} failed: HTTP {e.code}" + (" (invalid key?)" if e.code == 401 else ""))
            return
        except Exception as e:  # noqa: BLE001
            log(f"AA API: {path} failed: {e}")
            return
    if not rows:
        log("AA API: no rows returned")
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUT.with_name("." + OUT.name + ".tmp")
    tmp.write_text(json.dumps({"fetched": time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime()), "tier": tier, "models": rows}, separators=(",", ":"), ensure_ascii=False), encoding="utf8")
    tmp.replace(OUT)
    log(f"AA API ({tier} tier): {len(rows)} models; requests left today: {remaining}")


if __name__ == "__main__":
    main(max_age_hours=0)
