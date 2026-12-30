import json
import sqlite3
import pytest
from throughline import server as s

@pytest.fixture
def folder(tmp_path,monkeypatch):
    monkeypatch.setattr(s,'WORKSPACE',tmp_path)
    return tmp_path

def test_legacy_and_restore(folder):
    site=s.seed('harbourview')
    f=folder/'harbourview.json'
    f.write_text(json.dumps(site),encoding='utf8')
    original=f.read_bytes()
    data=s.load('harbourview')
    assert data==dict(site,_revision=1)
    data['requests'][0]['decision']={'promise':7,'reply':'Reviewed'}
    s.save(data['id'],data)
    dest=folder/'test-backup.sqlite3'
    s.store.backup(folder,s.SCENARIOS,dest)
    assert original==f.read_bytes()
    s.reset('harbourview')
    assert s.load('harbourview')['requests']==site['requests']
    restored=folder/'restored'
    restored.mkdir()
    dest.rename(restored/'throughline.sqlite3')
    with s.store.connect(restored,s.SCENARIOS) as db:
        assert s.store.read(db,data['id'])==dict(data,_revision=2)
        assert db.execute('SELECT COUNT(*) FROM decisions').fetchone()==(1,)

def test_conflict_and_rollback(folder):
    a=s.load('millbrook')
    b=s.load('millbrook')
    a['name']='saved'
    s.save('millbrook',a)
    with pytest.raises(ValueError):
        s.save('millbrook',b)
    d=s.load('millbrook')
    d['name']='bad'
    d['staff'].append(d['staff'][0])
    with pytest.raises(ValueError):
        s.save('millbrook',d)
    assert s.load('millbrook')==dict(a,_revision=2)

def test_new_and_remove(folder):
    sid=s.create(s.seed('northgate'))['id']
    assert sid in [x['id'] for x in s.scenarios()]
    s.reset(sid)
    with pytest.raises(KeyError):
        s.load(sid)

def test_reopen_preserves_version(folder):
    d=s.load('northgate')
    d['requests'][0]['decision']={'promise':5}
    s.save('northgate',d)
    d=s.load('northgate')
    del d['requests'][0]['decision']
    s.save('northgate',d)
    with s.database() as db:
        assert json.loads(db.execute('SELECT snapshot FROM decisions').fetchone()[0])['decision']['promise']==5

