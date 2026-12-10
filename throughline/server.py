"""Throughline's local server: the one-page app plus a tiny JSON API over the workspace. Listens on 127.0.0.1 only."""
import json
import mimetypes
import re
import secrets
import shutil
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import __version__
from .readers import request as reader

PKG = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent)) / "throughline"
STATIC, SCENARIOS = PKG / "static", PKG / "scenarios"


def home():
    """Where the program lives: beside Throughline.exe when built, the repository when run from source."""
    return Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else Path(__file__).resolve().parent.parent


WORKSPACE = home() / "workspace"
LOCK = threading.Lock()


def _meta(s, **extra):
    return {k: s.get(k) for k in ("id", "name", "short", "kind", "place", "story")} | extra


def scenarios():
    """The built-in sites, then the sites made on this computer (set up by hand or generated)."""
    out = []
    for f in sorted(SCENARIOS.glob("*.json")):
        out.append(_meta(json.loads(f.read_text(encoding="utf-8")), edited=(WORKSPACE / f.name).exists(), own=False))
    for f in sorted(WORKSPACE.glob("own-*.json")) if WORKSPACE.exists() else []:
        out.append(_meta(json.loads(f.read_text(encoding="utf-8")), edited=True, own=True))
    return out


def _sid(sid, new=False):
    if not re.fullmatch(r"[a-z0-9-]{1,60}", sid or ""):
        raise KeyError(sid)
    if (SCENARIOS / f"{sid}.json").is_file() or (sid.startswith("own-") and (new or (WORKSPACE / f"{sid}.json").is_file())):
        return f"{sid}.json"
    raise KeyError(sid)


def load(sid):
    name = _sid(sid)
    f = WORKSPACE / name
    if not f.exists():
        WORKSPACE.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(SCENARIOS / name, f)
    return json.loads(f.read_text(encoding="utf-8"))


def save(sid, data, new=False):
    name = _sid(sid, new)
    WORKSPACE.mkdir(parents=True, exist_ok=True)
    data["id"] = sid
    tmp = WORKSPACE / (name + ".tmp")
    tmp.write_text(json.dumps(data, indent=1), encoding="utf-8")
    tmp.replace(WORKSPACE / name)
    return {"saved": True, "id": sid}


def create(data):
    """A new site of the user's own (blank or generated); its id is made here."""
    base = re.sub(r"[^a-z0-9]+", "-", str(data.get("short") or data.get("name") or "site").lower()).strip("-")[:30] or "site"
    sid = f"own-{base}-{secrets.token_hex(3)}"
    return save(sid, data, new=True)


def reset(sid):
    name = _sid(sid)
    if sid.startswith("own-"):                    # a site of one's own has no starting state: reset removes it
        (WORKSPACE / name).unlink(missing_ok=True)
        return {"removed": True}
    (WORKSPACE / name).unlink(missing_ok=True)
    return load(sid)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        p = self.path.split("?")[0]
        try:
            if p == "/api/status":
                return self._send(200, {"app": "Throughline", "version": __version__, "workspace": str(WORKSPACE)})
            if p == "/api/scenarios":
                return self._send(200, scenarios())
            if p.startswith("/api/site/"):
                with LOCK:
                    return self._send(200, load(p.rsplit("/", 1)[1]))
            f = (STATIC / ("index.html" if p == "/" else p.lstrip("/"))).resolve()
            if STATIC.resolve() in f.parents and f.is_file():
                return self._send(200, f.read_bytes(), (mimetypes.guess_type(f.name)[0] or "application/octet-stream") + "; charset=utf-8")
            self._send(404, {"error": "not found"})
        except KeyError:
            self._send(404, {"error": "unknown site"})

    def do_POST(self):
        port = self.server.server_address[1]
        if self.headers.get("Origin") not in (None, f"http://127.0.0.1:{port}", f"http://localhost:{port}"):
            return self._send(403, {"error": "forbidden"})
        p = self.path.split("?")[0]
        n = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
            with LOCK:
                if p == "/api/read":                      # read a pasted or dropped request; nothing is kept
                    return self._send(200, reader.read(body.get("text", "")))
                if p == "/api/sites/new":
                    return self._send(200, create(body))
                if p.startswith("/api/site/"):
                    return self._send(200, save(p.rsplit("/", 1)[1], body))
                if p.startswith("/api/reset/"):
                    return self._send(200, reset(p.rsplit("/", 1)[1]))
            self._send(404, {"error": "not found"})
        except KeyError:
            self._send(404, {"error": "unknown site"})
        except ValueError as e:
            self._send(400, {"error": str(e)})


def start(port=0):
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f"http://127.0.0.1:{httpd.server_address[1]}/"
