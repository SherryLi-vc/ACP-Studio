"""Start and verify one authorized team's ACP office. Python 3.9+, no model client."""
import argparse
import json
import os
import sys
import time
import webbrowser
from contextlib import contextmanager
from http.server import ThreadingHTTPServer
from pathlib import Path
import acp
from adapters import codex, studio
from adapters.onboarding import Acceptance, atomic
from adapters.project import Profile, outside, read_profile
from office import office
from src.build import need, digest
from verify_package import collect


def pick(root,config=None,verifier=None):
    """Bounded discovery. Never interpret repository code or search other projects."""
    need(root.is_dir(),'请选择项目根目录')
    files=[config] if config else [d/n for d in (root/'.acp',root) for n in ('office.json','project.json')]
    found=[]
    for f in files:
        f=Path(os.path.abspath(f))
        if not config and not f.exists():continue
        need(f.absolute()==f.resolve() and f.is_file(),'请使用真实普通配置文件')
        f=outside(f)
        raw=office.read_file(f)
        need(type(raw) is dict,'项目配置必须为对象')
        if 'agents' in raw and 'source' in raw:
            cfg=office.validate(raw)
            need(not cfg['example'] and cfg['mode'] in ('directory','file','http','collaboration'),'禁止用演示、插件或样例作为实况')
            source=raw['source']
            if cfg['mode']=='http':
                need(config,'本机 HTTP 源核准后须用 --config 显式指定')
            else:
                path=f.parent/source['path']
                need(path.resolve()==path.absolute() and path.resolve().is_relative_to(root),
                     '运行数据须为目标项目内无链接的路径')
            kind='observe'
        elif {'schema','project','key'}<=raw.keys():
            Profile(f,acp.sha(outside(verifier).read_bytes()) if verifier else '')
            kind='profile'
        else:
            need(not config and f.parent==root,'指定文件不符合 ACP 配置')
            continue
        found.append((kind,f))
    need(len(found)<2,'检出多个来源，请由主控按调度归属显式传 --config，禁止混合')
    return found[0] if found else ('unconfigured',None)


def members(text):
    if not text:return None
    names=text.split(',')
    need(len(names)==len(set(names)) and all(office.ID.fullmatch(v) for v in names),'名册应为逗号分隔的唯一工位 ID')
    return set(names)


def bind(app,cfg,threads):
    if not threads:return
    seats={a['id'] for a in cfg['agents'] if not a.get('program')}
    mapping=office.read_file(threads)
    need(type(mapping) is dict and set(mapping)<=seats-{cfg['lead']},'会话只可绑定已登记的其他模型工位')
    for seat,thread in mapping.items():
        need(isinstance(thread,str) and codex.UUID.fullmatch(thread),'请核对从属会话 ID')
        path=codex.locate(thread)
        need(not any(s.path==path for s in app.sessions.values()),'同一会话不可占多个工位')
        app.sessions[seat]=codex.Session(path)


def configure(args,kind,file):
    folder=outside(args.data)
    if kind!='profile':
        folder=folder/'onboarding'/digest(str(args.root.resolve()))[:24]/'studio'
        need(folder.resolve()==folder,'请使用独立的本地工作目录')
    pool=getattr(args,'pool',None)
    runner=getattr(args,'runner',None)
    verifier=getattr(args,'verifier',None)
    need(kind=='profile' or not any((pool,runner,verifier)),'外部观察不接管任务分派')
    app=acp.Studio(folder,external=file if kind=='observe' else None,profile=file if kind=='profile' else None,
          pool=pool,runner=runner,verifier=verifier)
    app.inventory=getattr(args,'inventory',None)
    app.bind_codex('current',caption=args.task)
    if app.profile_id:
        with app.store.tx(False) as db:state=app.store.load(db,app.profile_id)
        cfg=studio.config(state,app.profile.office)
    else:cfg=app.external[0]
    bind(app,cfg,args.threads)
    cfg=app.roster(app.bound,cfg)
    ids={a['id'] for a in cfg['agents']}
    need(len({a['avatar'] for a in cfg['agents']})==len(ids),'工位形象冲突')
    inventory=members(args.members)
    if args.solo:
        need(ids=={app.chief} and inventory in (None,ids),'已有其他工位，不能按单席验收')
        inventory=ids
    elif app.profile_id and inventory is None:
        inventory={'lead','audit',*(t['id'] for t in state['tasks'])}
    if inventory is not None:need(ids==inventory,'登记成员与项目实际名册不符，主控须补齐并重新载入')
    if kind=='observe':
        source=office.read_file(file)['source']
        if source['type']=='directory':
            need(set(source.get('seats',[]))==ids-set(app.sessions),'目录信号须覆盖全部非会话工位')
    return app,cfg,inventory


