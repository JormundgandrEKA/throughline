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


from . import store
from .readers import schedule, impact

def database():
    return store.connect(WORKSPACE, SCENARIOS)

def scenarios():
    with database() as db:
        saved={i:json.loads(p) for i,p in db.execute('SELECT id,profile FROM sites ORDER BY id')}
        out=[]
        for f in sorted(SCENARIOS.glob('*.json')):
            out.append(_meta(saved.get(f.stem) or json.loads(f.read_text(encoding='utf8')),edited=f.stem in saved,own=False))
        return out+[_meta(s,edited=True,own=True) for i,s in saved.items() if i.startswith('own-')]

def seed(sid):
    if not re.fullmatch('[a-z0-9-]{1,60}',sid) or not (SCENARIOS/(sid+'.json')).is_file():
        raise KeyError(sid)
    return json.loads((SCENARIOS/(sid+'.json')).read_text(encoding='utf8'))

def load(sid):
    with database() as db:
        try:
            return store.read(db,sid)
        except KeyError:
            store.put(db,sid,seed(sid),True)
            return store.read(db,sid)

def save(sid,data,new=False):
    with database() as db:
        return store.put(db,sid,data,new)

def create(data):
    """A new site of the user's own (blank or generated); its id is made here."""
    base = re.sub(r"[^a-z0-9]+", "-", str(data.get("short") or data.get("name") or "site").lower()).strip("-")[:30] or "site"
    sid = f"own-{base}-{secrets.token_hex(3)}"
    return save(sid, data, new=True)


def reset(sid):
    with database() as db:
        prev=store.read(db,sid)
        db.execute('DELETE FROM sites WHERE id=?',(sid,))
        if sid.startswith('own-'):
            return {'removed':True}
        store.put(db,sid,seed(sid),True)
        fresh=store.read(db,sid)
        fresh['_revision']=prev['_revision']+1
        db.execute("UPDATE sites SET revision=?, profile=json_set(profile,'$._revision',?) WHERE id=?", 
                   (fresh['_revision'],fresh['_revision'],sid))
        return fresh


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
        if p=="/api/schedule" and n>12000000:
            return self._send(413, {"error":"Table larger than 12 MB"})
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
            if p == "/api/amend":
                return self._send(200,impact.compare(body))
            if p == "/api/schedule":
                return self._send(200,schedule.read(body))
            with LOCK:
                if p == "/api/backup":
                    name='backup-'+secrets.token_hex(5)+'.sqlite3'
                    store.backup(WORKSPACE,SCENARIOS,WORKSPACE/name)
                    return self._send(200, {'file':str(WORKSPACE/name)})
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
