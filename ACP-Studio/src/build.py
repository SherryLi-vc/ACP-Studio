"""Only deterministic local generators run here. Agent outputs are always data."""
import json, io, zipfile, hashlib, re
from pathlib import PurePosixPath
from . import atm_proofset, atm_handoff

def need(ok,reason):
    if not ok: raise ValueError(reason)

def encode(x):
    return json.dumps(x,ensure_ascii=False,allow_nan=False,sort_keys=True,separators=(',',':')).encode()
def sha(b):
    return hashlib.sha256(b).hexdigest()
def digest(x):
    return sha(encode(x))

def clean_path(name):
    need(isinstance(name,str) and 1<=len(name)<=145 and len(name.split('/'))<=6,'文件名太长或层级过深')
    for n in name.split('/'):
        need(re.fullmatch(r'[\w-][\w. -]{0,62}',n) and n[-1] not in ' .' and
             not re.match(r'^(?:CON|PRN|AUX|NUL|COM\d|LPT\d)(?:\.|$)',n,re.I) and
             n.lower() not in ('node_modules','__pycache__','credentials.json','id_rsa') and
             not n.lower().endswith(('.key','.pem','.p12','.env')),'存在不允许的文件名')
    return name

def check_files(files):
    need(type(files) is dict and 1<=len(files)<=48,'每项需提交 1 至 48 个文本文件')
    seen=set()
    for name,text in files.items():
        path=clean_path(name).casefold()
        need(all(path!=k and not path.startswith(k+'/') and not k.startswith(path+'/') for k in seen),'文件路径冲突')
        seen.add(path)
        need(isinstance(text,str) and '\x00' not in text and 0<len(text.encode())<=220000,'文件须为非空 UTF-8 文本，单个不超过 220 KB')
        need(not re.search(r'-----BEGIN [^\n]*PRIVATE KEY-----|(?:sk-|ghp_)[a-zA-Z0-9_-]{24,}',text),'文件疑似包含凭据')
    need(len(encode(files))<=700000,'单项提交超过 700 KB')

def manifest(files):
    return {n:sha(s.encode()) for n,s in sorted(files.items())}

def validate_result(p,t,files,starter=None):
    check_files(files)
    if p['mode']=='quick':
        need(starter is not None and files==starter.generate(p,t),'本机模板与输出不一致')
    else:
        need(all(n.startswith(t['scope']+'/') for n in files),'超出任务独占目录')
    return digest(manifest(files))

def bundle(p,starter=None):
    from . import policy as P
    content,records,proofs={},[],{}
    need(all(i['state'] in ('CLOSED','SUPERSEDED') for i in p['issues']),'尚有未关闭问题')
    for t in p['tasks']:
        r=t['result']
        need(r and r['task']==t['id'] and r['owner']==t['owner'] and r['project']==p['id'] and
             r['turn']==t['turn'] and r['version']==p['version'] and r['spec']==spec(p,t),'候选与任务版本不一致')
        need(t['state']=='ACCEPTED' and r['hash']==validate_result(p,t,r['files'],starter),'结果被替换或尚未核对')
        need(t['seal']==digest(r) and set(r['inputs'])==set(t['deps']),'交接回执与当前版本不一致')
        P.validate_result(p,t,r)
        records.append(dict(project_id=p['id'],task_id=t['id'],owner=t['owner'],state='ACCEPTED',
                            revision=t['turn'],commit=r['hash'],inputs=r['inputs']))
        proofs[t['id']+'.json']=encode({k:v for k,v in r.items() if k!='files'})
        for name,body in r['files'].items():
            need(name not in content,'不同任务写入同一文件')
            content[name]=body.encode()
    links=atm_handoff.project_links(p['id'],records)
    need(all(x['status']=='CURRENT' for x in links),'依赖已失效')
    atm_proofset.verify(p['id'],{t['id']+'.json':t['receipt'] for t in p['tasks']},proofs)
    for n,b in proofs.items(): content['_acp/'+n]=b
    plan={k:p[k] for k in ('id','version','name','goal','accept','avoid','mode')}
    plan['tasks']=[{k:t[k] for k in ('id','owner','scope','task','deps','turn')} for t in p['tasks']]
    plan.update(schema=2,items=p.get('items'),decisions=p['decisions'],issues=p['issues'],openings=p['openings'],
                starts=p['starts'],runner=p['runner'],verifier=p['verifier'])
    if p.get('protocol'):plan.update(protocol=p['protocol'],originSource=p['originSource'])
    if p.get('backend'):plan['backend']=p['backend']
    if p.get('dispatch'):plan['dispatch']=p['dispatch']
    if p.get('assurance'):
        plan.update(assurance=p['assurance'],origin=p['origin'],prior=p.get('prior'),baseline=p['baseline'])
    for entry,t in zip(plan['tasks'],p['tasks']):
        if p.get('assurance'):
            if p.get('protocol'):entry.update(reviews=t.get('reviews',{}),release=t['release'])
            entry.update(criteria=t['criteria'],observation=t.get('observation'))
        if p.get('protocol')==4:entry.update(targets=t.get('targets',[]),requiredFiles=t.get('requiredFiles',[]),inspectionReason=t.get('inspectionReason',''))
        if t.get('direction'):entry['direction']=t['direction']
        if t.get('assets'):entry['assets']=t['assets']
        entry.update(checks=t['checks'],probe=t['probe'],resource=P.resource(t),proof=t.get('proof'),seal=t['seal'])
    plan['fixes']={t['id']:t['fix'] for t in p['tasks'] if t.get('fix')}
    content['_acp/plan.json']=encode(plan)
    content['_acp/manifest.json']=encode({n:sha(b) for n,b in content.items()})
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w') as z:
        for name,data in sorted(content.items()):
            zi=zipfile.ZipInfo(name,(2026,1,1,0,0,0));zi.create_system=3;zi.external_attr=0o100644<<16
            z.writestr(zi,data)
    return buf.getvalue()

def spec(p,t):
    from .policy import constraints
    return digest([p['id'],p['version'],p['goal'],p['accept'],p['avoid'],p.get('items'),
                   t['id'],t['owner'],t['scope'],t['task'],t['deps'],*constraints(p,t)])
