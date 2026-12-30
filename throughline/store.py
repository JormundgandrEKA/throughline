"""Single-site transactions, optimistic concurrency and versioned decision inputs."""
import json
import re
import sqlite3
from contextlib import contextmanager, closing
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS sites(
 id TEXT PRIMARY KEY, revision INTEGER NOT NULL, profile TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records(
 site TEXT REFERENCES sites ON DELETE CASCADE, kind TEXT, id TEXT, position INTEGER,
 payload TEXT NOT NULL, PRIMARY KEY(site,kind,id));
CREATE TABLE IF NOT EXISTS decisions(
 site TEXT REFERENCES sites ON DELETE CASCADE, request TEXT, revision INTEGER,
 recorded TEXT DEFAULT CURRENT_TIMESTAMP, snapshot TEXT NOT NULL,
 PRIMARY KEY(site,request,revision));
CREATE TABLE IF NOT EXISTS imported(name TEXT PRIMARY KEY);
PRAGMA user_version=1;
"""
KINDS = ('staff','requests','trials')

def put(db, sid, site, new=False):
    row = db.execute('SELECT revision FROM sites WHERE id=?',(sid,)).fetchone()
    if new and row:
        raise ValueError('Site already exists')
    if not new and not row:
        raise KeyError(sid)
    rev = row[0] if row else 0
    if row and site.get('_revision') != rev:
        raise ValueError('Site changed in another window. Reload before editing.')
    profile = dict(site, id=sid, _revision=rev+1)
    groups = {k:profile.pop(k) for k in KINDS}
    db.execute('INSERT INTO sites VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,profile=excluded.profile',
               (sid,rev+1,json.dumps(profile)))
    for kind, items in groups.items():
        if not isinstance(items,list) or len({str(i['id']) for i in items}) != len(items):
            raise ValueError('Invalid or duplicate IDs in '+kind)
        if kind=='requests':
            for item in items:
                decision = item.get('decision')
                if not decision:
                    continue
                last = db.execute('SELECT payload FROM records WHERE site=? AND kind=? AND id=?',
                                  (sid,kind,item['id'])).fetchone()
                if not last or json.loads(last[0]).get('decision') != decision:
                    db.execute('INSERT INTO decisions(site,request,revision,snapshot) VALUES(?,?,?,?)',
                               (sid,item['id'],rev+1,json.dumps(item)))
        db.execute('DELETE FROM records WHERE site=? AND kind=?',(sid,kind))
        db.executemany('INSERT INTO records VALUES(?,?,?,?,?)',
                       ((sid,kind,x['id'],i,json.dumps(x)) for i,x in enumerate(items)))
    return {'id':sid,'saved':True,'revision':rev+1}

def read(db,sid):
    row=db.execute('SELECT profile FROM sites WHERE id=?',(sid,)).fetchone()
    if not row:
        raise KeyError(sid)
    site=json.loads(row[0])
    for kind in KINDS:
        site[kind]=[json.loads(x[0]) for x in db.execute(
            'SELECT payload FROM records WHERE site=? AND kind=? ORDER BY position',(sid,kind))]
    return site

@contextmanager
def connect(folder, seeds):
    folder.mkdir(parents=True,exist_ok=True)
    with closing(sqlite3.connect(folder/'throughline.sqlite3')) as db:
        db.execute('PRAGMA foreign_keys=ON')
        if db.execute('PRAGMA user_version').fetchone()[0] > 1:
            raise ValueError('Newer database version')
        db.executescript(SCHEMA)
        with db:
            db.execute('BEGIN IMMEDIATE')
            for f in folder.glob('*.json'):
                if not re.fullmatch('[a-z0-9-]{1,60}',f.stem) or not (f.stem.startswith('own-') or (seeds/f.name).is_file()):
                    continue
                if db.execute('SELECT 1 FROM imported WHERE name=?',(f.name,)).fetchone():
                    continue
                if not db.execute('SELECT 1 FROM sites WHERE id=?',(f.stem,)).fetchone():
                    put(db,f.stem,json.loads(f.read_text(encoding='utf-8-sig')),True)
                db.execute('INSERT INTO imported VALUES(?)',(f.name,))
            yield db

def backup(folder,seeds,destination):
    with connect(folder,seeds):
        pass
    with closing(sqlite3.connect(folder/'throughline.sqlite3')) as src, closing(sqlite3.connect(destination)) as dst:
        src.backup(dst)
        if dst.execute('PRAGMA integrity_check').fetchone()[0]!='ok':
            raise ValueError('Backup integrity check failed')
