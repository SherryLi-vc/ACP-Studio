"""Explicit V5 Runner 5.0.1 observer. No home directory discovery, CLI calls or upstream mutation."""
from pathlib import Path
import hashlib,re,sqlite3,time
from contextlib import closing
from src.build import need
from office.office import validate,snapshot

class V5:
    def __init__(self,path,project):
        need(path and Path(path).is_file() and not Path(path).is_symlink(),'选择 V5 队列数据库')
        need(project and re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}',project),'需要指定唯一 V5 项目')
        self.url=Path(path).resolve().as_uri()+'?mode=ro'
        self.project=project
        self.read()
    @property
    def config(self):
        return self._read()[2]
    def read(self):
        return self._read()[:2]
    def _read(self):
        with closing(sqlite3.connect(self.url,uri=True,timeout=1)) as db:
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA trusted_schema=OFF')
            db.execute('BEGIN')
            project=db.execute('SELECT active,epoch FROM projects WHERE p=?',(self.project,)).fetchall()
            need(len(project)==1 and project[0][0] in (0,1),'无法确定 V5 项目')
            active,epoch=project[0]
            need(type(epoch)==int and epoch>=0,'无法确定 V5 轮次')
            rows=db.execute('SELECT w,state,count(*),sum(n) FROM jobs WHERE p=? GROUP BY w,state',(self.project,)).fetchall()
            inbox={}
            if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='inbox'").fetchone():
                inbox=dict(db.execute("SELECT status,count(*) FROM inbox WHERE p=? AND status IN ('OPEN','ACK') GROUP BY status",(self.project,)))
            events=db.execute("""SELECT e.seq,e.at,e.state,j.w,e.id FROM events e JOIN jobs j ON j.id=e.id
                              WHERE j.p=? AND e.state IN ('REVIEWING','INTEGRATED','HOLD','RUNNING')
                              ORDER BY e.seq DESC LIMIT 40""",(self.project,)).fetchall()
        workers={row[0] for row in rows}
        need(len(workers)<=14 and all(type(w) is str and re.fullmatch('[A-Za-z0-9_-]{1,32}',w)
             and w!='lead' for w in workers),'队列工位过多、标识非法或与主控重复')
        by={k:dict(attempts=0,queued=0,waiting=0,blocked=0,running=0,review=0,integrated=0,other=0)
            for k in sorted(workers)}
        cfg=validate(dict(title='V5 Runner',sign='V5',lead='lead',source={'type':'file'},pollMs=2200,staleMs=10000,
            agents=[dict(id='lead',name='主控',zone='LEAD',avatar='bear')]+
                   [dict(id=k,name=k,zone='TEAM') for k in by]))
        keys={'QUEUED':'queued','WAIT':'waiting','HOLD':'blocked','RUNNING':'running','REVIEWING':'review','INTEGRATED':'integrated'}
        for name,state,n,total in rows:
            need(name in by and type(total)==int and total>=0,'无法核实 V5 记录')
            by[name][keys.get(state,'other')]+=n
            by[name]['attempts']+=total
        ts=int(time.time()*1000)
        msgs=[]
        turns={}
        for k,at,state,w,job in reversed(events):
            if type(k)!=int or w not in by or type(at) not in (float,int) or not 0<at*1000<=ts+1500:continue
            if state not in ('RUNNING','REVIEWING','HOLD'):continue
            dispatch=state=='RUNNING'
            if dispatch:turns[job]=k
            note={'RUNNING':'队列记录了这一轮的派单，等待执行端反馈。',
                  'REVIEWING':'队列记载已提交，文件和实际路由仍需核对。',
                  'HOLD':'队列挂起了该任务，请在原运行器核对原因。'}[state]
            ref='v5-run-'+str(turns[job]) if job in turns else ''
            pid=hashlib.sha256(self.project.encode()).hexdigest()[:16]
            msgs.append(dict(id='v5-'+pid+'-'+str(k),ref=ref,at=int(at*1000),
                             type='dispatch' if dispatch else 'report',text=note,
                             src='lead' if dispatch else w,dst=w if dispatch else 'lead'))
        snap=snapshot(dict(version=1,project=dict(at=ts,source='V5 队列只读查询',stage='允许调度' if active else '已暂停',
              summary='这里只看队列。未接入可信的进程心跳，无法确认模型忙闲。'),
              agents=[dict(id=i,at=ts,source='只有队列记录',state='unknown') for i in ('lead',*by)],events=msgs),cfg,ts)
        return dict(active=bool(active),epoch=epoch,by=by,inbox=inbox,at=ts),snap,cfg
