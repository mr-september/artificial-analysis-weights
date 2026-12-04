"""Serve the site on the LAN. Stdlib only; only the site files are exposed (never .git, scripts or the cache).

    python3 scripts/serve.py            # 0.0.0.0:8765, or AAW_HOST / AAW_PORT
"""
import http.server, os, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ALLOWED_DIRS = ("assets/", "docs/screenshots/", "tests/")
ALLOWED_FILES = {"index.html", "indexes.html", "weights.html", "LICENSE", "data/models.json", "data/models_v1.json", "data/all_models.json", "data/aa_archive.json"}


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
        self.send_header("Cache-Control", "no-cache" if p.endswith((".json", ".html", "/")) else "max-age=300")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def do_GET(self):
        if not self.allowed():
            self.send_error(404)
            return
        super().do_GET()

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
