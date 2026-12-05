"""Serve the site on the LAN. Stdlib only; only the site files are exposed (never .git, scripts or the cache).

    python3 scripts/serve.py            # 0.0.0.0:8765, or AAW_HOST / AAW_PORT

Small settings API, accepted only from loopback, private-LAN and Tailscale (100.64.0.0/10) addresses and only from this
site's own pages (Origin check):
    GET  /api/settings   which keys are configured (masked), last sync times
    POST /api/settings   {"apiKey": "..."} and/or {"hfToken": "..."} saves the Artificial Analysis API key / Hugging Face
                         token (empty string removes it); each is validated against its service first
    POST /api/sync       starts the sync service (systemd user unit aa-weights-sync.service) in the background
The key lives in AAW_ENV_FILE (default ~/.config/aa-weights/aa.env, mode 0600), the file the sync service, Server Panel's
config editor and `aa-weights set-api-key` use as well. It is never sent back to the browser.
"""
import http.server, ipaddress, json, os, re, subprocess, sys, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ALLOWED_DIRS = ("assets/", "docs/screenshots/", "tests/")
ALLOWED_FILES = {"index.html", "indexes.html", "weights.html", "LICENSE", "data/models.json", "data/models_v1.json", "data/all_models.json", "data/aa_archive.json", "data/live_history.json"}
ENV_FILE = Path(os.environ.get("AAW_ENV_FILE", Path.home() / ".config" / "aa-weights" / "aa.env"))
SYNC_UNIT = os.environ.get("AAW_SYNC_UNIT", "aa-weights-sync.service")
TAILSCALE = ipaddress.ip_network("100.64.0.0/10")
KEY_RE = re.compile(r"^[A-Za-z0-9_\-]{10,200}$")


