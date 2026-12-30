"""Small project index and bounded conversation windows. All reads are project-scoped."""
import base64, json, re, secrets, time
from .build import need,digest,encode,sha,clean_path

MAX_TEXT=32768
PAGE=20
WINDOW=12
WINDOW_BYTES=4096
ROTATE=32

def stamp():return time.time_ns()//1000000
def string(v,n):
    need(type(v) is str and 0<len(v.strip())<=n and '\x00' not in v,'请检查内容和长度')
    return v.strip()

def setup(db):
    for statement in (
        """CREATE TABLE IF NOT EXISTS catalog(
            pid TEXT PRIMARY KEY, name TEXT, status TEXT, phase TEXT, updated INTEGER, done INTEGER,
            total INTEGER, attention INTEGER, pinned INTEGER DEFAULT 0, tag TEXT DEFAULT '', hint TEXT)""",
        'CREATE INDEX IF NOT EXISTS browse ON catalog(pinned DESC,updated DESC,pid)',
        """CREATE TABLE IF NOT EXISTS rooms(
            pid TEXT, sid TEXT, version INTEGER, kind TEXT, title TEXT, parent TEXT, prior TEXT,
            members TEXT, created INTEGER, carry TEXT, closed INTEGER DEFAULT 0, count INTEGER DEFAULT 0,
            bot TEXT DEFAULT '', ref TEXT DEFAULT '', PRIMARY KEY(pid,sid))""",
        "CREATE UNIQUE INDEX IF NOT EXISTS bot_ref ON rooms(bot,ref) WHERE ref<>''",
        """CREATE TABLE IF NOT EXISTS posts(
            pid TEXT,sid TEXT,seq INTEGER,actor TEXT,to_id TEXT,body TEXT,at INTEGER,nonce TEXT,
            PRIMARY KEY(pid,sid,seq),UNIQUE(pid,sid,actor,nonce))""",
        'CREATE TABLE IF NOT EXISTS viewed(pid TEXT,sid TEXT,actor TEXT,seq INTEGER,PRIMARY KEY(pid,sid,actor))',
        'CREATE TABLE IF NOT EXISTS assets(pid TEXT, hash TEXT, raw BLOB, PRIMARY KEY(pid,hash))',
        'CREATE INDEX IF NOT EXISTS posts_recent ON posts(pid,at DESC)'):
        db.execute(statement)
    for raw,h in db.execute('SELECT body,seal FROM projects WHERE id NOT IN (SELECT pid FROM catalog)'):
        need(sha(raw)==h,'项目索引无法校验原记录')
        p=json.loads(raw)
        update(db,p,'backfill')

def root(p):return 'main-v'+str(p['version'])
def child(p,t):return 'v%d-%s-%d'%(p['version'],t['id'],t['turn'])

def insert(db,p,sid,kind,title,members,parent='',prior='',carry=''):
    db.execute("""INSERT OR IGNORE INTO rooms(pid,sid,version,kind,title,parent,prior,members,created,carry)
      VALUES (?,?,?,?,?,?,?,?,?,?)""",(p['id'],sid,p['version'],kind,title,parent,prior,json.dumps(members),stamp(),carry))
    return sid

def update(db,p,kind):
    if kind in ('pulse','sync'):return
    tasks=p['tasks']
    pid=p['id']
    done=sum(t['state']=='ACCEPTED' for t in tasks)
    attention=any(t['state'] in ('BLOCKED','SUBMITTED') or t['state']=='READY' and t['attempts']>=3 for t in tasks)
    attention=attention or any(not x.get('resolved') for x in p['requests'])
    status=p['phase']
    if status=='active':
        if p.get('preparing') or p.get('assurance') and any(not t.get('criteria') for t in tasks):status='prepare'
        elif attention:status='attention'
        elif any(t['lease'] or t.get('remote') for t in tasks):status='inflight'
        else:status='ready'
    db.execute("""INSERT INTO catalog(pid,name,status,phase,updated,done,total,attention,hint)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(pid) DO UPDATE SET name=excluded.name,status=excluded.status,
      phase=excluded.phase,updated=excluded.updated,done=excluded.done,total=excluded.total,
      attention=excluded.attention,hint=excluded.hint""",
      (pid,p['name'],status,p['phase'],p['created'] if kind=='backfill' else stamp(),done,len(tasks),
       int(status in ('attention','review','prepare')),p['goal'][:96]))
    db.execute('UPDATE rooms SET closed=1 WHERE pid=? AND version<>? AND closed=0',(pid,p['version']))
    insert(db,p,root(p),'main',p['name'],['lead'])
    for t in tasks:
        if t['turn']:
            sid=child(p,t)
            if t['lease'] or t.get('remote') or t['result']:insert(db,p,sid,'task',t['name']+' · 第 %d 轮'%t['turn'],['lead',t['id']],root(p))
            if not t['lease'] and not t.get('remote'):
                db.execute('UPDATE rooms SET closed=1 WHERE pid=? AND sid=?',(pid,sid))
    if p['phase'] in ('archived','accepted','recorded'):
        db.execute('UPDATE rooms SET closed=1 WHERE pid=?',(pid,))