@contextmanager
def exclusive(path):
    # A crash or graceful exit releases the per-project launch lock on both platforms.
    need(not path.is_symlink(),'无效的本地工作目录')
    with path.open('a+b') as f:
        if os.name=='nt':
            import msvcrt
            f.seek(0)
            msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
        else:
            import fcntl
            fcntl.flock(f.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
        yield


def status(path,scope,wait=0):
    end=time.monotonic()+wait
    while True:
        r=office.read_file(path)
        need(r.get('scope')==scope,'项目、会话或配置已更换，请重新接入')
        if not -1500<=office.now_ms()-r['at']<=r['ttl']:
            r.update(status='PENDING',pending=['浏览器没有新鲜采样，请打开实际项目并保持前台',*r['pending']])
        if r['status'] in ('PASS','SOLO') or time.monotonic()>=end:return r
        time.sleep(.4)


def run(args):
    root=args.root.resolve(strict=True)
    need(not root.is_relative_to(acp.ROOT),'请指定通用包之外的实际项目目录')
    need(not args.candidates or args.plan,'能力摸底只支持 --plan')
    need(not args.approve_probes or args.candidates,'请同时提供获准候选')
    kind,file=pick(root,args.config,args.verifier)
    if not args.check and not args.no_discovery:
        from adapters.discovery import discover
        args.inventory=discover()
    if args.plan:
        brief=None
        survey=None
        if args.candidates:
            from adapters.controller import survey as probe_candidates
            survey=probe_candidates(args.candidates,args.runner,args.approve_probes)
        if kind=='profile':
            raw=read_profile(file)
            spec=raw['project']
            brief=dict(key=raw['key'],goal=spec['goal'],origin=spec.get('origin'),accept=spec['accept'],avoid=spec['avoid'],
                       tasks=spec['tasks'],limit=raw.get('maxParallel',2),resources=raw.get('resources',{}))
        print(json.dumps(dict(kind=kind,brief=brief,survey=survey,inventory=getattr(args,'inventory',None),session=bool(os.environ.get('CODEX_THREAD_ID')),
             next=('核对原生名册与数据源后启动' if kind=='observe' else
                   '取得路由授权并实测，查证能力，核对项目书与分工，再授权调度') if file else '主控须建立包外 office.json 或 project.json，确认仅自己时用 --solo'),ensure_ascii=False))
        return 0
    if args.threads:
        args.threads=Path(os.path.abspath(args.threads))
        need(args.threads.absolute()==args.threads.resolve() and outside(args.threads).is_file(),'会话映射须是包外普通文件')
    base=outside(args.data)/'onboarding'/digest(str(root))[:24]
    path=base/'report.json'
    thread=os.environ.get('CODEX_THREAD_ID')
    need(thread and codex.UUID.fullmatch(thread),'请在负责此项目的 Codex 会话中运行')
    scope=digest([str(root),thread,kind,str(file),read_profile(file) if kind=='profile' else office.read_file(file) if file else None,
                  office.read_file(args.threads) if args.threads else None,
                  (acp.ROOT/'SHA256SUMS').read_text(),
                  [acp.sha(outside(f).read_bytes()) if f else None for f in (args.pool,args.runner,args.verifier)]])
    need(base.resolve()==base and not path.is_symlink(),'请使用独立的本地验收目录')
    collect(acp.ROOT)
    if args.check:
        need(path.is_file(),'尚未启动当前项目的实况验收')
        r=status(path,scope,args.wait)
        if args.members:need(set(r['seats'])==members(args.members),'验收名册不符')
        print(json.dumps(r,ensure_ascii=False))
        return 0 if r['status']=='PASS' or (args.solo and r['status']=='SOLO') else 2
    base.mkdir(mode=0o700,parents=True,exist_ok=True)
    with exclusive(base/'office.lock'), ThreadingHTTPServer(('127.0.0.1',args.port),acp.Handler) as server:
        app,cfg,inventory=configure(args,kind,file)
        server.studio=app
        url='http://127.0.0.1:'+str(server.server_port)+'/'
        try:
            app.observer_check=Acceptance(app,cfg,path,url,scope,inventory,args.solo)
            atomic(base/'cast.json',{a['id']:a['avatar'] for a in cfg['agents']})
            print('ACP Studio '+app.version+' · '+url+' · '+kind,flush=True)
            print('验收记录 '+str(path),flush=True)
            if args.open:
                app.owner=acp.E.key()
                webbrowser.open(url+'#'+app.owner)
            server.serve_forever()
        except KeyboardInterrupt:pass
        finally:
            app.closing=True
            if app.controller:app.controller.shutdown()
            app.slots.close()
            app.pool.shutdown(cancel_futures=True)
            if app.observer_check:
                with app.observer_check.lock:app.observer_check.report(closed=True)
    return 0


def main():
    cli=argparse.ArgumentParser(description='由目标项目的主控 Codex 启动，并在同一会话验收。')
    cli.add_argument('root',type=Path,help='已授权的目标项目目录')
    cli.add_argument('--config',type=Path,help='显式选择包外项目或观察配置')
    cli.add_argument('--data',type=Path,default=Path.home()/'.acp-studio-2.8.3')
    cli.add_argument('--members',help='来自项目名册的全部工位 ID，以逗号分隔')
    cli.add_argument('--threads',type=Path,help='已核准的其他 Codex 工位到会话 UUID 的包外 JSON')
    cli.add_argument('--solo',action='store_true',help='核对项目后确认只有主控')
    cli.add_argument('--pool',type=Path)
    cli.add_argument('--runner',type=Path)
    cli.add_argument('--verifier',type=Path)
    cli.add_argument('--candidates',type=Path,help='待核准路由清单，尚不要求技能分')
    cli.add_argument('--approve-probes',help='已核准的本次清单和执行器摘要，每条最多发起一次挑战')
    cli.add_argument('--no-discovery',action='store_true')
    cli.add_argument('--task',default='正在接入并核对项目办公室',help='本轮可公开的主控任务短句')
    cli.add_argument('--port',type=int,default=0)
    cli.add_argument('--open',action='store_true')
    modes=cli.add_mutually_exclusive_group()
    modes.add_argument('--check',action='store_true')
    modes.add_argument('--plan',action='store_true')
    cli.add_argument('--wait',type=int,default=0,help='验收等待上限，单位秒')
    args=cli.parse_args()
    if os.name!='nt':os.umask(0o077)
    try:
        need(0<=args.wait<=600 and 0<=args.port<=65535,'端口或等待时间越界')
        return run(args)
    except BlockingIOError:
        cli.error('此项目已有接入进程。请在同一会话使用 --check 核对')
    except (OSError,ValueError,TypeError,RuntimeError,KeyError,AttributeError) as error:
        cli.error(str(error)[:140] if type(error) is ValueError else '无法接入，请检查目录、会话与获准来源')


if __name__=='__main__':sys.exit(main())
