"""Immutable project-scoped file bodies. Ledger hashes cover uncompressed skeletons."""
import json
import zlib
from .build import encode, sha, need

def setup(db):
    db.execute('CREATE TABLE IF NOT EXISTS artifacts(pid TEXT,hash TEXT,raw BLOB NOT NULL,PRIMARY KEY(pid,hash)) WITHOUT ROWID')

def pack(db,p):
    tasks=[]
    for t in p['tasks']:
        r=t['result']
        if not r:
            tasks.append(t)
            continue
        need(r['files'].keys()==r['paths'].keys(),'交付清单不一致')
        for k,text in r['files'].items():
            blob=text.encode()
            h=r['paths'][k]
            need(sha(blob)==h,'文件内容与回执不符')
            if not db.execute('SELECT 1 FROM artifacts WHERE pid=? AND hash=?',(p['id'],h)).fetchone():
                db.execute('INSERT INTO artifacts VALUES(?,?,?)',(p['id'],h,blob))
        tasks.append(dict(t,result={k:v for k,v in r.items() if k!='files'}))
    return encode(dict(p,schema=3,tasks=tasks))

def read(db,raw):
    p=json.loads(raw)
    if p.get('schema')==2:return p
    need(p.get('schema')==3,'无法识别存档格式')
    for t in p['tasks']:
        r=t['result']
        if not r:continue
        files={}
        for path,h in r['paths'].items():
            found=db.execute('SELECT raw FROM artifacts WHERE pid=? AND hash=?',(p['id'],h)).fetchone()
            need(found and sha(found[0])==h,'交付文件缺失或损坏，请从备份恢复')
            files[path]=found[0].decode()
        r['files']=files
    p['schema']=2
    return p

def history(raw):
    return b'Z3'+zlib.compress(raw,3)