def catalog(store,q='',status='',offset=0):
    need(type(q) is str and len(q)<=80 and type(offset) is int and 0<=offset<10**7,'搜索条件无效')
    filters={'':'1','pinned':'pinned=1','attention':'attention=1','active':"phase='active'",
             'done':"phase IN ('archived','accepted','recorded')",'paused':"phase='paused'",'review':"phase='review'",
             'inflight':"status='inflight'"}
    need(status in filters,'筛选类型错误')
    where=' WHERE '+filters[status]+" AND instr(lower(name||' '||pid||' '||tag||' '||hint),lower(?))>0"
    with store.tx(False) as db:
        rows=db.execute('SELECT pid,name,status,done,total,pinned,tag,hint FROM catalog'+where+
                        ' ORDER BY pinned DESC,updated DESC,pid LIMIT ? OFFSET ?',(q.strip(),PAGE,offset))
        items=[dict(zip(('id','name','status','done','total','pinned','tag','hint'),r)) for r in rows]
        total=db.execute('SELECT count(*) FROM catalog'+where,(q.strip(),)).fetchone()[0]
        return dict(items=items,total=total,offset=offset,limit=PAGE)

def items(db,pid,sid):
    cur=db.execute('SELECT sid,version,kind,title,parent,prior,members,created,carry,closed,count,bot,ref FROM rooms WHERE pid=? AND sid=?',(pid,sid))
    row=cur.fetchone()
    need(row,'找不到本项目会话')
    result=dict(zip((k[0] for k in cur.description),row))
    result['members']=json.loads(result['members'])
    return result

def brief(t,p):
    from . import policy as P
    return dict(project=p['id'],version=p['version'],goal=p['goal'],accept=p['accept'],avoid=p['avoid'],
                assignee=t['owner'],criteria=t.get('criteria'),prior=p.get('prior'),
                task=t['task'],id=t['id'],turn=t['turn'],scope=t['scope'],resource=P.resource(t),
                checks=t['checks'],probe=t['probe'],assets=t.get('assets',[]),
                inputs={u['id']:u['result']['hash'] for u in p['tasks'] if u['id'] in t['deps'] and u['result']},
                **P.snapshot(p,t))

def pending(db,pid,sid,actor):
    return db.execute('''SELECT count(*) FROM posts WHERE pid=? AND sid=? AND actor<>?
        AND seq>COALESCE((SELECT seq FROM viewed WHERE pid=? AND sid=? AND actor=?),0)''',
        (pid,sid,actor,pid,sid,actor)).fetchone()[0]

def inbox(store,p):
    with store.tx(False) as db:
        return db.execute('''SELECT count(*) FROM posts x JOIN rooms r ON x.pid=r.pid AND x.sid=r.sid
            LEFT JOIN viewed v ON x.pid=v.pid AND x.sid=v.sid AND v.actor='lead'
            WHERE x.pid=? AND r.version=? AND x.actor<>'lead' AND x.seq>COALESCE(v.seq,0)''',
            (p['id'],p['version'])).fetchone()[0]