def read_key(name="AA_API_KEY"):
    try:
        for line in ENV_FILE.read_text(encoding="utf8").splitlines():
            if line.startswith(name + "="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    except OSError:
        pass
    return ""


def write_key(key, name="AA_API_KEY"):
    ENV_FILE.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    lines = []
    try:
        lines = [l for l in ENV_FILE.read_text(encoding="utf8").splitlines() if not l.startswith(name + "=")]
    except OSError:
        pass
    if key:
        lines.append(f"{name}={key}")
    tmp = ENV_FILE.with_name("." + ENV_FILE.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf8") as f:
        f.write("\n".join(lines) + ("\n" if lines else ""))
    os.replace(tmp, ENV_FILE)


def check_key(key):
    """Returns the key's tier ('free', 'pro'...) or raises ValueError with a readable reason. Uses one API request."""
    req = urllib.request.Request("https://artificialanalysis.ai/api/v2/language/models/free?page_size=1",
                                 headers={"x-api-key": key, "User-Agent": "aa-weights settings check"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read()).get("tier") or "unknown"
    except urllib.error.HTTPError as e:
        raise ValueError("Artificial Analysis rejected this key" if e.code in (401, 403) else f"Artificial Analysis answered HTTP {e.code}")
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"could not reach Artificial Analysis: {e}")


def check_hf(token):
    """Validates a Hugging Face token (read access is enough); returns its kind or raises ValueError."""
    req = urllib.request.Request("https://huggingface.co/api/whoami-v2", headers={"Authorization": "Bearer " + token, "User-Agent": "aa-weights settings check"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return ((json.loads(r.read()).get("auth") or {}).get("accessToken") or {}).get("role") or "valid"
    except urllib.error.HTTPError as e:
        raise ValueError("Hugging Face rejected this token" if e.code in (401, 403) else f"Hugging Face answered HTTP {e.code}")
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"could not reach Hugging Face: {e}")


def masked(k):
    return (k[:5] + "…" + k[-4:]) if k else None


def mtime(p):
    try:
        return time.strftime("%Y-%m-%d %H:%M", time.localtime(Path(p).stat().st_mtime))
    except OSError:
        return None


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def allowed(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0].lstrip("/")
        if path in ("", "index.html"):
            return True
        if ".." in path or "\\" in path:
            return False
        return path in ALLOWED_FILES or path.startswith(ALLOWED_DIRS)

    def end_headers(self):
        p = self.path.split("?", 1)[0]
        self.send_header("Cache-Control", "no-cache" if p.endswith((".json", ".html", "/")) or p.startswith("/api/") else "max-age=300")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    # ------------------------------------------------------------ settings API
    def local_client(self):
        try:
            ip = ipaddress.ip_address(self.client_address[0])
        except ValueError:
            return False
        if ip.version == 6 and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        return ip.is_loopback or ip.is_private or ip in TAILSCALE

    def same_origin(self):
        origin = self.headers.get("Origin")
        return origin is None or origin.split("://", 1)[-1] == (self.headers.get("Host") or "")

    def json_reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def settings(self):
        key, hf = read_key(), read_key("HF_TOKEN")
        sync_state = subprocess.run(["systemctl", "--user", "is-active", SYNC_UNIT], capture_output=True, text=True).stdout.strip()
        return {"hasKey": bool(key), "masked": masked(key), "hasHf": bool(hf), "hfMasked": masked(hf), "envFile": str(ENV_FILE),
                "lastCatalogs": mtime(ROOT / "data" / "catalogs.json"),
                "lastSync": mtime(ROOT / "data" / "all_models.json"), "lastApi": mtime(ROOT / "data" / "cache" / "aa_api.json"),
                "lastBrowser": mtime(ROOT / "data" / "cache" / "aa_browser.json"), "syncRunning": sync_state in ("active", "activating")}

    def api(self, method):
        if not self.local_client():
            return self.json_reply(403, {"error": "settings are only available from the local network"})
        path = self.path.split("?", 1)[0]
        if method == "GET" and path == "/api/settings":
            return self.json_reply(200, self.settings())
        if method != "POST" or not self.same_origin():
            return self.json_reply(403 if method == "POST" else 405, {"error": "not allowed"})
        if path == "/api/settings":
            try:
                body = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 4096)) or b"{}")
            except ValueError:
                return self.json_reply(400, {"error": "bad JSON"})
            if "hfToken" in body:
                tok = str(body.get("hfToken") or "").strip()
                if tok and not KEY_RE.match(tok):
                    return self.json_reply(400, {"error": "that does not look like a Hugging Face token"})
                kind = None
                if tok:
                    try:
                        kind = check_hf(tok)
                    except ValueError as e:
                        return self.json_reply(400, {"error": str(e)})
                write_key(tok, "HF_TOKEN")
                if "apiKey" not in body:
                    return self.json_reply(200, {**self.settings(), "hfKind": kind})
            key = str(body.get("apiKey", "")).strip()
            if key and not KEY_RE.match(key):
                return self.json_reply(400, {"error": "that does not look like an API key"})
            tier = None
            if key:
                try:
                    tier = check_key(key)
                except ValueError as e:
                    return self.json_reply(400, {"error": str(e)})
            write_key(key)
            try:  # let the next sync fetch the API again with the new key
                (ROOT / "data" / "cache" / "aa_api.json").unlink()
            except OSError:
                pass
            return self.json_reply(200, {**self.settings(), "tier": tier})
        if path == "/api/sync":
            r = subprocess.run(["systemctl", "--user", "start", "--no-block", SYNC_UNIT], capture_output=True, text=True)
            return self.json_reply(200 if r.returncode == 0 else 500, {**self.settings(), "started": r.returncode == 0, "error": r.stderr.strip() or None})
        return self.json_reply(404, {"error": "unknown endpoint"})

    # ------------------------------------------------------------ static files
    def do_GET(self):
        if self.path.startswith("/api/"):
            return self.api("GET")
        if not self.allowed():
            self.send_error(404)
            return
        super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/"):
            return self.api("POST")
        self.send_error(405)

    def do_HEAD(self):
        if not self.allowed():
            self.send_error(404)
            return
        super().do_HEAD()

    def list_directory(self, path):
        self.send_error(404)

    def log_message(self, fmt, *args):
        if os.environ.get("AAW_ACCESS_LOG"):
            sys.stderr.write("%s %s\n" % (self.address_string(), fmt % args))


def main():
    host, port = os.environ.get("AAW_HOST", "0.0.0.0"), int(os.environ.get("AAW_PORT", "8765"))
    srv = http.server.ThreadingHTTPServer((host, port), Handler)
    print(f"serving {ROOT} on http://{host}:{port}/ (indexes: /indexes.html)", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
