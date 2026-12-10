"""Throughline's function battery (docs/THROUGHLINE.md: run now and then; function only, on a whitelist).

Only the checks named in WHITELIST run. They ask: does it start, do the page and its files load, does every site load, do save and reset work, does a pasted request read.
Run from source:      python -m pytest -q tests
Run on the install:   set THROUGHLINE_EXE to the installed Throughline.exe first.
"""
import json
import os
import shutil
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
PORT = 8892
URL = f"http://127.0.0.1:{PORT}"
WHITELIST = ["test_starts", "test_page_and_files", "test_every_site_loads", "test_save_and_reset", "test_read_request"]


def pytest_collection_modifyitems(items):          # used when this file is the conftest's neighbour; the guard below does the work otherwise
    items[:] = [i for i in items if i.name in WHITELIST]


@pytest.fixture(scope="module")
def app():
    exe = os.environ.get("THROUGHLINE_EXE")
    if exe:                                         # the install: run a copy so its workspace stays untouched
        tmp = Path(tempfile.mkdtemp(prefix="tl_test_"))
        shutil.copytree(Path(exe).parent, tmp / "Throughline")
        cmd = [str(tmp / "Throughline" / "Throughline.exe"), "--serve", "--port", str(PORT)]
    else:
        tmp = Path(tempfile.mkdtemp(prefix="tl_test_"))
        shutil.copytree(ROOT / "throughline", tmp / "throughline", ignore=shutil.ignore_patterns("__pycache__"))
        shutil.copy(ROOT / "run.py", tmp / "run.py")
        cmd = ["python", str(tmp / "run.py"), "--serve", "--port", str(PORT)]
    p = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(80):
        try:
            urllib.request.urlopen(URL + "/api/status", timeout=1)
            break
        except OSError:
            time.sleep(0.25)
    yield
    p.kill()
    p.wait()
    shutil.rmtree(tmp, ignore_errors=True)


def get(path):
    with urllib.request.urlopen(URL + path, timeout=10) as r:
        return r.status, r.read()


def post(path, body):
    req = urllib.request.Request(URL + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read())


def guard(name):
    if name not in WHITELIST:
        pytest.skip("not on the whitelist")


def test_starts(app):
    guard("test_starts")
    code, body = get("/api/status")
    assert code == 200 and json.loads(body)["app"] == "Throughline"


def test_page_and_files(app):
    guard("test_page_and_files")
    for f in ("/", "/app.css", "/guide.js", "/app.js"):
        code, body = get(f)
        assert code == 200 and len(body) > 100, f


def test_every_site_loads(app):
    guard("test_every_site_loads")
    sites = json.loads(get("/api/scenarios")[1])
    assert sites
    for s in sites:
        d = json.loads(get("/api/site/" + s["id"])[1])
        assert d["staff"] and d["trials"] and "population" in d, s["id"]


def test_save_and_reset(app):
    guard("test_save_and_reset")
    sid = json.loads(get("/api/scenarios")[1])[0]["id"]
    d = json.loads(get("/api/site/" + sid)[1])
    d["name"] = "changed"
    assert post("/api/site/" + sid, d)["saved"]
    assert json.loads(get("/api/site/" + sid)[1])["name"] == "changed"
    assert post("/api/reset/" + sid, {})["name"] != "changed"


def test_read_request(app):
    guard("test_read_request")
    r = post("/api/read", {"text": "Sponsor: Test Pharma\nPlanned number of patients per site: 8\n\nInclusion Criteria:\n1. Age >= 18 years\nExclusion Criteria:\n1. Pregnant"})
    assert r["fields"]["ask"]["value"] == 8 and [c["excl"] for c in r["criteria"]] == [False, True]