def window(db,p,r,b):
    sid=r['sid']
    before=b.get('before',r['count']+1)
    need(type(before) is int and 1<=before<=r['count']+1,'分页位置失效')
    after=b.get('after')
    if after is not None:
        need(type(after) is int and 0<=after<=r['count'] and 'before' not in b,'增量游标无效')
        rows=db.execute('SELECT seq,actor,to_id,body,at FROM posts WHERE pid=? AND sid=? AND seq>? ORDER BY seq LIMIT ?',
                        (p['id'],sid,after,WINDOW))
    else:
        rows=db.execute('SELECT seq,actor,to_id,body,at FROM posts WHERE pid=? AND sid=? AND seq<? ORDER BY seq DESC LIMIT ?',
                        (p['id'],sid,before,WINDOW))
    messages=[]
    for seq,actor,target,text,at in rows:
        row=dict(seq=seq,actor=actor,to=target,text=text,at=at)
        if len(encode(messages+[row]))>WINDOW_BYTES:break
        messages.append(row)
    if after is None:messages.reverse()
    cursor=messages[-1]['seq'] if messages else after or 0
    return dict(room=r,messages=messages,bytes=len(encode(messages)),cursor=cursor,more=cursor<r['count'],
                older=bool(messages and messages[0]['seq']>1),limit=WINDOW_BYTES)

def conversation(store,b,worker=False):
    from . import engine as E
    op=b['action']
    with store.tx(op not in ('rooms','window','packet','asset','input')) as db:
        pid=b['project']
        p=store.load(db,pid)
        actor='lead'
        if worker:
            t=E.authorized(p,b)
            E.lease(p,t,b)
            actor=t['id']
        if op=='mark' and not worker:
            tag=b.get('tag','').strip()
            need(len(tag)<=32 and type(b.get('pinned')) is bool,'分组标签或置顶值无效')
            db.execute('UPDATE catalog SET pinned=?, tag=? WHERE pid=?',(int(b['pinned']),tag,pid))
            return dict(ok=True)
        if op=='asset' and worker:
            return asset(db,p,t,b['hash'])
        if op=='input' and worker:
            k=b['upstream']
            need(k in t['deps'],'未授权的输入')
            r=E.task_of(p,k)['result']
            return dict(hash=r['hash'],files=r['files'])
        if op=='packet' and worker:
            packet=brief(t,p)
            packet['thread']=child(p,t)
            need(len(encode(packet))<=MAX_TEXT,'必需信息超过任务卡上限')
            return packet
        if op=='rooms':
            archived=b.get('archived',False)
            need(type(archived) is bool,'会话范围无效')
            offset=b.get('offset',0)
            need(type(offset) is int and 0<=offset<=100000,'会话页无效')
            rows=[]
            for sid, in db.execute('SELECT sid FROM rooms WHERE pid=? AND closed=? ORDER BY version DESC,kind=\'main\' DESC,created DESC,sid',(pid,int(archived))):
                r=items(db,pid,sid)
                if worker and (r['version']!=p['version'] or actor not in r['members'] or
                               (r['kind']=='task' and sid!=child(p,t))):continue
                if offset:offset-=1;continue
                r['pending']=pending(db,pid,sid,actor)
                rows.append({k:v for k,v in r.items() if k!='carry'})
                if len(rows)>PAGE:break
            return dict(rooms=rows[:PAGE],more=len(rows)>PAGE,root=root(p))
        if op=='group' and not worker:
            E.active(p)
            members=b['members']
            ids={x['id'] for x in p['tasks']}
            need(type(members) is list and members and len(set(members))==len(members) and set(members)<=ids,'请选择有效工位')
            need(db.execute("SELECT count(*) FROM rooms WHERE pid=? AND closed=0 AND kind='group'",(pid,)).fetchone()[0]<48,'请先归档不用的讨论')
            need(b.get('rev')==p['rev'] or p['control']<=b.get('rev',-1)<=p['rev'],'计划已变，请重新选择成员')
            return dict(sid=insert(db,p,'g'+secrets.token_hex(8),'group',string(b['title'],48),['lead']+members,root(p)))
        r=items(db,pid,b['sid'])
        sid=r['sid']
        need(actor in r['members'],'没有该会话权限')
        if worker:
            need(r['version']==p['version'] and (r['kind']!='task' or sid==child(p,t)),'会话版本失效')
        if op=='viewed':
            need(type(b.get('seq')) is int and 0<=b['seq']<=r['count'],'已读位置无效')
            db.execute('''INSERT INTO viewed VALUES (?,?,?,?) ON CONFLICT(pid,sid,actor)
                          DO UPDATE SET seq=max(viewed.seq,excluded.seq)''',(pid,sid,actor,b['seq']))
            return dict(pending=pending(db,pid,sid,actor))
        if op=='window':
            result=window(db,p,r,b)
            if r['kind']=='main' and r['version']==p['version']:
                result['tasks']=[dict(name=t['name'],state=t['state'],turn=t['turn'],
                    thread=child(p,t) if (t['lease'] or t.get('remote') or t['result']) else '',hash=(t['result'] or {}).get('hash','')) for t in p['tasks']]
            return result
        if op=='post':
            nonce=string(b['nonce'],64)
            target=b.get('to','')
            body=string(b['text'],480)
            need(not target or (target in r['members'] and actor!=target),'收件人不属于本会话')
            previous=db.execute('SELECT seq,to_id,body FROM posts WHERE pid=? AND sid=? AND actor=? AND nonce=?',
                                (pid,sid,actor,nonce)).fetchone()
            if previous:
                need(previous[1:]==(target,body),'消息号冲突')
                return dict(seq=previous[0],sid=sid)
        E.active(p)
        need(not r['closed'] and r['version']==p['version'],'会话已归档或目标已变更')
        if op=='bindThread':
            need(r['kind']=='task' and not r['ref'],'只能绑定尚未关联的任务会话')
            bot=string(b['bot'],48)
            ref=string(b['ref'],96)
            need(re.fullmatch(r'[\w.:-]+',bot) and re.fullmatch('[a-zA-Z0-9_.:-]+',ref),'仅填外部名称和会话编号')
            need(not db.execute('SELECT 1 FROM rooms WHERE bot=? AND ref=?',(bot,ref)).fetchone(),'该会话已绑定其他任务')
            db.execute('UPDATE rooms SET bot=?,ref=? WHERE pid=? AND sid=?',(bot,ref,pid,sid))
            return dict(ok=True)
        if op in ('roll','closeRoom') and not worker:
            need(type(b.get('count')) is int and b['count']==r['count'],'有新消息，请阅读最新内容再交接')
            need(r['kind']=='group','主会话按目标换版，任务会话按执行轮次换版')
            db.execute('UPDATE rooms SET closed=1 WHERE pid=? AND sid=?',(pid,sid))
            if op=='closeRoom':return dict(closed=True)
            carry=string(b['carry'],360)
            return dict(sid=insert(db,p,'g'+secrets.token_hex(8),'group',r['title'],r['members'],r['parent'],sid,carry))
        need(op=='post','会话操作无效')
        if r['kind']=='group':need(r['count']<ROTATE,'本组已满 32 条，主控需提炼交接后另开窗口')
        seq=r['count']+1
        db.execute('INSERT INTO posts VALUES (?,?,?,?,?,?,?,?)',(pid,sid,seq,actor,target,body,stamp(),nonce))
        db.execute('UPDATE rooms SET count=? WHERE pid=? AND sid=?',(seq,pid,sid))
        return dict(seq=seq,sid=sid)

