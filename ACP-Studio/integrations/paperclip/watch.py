"""GET-only observer. No credentials or backend configuration enter the room file."""
import argparse,sys,os,json,time,threading,tempfile,re
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
import acp
from integrations.paperclip.driver import Driver
from integrations.paperclip.client import uuid,require
from urllib.parse import quote
from office import office

def sample(d):
    d.discover()
    now=time.time_ns()//1000000
    rows=[];running=0;waiting=0
    for k,actor in d.policy['actors'].items():
        row=dict(id=k,state='unknown',at=now,source='无本项目在途证据')
        a=d.agents.get(actor,{})
        active=[r for r in d.runs if r['agentId']==actor and r.get('issueId') and r['status'] in ('running','queued')]
        for r in sorted(active,key=lambda r:r['status']!='running'):
            issue=d.api.issue(uuid(r['issueId']))
            if issue.get('projectId')!=d.project or issue.get('channel')!=d.channel or issue.get('companyId')!=d.company:continue
            if r['status']=='running':
                row.update(state='running',count=1,task=office.printable(issue['title'],80),source='外部运行记录，模型未核实')
                running+=1
            else:
                row.update(state='waiting',waitingFor='正在排队，未开始执行',waitKind='system',source='外部队列')
                waiting+=1
            break
        else:
            if a.get('status')=='idle':row.update(state='idle',source='外部执行端空闲信号')
        rows.append(row)
    return dict(version=1,agents=rows,events=[],project=dict(name='外部执行观察',stage='仅观察',
        summary='运行记录与交付验收分开核对。',done=f'{running} 席运行，{waiting} 席排队。',
        next='未显示的活动不作推断。',source=d.name,at=now))

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--connection',type=Path,required=True)
    p.add_argument('--open',action='store_true')
    p.add_argument('--port',type=int,default=0)
    a=p.parse_args()
    rest=['--port',str(a.port)]+(['--open'] if a.open else [])
    if os.name!='nt':os.umask(0o077)
    d=Driver(a.connection)
    require(1<=len(d.policy['actors'])<=15,'需要选择 1 到 15 席')
    with tempfile.TemporaryDirectory(prefix='office-watch-') as tmp:
        folder=Path(tmp)
        snap=folder/'signals.json';config=folder/'office.json'
        def write():
            data=sample(d)
            temp=folder/'temp'
            temp.write_text(json.dumps(data))
            temp.replace(snap)
        write()
        agents=[dict(id=k,name=k,post='外部执行',zone='外部') for k in d.policy['actors']]
        cfg=dict(title='Paperclip · 只读观察',agents=agents,source=dict(type='file',path=snap.name),
                 sign='ACP '+acp.release()[0],staleMs=14000)
        office.validate(cfg)
        config.write_text(json.dumps(cfg))
        stop=threading.Event()
        def observe():
            while not stop.wait(3):
                try:write()
                except Exception:pass # Leave previous timestamps unchanged so the room goes stale.
        th=threading.Thread(target=observe,daemon=True)
        th.start()
        sys.argv=[sys.argv[0],*rest,'--data',str(folder/'blank'),'--no-discovery','--observe',str(config)]
        try:acp.main(observer_only=True)
        finally:stop.set();th.join(8)

if __name__=='__main__':main()