def directed(store,p):
    with store.tx(False) as db:
        records=db.execute("""SELECT x.sid,x.seq,x.actor,x.to_id,x.body,x.at FROM posts x JOIN rooms r
            ON x.pid=r.pid AND x.sid=r.sid WHERE x.pid=? AND r.version=? AND x.to_id<>''
            ORDER BY x.at DESC LIMIT 12""",(p['id'],p['version']))
        return [dict(id=sid+'-'+str(seq),src=a,dst=b,text=body[:440],at=at,type='message',ref=sid)
                for sid,seq,a,b,body,at in records]

def asset(db,p,t,h):
    entry=next((m for m in t.get('assets',[]) if m['sha256']==h),None)
    need(entry,'该工位没有此素材权限')
    row=db.execute('SELECT raw FROM assets WHERE pid=? AND hash=?',(p['id'],h)).fetchone()
    need(row and sha(row[0])==h and len(row[0])==entry['bytes'],'素材缺失或内容变化')
    return dict(data=base64.b64encode(row[0]).decode(),sha256=h)

def prior_files(store,db,p):
    ref=p.get('prior')
    need(ref and p.get('preparing'),'请先关联上一阶段，确认前可选择成果')
    parent=store.load(db,ref['id'])
    from .build import bundle
    need(not parent.get('backend'),'外部历史交付须在原项目重新核实')
    need(parent['phase']=='accepted' and parent['version']==ref['version'] and
         parent['candidate']==ref['candidate']==sha(bundle(parent,store.starter)),'上阶段已换版，请重新核对来源')
    return {k:v for t in parent['tasks'] for k,v in t['result']['files'].items()}

def materials(store,b):
    with store.tx() as db:
        p=store.load(db,b['project'])
        need(p['phase']=='active' and p.get('preparing') and not p['total'] and
             p['rev']==b['rev'] and not p['grants'],'仅在任务书确认前可调整原始素材')
        from . import engine as E
        t=E.task_of(p,b['id'])
        entries=t.setdefault('assets',[])
        name=clean_path(b['name'])
        need('/' not in name and not name.startswith('_'),'请使用不含目录的文件名')
        if b['action'] in ('attach','attachPrior'):
            need(len(entries)<8 and all(e['name'].casefold()!=name.casefold() for e in entries),'素材名重复或超过八份')
            if b['action']=='attachPrior':
                content=prior_files(store,db,p)
                key=b['path']
                need(key in content,'上阶段未交付该文件')
                data=content[key].encode()
            else:data=base64.b64decode(b['data'],validate=True)
            need(0<len(data)<=4*1024*1024,'素材限 4 MiB')
            h=sha(data)
            need(b['sha256']==h,'上传的素材摘要不符')
            db.execute('INSERT OR IGNORE INTO assets VALUES(?,?,?)',(p['id'],h,data))
            entries.append(dict(name=name,sha256=h,bytes=len(data)))
            if b['action']=='attachPrior':entries[-1]['fromPath']=key
        else:
            need(any(e['name']==name for e in entries),'找不到该素材')
            entries[:]=[e for e in entries if e['name']!=name]
            used={m['sha256'] for item in p['tasks'] for m in item.get('assets',[])}
            for h, in db.execute('SELECT hash FROM assets WHERE pid=?',(p['id'],)).fetchall():
                if h not in used:db.execute('DELETE FROM assets WHERE pid=? AND hash=?',(p['id'],h))
        store.save(db,p,b['action'])
        return dict(rev=p['rev'],assets=entries,ticket=E.C.ticket(p))


def handoff(p):
    # Only human-approved project fields and observable state. No messages or credentials.
    lines=[p['name']+' · v'+str(p['version'])+' · '+p['id'],
           '目标  '+p['goal'],'通过  '+p['accept'],'拒绝  '+p['avoid'],
           '开工确认  '+('待确认' if p.get('preparing') or p.get('assurance') and any(not t.get('criteria') for t in p['tasks']) else '已登记')]
    for t in p['tasks']:
        state={'CLAIMED':'已领取','RUNNING':'最近有心跳','SUBMITTED':'待核对',
               'BLOCKED':'已阻断','READY':'未执行','ACCEPTED':'已核对'}[t['state']]
        if t.get('remote'):
            x=t['remote']
            state='信号过期' if x['at'] and stamp()-x['at']>12000 else x['phase']
        if t['lease'] and stamp()-t['lease']['at']>12000:state='待核实'
        lines.append('%s · %s · %s · %s'%(t['id'],t['name'],state,t['task']))
        if t['deps']:lines.append('  前置  '+'、'.join(t['deps']))
        if t['result']:lines.append('  文件摘要  '+t['result']['hash'])
        if t['lease'] or t.get('remote'):lines.append('  关联窗口  '+child(p,t))
    for k,d in p['decisions'].items():
        lines.append('约定 %s v%d · %s'%(k,d['version'],'有异议，暂停采用' if d.get('dispute') else d['value']))
    for f in p['issues']:
        if f['state'] not in ('CLOSED','SUPERSEDED'):lines.append('待修 '+f['task']+' · '+f['reason'])
    lines.append('交接快照只供定位。继续前在 ACP 核实当前任务书、工位权限和最新版本。')
    text=chr(10).join(lines)
    size=len(text.encode())
    need(size<=16384,'约束超过 16 KiB，请改用单席任务卡')
    return dict(text=text,bytes=size,sha256=sha(text.encode()))
