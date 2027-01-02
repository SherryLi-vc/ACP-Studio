#!/usr/bin/env python3
"""ACP Studio. Single-owner local control surface, scoped worker API, no embedded model client."""
import sys, hashlib, concurrent.futures, json, mimetypes, os, secrets, threading, webbrowser
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,parse_qs
from office import office as roomkit
from src import engine as E
from templates import checklist
from adapters import process as local_runner, verification
from adapters import studio as view, language
from adapters.cli_language import parser_for, message
from adapters.errors import error_payload
from adapters.workspace_errors import workspace_error
from src.build import need,encode,sha,bundle
from audit import verify_bytes
from supervise import check as supervise

from src.schedule import FairSlots
from adapters.v5 import V5
from adapters import codex
from verify_package import runtime_release
from functools import lru_cache
from adapters.project import Profile,initialize,outside
ROOT=Path(__file__).resolve().parent

@lru_cache(maxsize=1)
def release():
    return runtime_release()

class Studio:
    def __init__(self,folder,external=None,runner=None,profile=None,event_map=None,verifier=None,pool=None):
        self.version,self.build,self.web_hashes=release()
        self.verifier=outside(verifier).read_bytes() if verifier else None
        self.verifier_id=sha(self.verifier) if self.verifier else ''
        self.profile=Profile(profile,self.verifier_id) if profile else None
        if self.profile and self.profile.office.get('sign')=='@version':
            self.profile.office=dict(self.profile.office,sign=('ACP '+self.version if len(self.version)<=6 else self.version))
        folder=self.profile.directory(folder) if self.profile else outside(folder)
        if runner:outside(runner)
        if external:outside(external)
        if event_map:
            need(external,'独立事件映射须与 --observe 一起使用')
            outside(event_map)
        limit=self.profile.limit if self.profile else 2
        self.folder=folder.resolve();self.runner=runner.read_bytes() if runner else None
        self.runner_id=sha(self.runner) if self.runner else '';self.closing=False
        folder.mkdir(parents=True,exist_ok=True,mode=0o700)
        self.store=E.Store(folder/'studio.sqlite',checklist)
        self.profile_id=self.profile.register(self.store) if self.profile else None
        self.site=(ROOT/'templates/site_v2.py').read_bytes()
        # Keep the exact runner pinned by unfinished 2.8.3 projects.
        self.sites={sha(raw):raw for raw in (self.site,(ROOT/'templates/site.py').read_bytes())}
        self.site_id=sha(self.site)
        self.owner=None;self.lock=threading.Lock()
        self.live={}
        self.inventory=None
        self.bridge=None
        self.controller=None
        if pool:
            from adapters.controller import Controller
            self.controller=Controller(self,pool)
        self.observer_check=None
        self.codex=None
        self.sessions={}
        self.bound=None
        self.solo=False
        self.pool=concurrent.futures.ThreadPoolExecutor(limit)
        self.slots=FairSlots(self.pool,limit);self.v5=None
        self.example=roomkit.validate(roomkit.read_file(ROOT/'examples/office.json'))
        self.external=None
        if external:
            raw=roomkit.read_file(external)
            need(raw['source']['type'] in ('collaboration','file','http','directory'),'只接受已授权的只读来源')
            if event_map:
                need('eventTypes' not in raw['source'],'请只使用一种事件映射来源')
                raw['source']['eventTypes']=roomkit.read_file(event_map)
            cfg=roomkit.validate(raw)
            self.external=(cfg,roomkit.Stream(roomkit.make_reader(raw['source'],external.parent,cfg['example']),cfg,roomkit.task_labels(raw)))
    def bind_codex(self,thread,target=None,caption=''):
        # A thread belongs to exactly one explicitly selected office, never the demo.
        if not thread:
            need(not target and not caption,'请先用 --codex 选择一个本机会话')
            return
        candidates=[k for k in (self.profile_id,'observed' if self.external else None,
                                'v5' if self.v5 else None) if k]
        need(target or len(candidates)<=1,'多个来源时请用 --codex-project 指定一个项目')
        solo=not target and not candidates
        pid=target or (candidates[0] if candidates else 'observed')
        need(pid!='demo','演示数据不能绑定真实会话')
        if solo:
            cfg=roomkit.validate(dict(title='Codex 研发实况',sign='CODEX',source={'type':'file'},
                                agents=[dict(id='lead',name='Codex',zone='LEAD',avatar='bear')]))
        elif pid=='observed':
            need(self.external and not self.external[0]['example'],'请选择真实观察源')
            cfg=self.external[0]
        elif pid=='v5':
            need(self.v5,'请先选择队列')
            cfg=self.v5.config
        else:
            with self.store.tx(False) as db:
                cfg=view.config(self.store.load(db,pid),self.presentation(pid))
        session=codex.Session(codex.locate(thread),caption)
        self.bound,self.codex,self.solo,self.chief=pid,session,solo,cfg['lead']
        self.sessions={self.chief:session}
        if solo:self.external=(cfg,None)

    def roster(self,pid,cfg):
        if self.bound!=pid:return cfg
        names={a['name'] for a in cfg['agents'] if a['id']!=self.chief}
        def bind(a):
            if a['id'] not in self.sessions:return a
            a=dict(a,agent='Codex',program=False,codex=True)
            a.pop('script',None)
            if a['id']!=self.chief:return a
            name=a['name']
            if name=='主控' and 'Codex' not in names:name='Codex'
            return dict(a,name=name,role='Codex · 项目负责人')
        return dict(cfg,agents=[bind(a) for a in cfg['agents']])

    def snapshot(self,pid,english=False):
        bound=self.bound==pid
        if pid=='observed' and self.external:
            cfg,stream=self.external
            data=stream.poll() if stream else None
            if data is None and bound:
                # Codex stays observable if the scheduler has stopped reporting.
                data=roomkit.snapshot(dict(version=1,agents=[]),cfg)
                data['issues']=[] if self.solo else ['offline']
            need(data,'没有新鲜读数')
        elif pid=='v5' and self.v5:
            data=self.v5.read()[1]
        else:
            p=self.store.read(pid)
            dispatch=self.controller.status(p) if self.controller and self.controller.pid==pid else None
            data=view.room(p,self.presentation(pid),E.W.directed(self.store,p),dispatch)
            if english:language.room(data)
        return self.session_overlay(pid,data)

    def session_overlay(self,pid,data):
        if self.bound!=pid:return data
        samples={k:s.sample(k) for k,s in self.sessions.items()}
        row=samples[self.chief]
        team=[samples.get(a['id'],a) for a in data['agents']]
        issues=list(data['issues'])
        if not any(a.get('reason')=='missing' for a in team):
            issues=[v for v in issues if v!='missing']
        for sample in samples.values():
            if sample['state']=='unknown':issues.append(sample['reason'])
        project=data['project']
        if self.solo:
            stage={'running':'处理本轮请求','idle':'本轮已完成','unknown':'等待信号'}[row['state']]
            project=dict(at=row['at'],stage=stage,source='本机 Codex 会话',
                         summary=row.get('task') or ('本轮已结束，等待下一次请求。' if row['state']=='idle' else '暂时无法确认会话状态。'))
        return dict(data,agents=team,project=project,issues=sorted(set(issues)))

    def quest(self,pid,english=False):
        # No observer checks, dispatch, command or lease renewal. One ledger revision.
        with self.store.tx(False) as db:
            p=self.store.load(db,pid)
        office=self.presentation(pid)
        cfg=self.roster(pid,view.config(p,office))
        if english:language.config(cfg,office)
        room=self.session_overlay(pid,view.room(p,office))
        return view.expedition(p,cfg,room)

    def presentation(self,pid):
        return self.profile.office if self.profile and pid==self.profile_id else None
    def resource(self,pid,t):
        return E.P.resource(t)
    def pair(self):
        with self.lock:
            need(not self.owner,'本次启动已绑定另一个浏览器。可在启动窗口停止后重新打开。')
            self.owner=E.key()
            return dict(session=self.owner)
    def run(self,pid):
        if self.controller and self.controller.pid==pid:
            self.controller.event.set()
            return
        p=self.store.read(pid)
        if p.get('dispatch') or p.get('backend'):return
        if p['phase']!='active':return
        if p['mode']=='quick':fn,args=self.generate,()
        elif p.get('runner') and p['runner'] in (self.runner_id,*self.sites):fn,args=local_runner.execute,(self,)
        else:return
        batch=[]
        for tid,denied in E.allowed(p).items():
            if denied:continue
            t=E.task_of(p,tid)
            if E.remaining(p,t):
                ticket=(pid,tid,p['version'],p.get('epoch',0),t['turn'])
                batch.append((self.resource(pid,t),ticket,fn,args+ticket))
        self.slots.enqueue(pid,batch)
    def generate(self,pid,tid,version,epoch,turn):
        def begin(p):
            t=E.task_of(p,tid)
            need(p['mode']=='quick' and E.current(p,t,version,epoch,turn),'任务过期')
            b=E.claim(p,t)
            E.pulse(p,t,b)
            return b,p,t
        try:b,p,t=self.store.apply(pid,'start',begin)
        except ValueError:return
        try:
            files=checklist.generate(p,t)
            self.store.apply(pid,'generate',lambda state:E.receive(state,E.task_of(state,tid),b,files,'已对照本机清单模板。',True,checklist))
        except Exception:
            def stop(p):
                t=E.task_of(p,tid)
                E.lease(p,t,b)
                E.revoke(t);t['state']='BLOCKED';t['reason']='生成或校验失败，请核对当前输入。'
                E.history(p,t['reason'],'audit','lead')
            try:self.store.apply(pid,'blocked',stop)
            except ValueError:pass
    def command(self,b):
        if self.bridge and self.bridge.pid==b.get('project') and b.get('action') in (
                'pause','archive','apply','revise','retry','return','authorizeBackend'):
            with self.bridge.sendLock:return self._command(b)
        return self._command(b)
    def _command(self,b):
        op=b.get('action');pid=b.get('project')
        if op=='locateIssue':
            need(self.bridge and self.bridge.pid==pid,'请连接原后端')
            return self.bridge.locate(b)
        if op=='authorizeBackend':
            need(self.bridge and self.bridge.pid==pid,'项目没有连接外部后端')
            return self.bridge.authorize(b)
        if op in ('probeRoutes','startDispatch','dispatchStatus'):
            need(self.controller and pid==self.controller.pid,'此项目未配置持续调度')
            if op=='probeRoutes':return self.controller.probe(b)
            if op=='startDispatch':return self.controller.start(b)
            return self.controller.status(self.store.read(pid))
        if op in ('preview','apply') and (b.get('patch') or {}).get('add'):
            managed=self.controller and pid==self.controller.pid
            need(not self.store.read(pid).get('backend'),'外部阶段新增任务请建立新的授权计划')
            if managed or self.store.read(pid).get('dispatch'):
                need(managed and all(row.get('id') in self.controller.pool['tasks'] for row in b['patch']['add']),
                     '请用原池中预留的分工编号。新增未核准分工请开下一阶段，另行确认模型池。')
        if self.controller and pid==self.controller.pid:
            need(op not in ('enable','grant'),'当前项目使用专岗调度，请先实测并授权路由')
        if op=='handoff':return E.W.handoff(self.store.read(pid))
        if op in ('mark','viewed','rooms','group','window','roll','closeRoom','post','bindThread'):
            return E.W.conversation(self.store,b)
        if op=='priorFiles':
            with self.store.tx(False) as db:
                files=E.W.prior_files(self.store,db,self.store.load(db,pid))
                return {k:sha(v.encode()) for k,v in files.items()}
        if op in ('attach','detach','attachPrior'):
            need(op=='detach' or not self.store.read(pid).get('backend'),'外部执行未开放素材传输，请先拆分或使用本机项目')
            return E.W.materials(self.store,b)
        if op=='create':
            need(not b.get('verifier') or b.get('verifier')==self.verifier_id,'验收器未授权')
            request=b.get('request','')
            rid=b.get('runner','')
            need(type(rid) is str and (not rid or b['mode']=='custom' and rid==self.runner_id),'执行器未授权')
            template=b.get('preset')=='site'
            if template:
                rid=self.site_id
                from templates.site_plan import plan
                b=plan(b)
            pid=self.store.create(b,rid,request,initialize=view.seat_plan,template=template);self.run(pid)
            return dict(id=pid)
        if op in ('preview','apply','verify'):
            p=self.store.read(pid)
            need(p.get('schema')==2 and p['runner'] not in self.sites,'当前项目不支持此操作')
            if op=='apply':
                previous=next((c['report'] for c in p['changes'] if c.get('report',{}).get('ticket')==b.get('ticket') and c.get('patch')==b.get('patch')),None)
                if previous:return previous
            if op=='preview':
                need(type(b.get('rev')) is int and p['control']<=b['rev']<=p['rev'],'请刷新后重新预览')
                planned,report=E.changes.preview(p,b['patch'],E.now())
                view.config(planned,self.presentation(pid))
                return report
            if op=='verify':
                t=E.task_of(p,b['id'])
                need(p['phase']=='active' and t['seal']==b.get('seal') and p['control']<=b['rev']<=p['rev'],'交付已变化')
                proof=verification.verify(p,t,self.verifier)
                def save_proof(q):
                    current=E.task_of(q,t['id'])
                    need(q['phase']=='active' and current['state']=='SUBMITTED' and current['seal']==proof['seal']
                         and q['control']==p['control'],'验证期间项目已变化，请重试')
                    current['reviewRev']=q['rev']+1
                    current['proof']=proof
                    current['reason']='入口验证通过，待核对' if proof['status']=='PASS' else '入口验证未通过，请核实'
                    E.history(q,current['name']+' · '+current['reason'],'audit','lead','report')
                    return proof
                return self.store.apply(pid,'verify',save_proof)
        if op=='enable':
            current=self.store.read(pid)
            need(not current.get('preparing') and not E.C.pending(current),'请先确认开工任务书')
            need(self.profile and pid==self.profile_id and self.runner_id and b.get('runner')==self.runner_id
                 and b.get('approved') is True,'需明确批准本次已配置的执行器')
            def bind(p):
                E.active(p)
                need(not p.get('backend'),'外部执行项目不能同时绑定本机执行器')
                need(not p['runner'] and not p['total'] and not p['grants'] and p['rev']==b.get('rev'),'项目已在执行、已授权或版本已变化')
                p['runner']=self.runner_id
                E.history(p,'已批准当前执行器，按依赖顺序开始。')
            self.store.apply(pid,'enable',bind)
            self.run(pid)
            return dict(id=pid)
        if op=='download':
            def get(p):
                need(p['phase'] in ('review','accepted','recorded') and p['candidate']==b.get('candidate'),'候选已失效')
                raw=bundle(p,checklist);verify_bytes(raw,p['candidate'])
                p['downloaded']=p['candidate']
                return raw
            return self.store.apply(pid,'download',get)
        if op=='files':
            t=E.task_of(self.store.read(pid),b.get('id'))
            need(t['result'] and t['seal']==b.get('seal'),'回执已变化')
            return t['result']['files']
        live=None
        if op in ('approve','accept'):
            before=self.store.read(pid)
            if before.get('backend'):
                from src import external as X
                need(self.bridge and self.bridge.pid==pid,'请连接原后端，重新核对交付')
                if op=='approve':
                    seat=E.task_of(before,b.get('id'))
                    need(seat['state']=='SUBMITTED' and seat['seal']==b.get('seal'),'请重新核对交付')
                live=self.bridge.revalidate(before,X.selection(before,b['id'] if op=='approve' else None))
                if op=='accept':b,live=self.bridge.stage_review(before,b,live)
        def operate(p):
            if op=='retry':
                child=self.live.get((pid,b['id']))
                need(child is None or child.poll() is not None,'旧进程仍在执行，暂不可重派')
            result=E.operator(p,b,checklist,live)
            if op=='apply':view.seat_plan(p,self.presentation(pid))
            return result
        result=self.store.apply(pid,op,operate)
        if self.bridge and pid==self.bridge.pid and op in ('pause','archive','apply','revise','retry','return'):
            self.bridge.authority=''
        if op in ('pause','archive'):self.slots.cancel_waiting(pid)
        if op in ('resume','retry','revise','approve','return','apply','supersede','freeze','revisit'):self.run(pid)
        return result or dict(id=pid)

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def setup(self):
        super().setup();self.connection.settimeout(9)
    def send(self,obj,mime='application/json',code=200):
        if code>=400 and isinstance(obj,dict) and isinstance(obj.get('error'),str):
            locale='en' if self.headers.get('X-ACP-Language')=='en' else 'zh-CN'
            payload=workspace_error(obj['error'],locale)
            if payload is None:
                payload=error_payload(obj['error'])
                if locale=='en':
                    payload['error']=language.label(obj['error'])
            obj={**obj,**payload}
        if not isinstance(obj,bytes):obj=encode(obj)
        self.send_response(code)
        self.send_header('Content-Type',mime+('; charset=utf-8' if mime.startswith('text/') else ''))
        self.send_header('Content-Length',str(len(obj)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-ACP-Version',self.server.studio.version)
        self.send_header('X-ACP-Build',self.server.studio.build)
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; frame-ancestors 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: https://api.open-meteo.com https://geocoding-api.open-meteo.com; object-src 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(obj)
    def route(self,write):
        base='127.0.0.1:'+str(self.server.server_port)
        need(self.headers.get('Host')==base and self.headers.get('Origin','http://'+base)=='http://'+base
             and self.headers.get('Sec-Fetch-Site','none') in ('same-origin','none'),'请求来源不符合本机范围')
        u=urlsplit(self.path);path=u.path
        app=self.server.studio
        english=self.headers.get('X-ACP-Language')=='en'
        if not write:
            if path=='/api/version':return self.send(dict(version=app.version,build=app.build))
            if path in ('/','/ui.css','/ui.js','/errors.mjs','/quest.mjs','/dispatch.js','/coordination.js','/workspace.js','/icons.js','/skins.js','/fonts/Manrope.ttf','/fonts/NotoSerifSC.ttf'):
                file=ROOT/'web'/('index.html' if path=='/' else path[1:])
            elif path.startswith('/room/') and path[6:] in (*roomkit.ASSETS,'hero.js'):
                file=ROOT/'office/public'/path[6:]
            else:file=None
            if file:
                need(file.resolve()==file,'无效资源')
                raw=file.read_bytes()
                need(hashlib.sha256(raw).digest()==app.web_hashes.get(file.relative_to(ROOT).as_posix()),
                     '页面文件与当前服务不一致，请重新启动同一版本')
                return self.send(raw,'font/ttf' if file.suffix=='.ttf' else 'text/javascript' if file.suffix=='.mjs' else roomkit.MIME.get(file.suffix,'application/octet-stream'))
        if write:
            need(not getattr(app,'observer_only',False) or path=='/pair','只读入口不接受操作')
            need(self.headers.get('X-ACP-Build',app.build)==app.build,'页面版本已变化，请刷新后重试')
            size=int(self.headers.get('Content-Length','-1'))
            upload=path=='/command' and app.owner and secrets.compare_digest(self.headers.get('X-ACP',''),app.owner)
            need(self.headers.get('content-type')=='application/json' and 1<=size<=(6000000 if upload else 1048576),'请求大小或格式无效')
            data=self.rfile.read(size)
            if path=='/command' and size<=1048576:
                b=E.P.parse_configuration(data.decode('utf-8-sig'))
            else:b=roomkit.parse(data) if size<=1048576 else json.loads(data,object_pairs_hook=E.P.unique)
            need(type(b) is dict and (size<=1048576 or b.get('action')=='attach'),'缺少参数或超过范围')
            if path=='/worker':
                if b.get('action') in ('pulse','submit') and 'model' in b:
                    b['model']=roomkit.model_name(b['model'])
                if b.get('action') in ('asset','input','rooms','viewed','window','post','bindThread','packet'):
                    return self.send(E.W.conversation(app.store,b,True))
                need(b.get('action') in ('claim','pulse','submit','fail','sync','adopt','propose','dispute'),'开发席不能操作主控')
                return self.send(app.store.apply(b['project'],b['action'],lambda p:E.agent(p,b)))
            if path=='/pair' and self.headers.get('X-ACP')=='local':return self.send(app.pair())
        token=self.headers.get('X-ACP','')
        if not app.owner or not secrets.compare_digest(token,app.owner):return self.send(dict(error='请从启动入口重新连接'),code=401)
        if write:
            if path=='/api/observed' and app.observer_check:
                need(b.get('project')==app.bound,'观察记录项目不符')
                return self.send(app.observer_check.receive(b))
            need(path=='/command','未知入口')
            result=app.command(b)
            if isinstance(result,bytes):return self.send(result,'application/zip')
            return self.send(result)
        pid=parse_qs(u.query).get('project',[''])[0]
        query=parse_qs(u.query)
        if path=='/api/inventory':
            return self.send(app.inventory or dict(notice='未启用盘点'))
        if path=='/api/catalog':
            return self.send(E.W.catalog(app.store,query.get('q',[''])[0],query.get('status',[''])[0],int(query.get('offset',[0])[0])))
        if path=='/api/projects':return self.send(dict(version=app.version,build=app.build,projects=app.store.listing('recent' in query),profile=app.profile_id,parallel=app.slots.limit,v5=bool(app.v5),observer=bool(app.external),observerOnly=getattr(app,'observer_only',False),codexProject=app.bound,codexOnly=app.solo,runner=app.runner_id,verifier=app.verifier_id,site=app.site_id,sites=list(app.sites)))
        if path=='/api/v5' and app.v5:return self.send(app.v5.read()[0])
        if path=='/api/config':
            if pid=='v5' and app.v5:cfg=app.v5.config
            elif pid=='demo':cfg=app.example
            elif pid=='observed' and app.external:cfg=app.external[0]
            else:
                state=app.store.read(pid)
                cfg=view.config(state,app.presentation(pid))
                if state['runner'] in app.sites:
                    for a in cfg['agents']:
                        a['program']=True
                        a.setdefault('script','site_v2.py' if state['runner']==app.site_id else 'site.py')
                if english:language.config(cfg,app.presentation(pid))
            return self.send(app.roster(pid,cfg))
        if path=='/api/quest':return self.send(app.quest(pid,english))
        if path=='/api/snapshot':
            packet=app.snapshot(pid,english)
            if app.observer_check and app.bound==pid:
                packet=app.observer_check.issue(packet)
            return self.send(packet)
        if path=='/api/audit':return self.send(supervise(app.store.path,pid))
        if path=='/api/project':
            state=app.store.read(pid)
            managed=app.controller and pid==app.controller.pid
            info=app.controller.status(state) if managed else None
            backend=app.bridge.status(state) if app.bridge and pid==app.bridge.pid else (
                dict(name='外部执行',online=False,active=False,error='未连接，请用原来的后端配置重新打开') if state.get('backend') else None)
            info_view=view.public(state)
            if english:language.project(info_view,state['runner'] in app.sites or state['mode']=='quick')
            return self.send(dict(info_view,backend=backend,pendingMessages=E.W.inbox(app.store,state),
                dispatch=info,detached=bool(state.get('dispatch') and not managed)))
        self.send({},code=404)
    def handle_request(self,write):
        try:self.route(write)
        except (BrokenPipeError,ConnectionResetError,TimeoutError):pass
        except (KeyError,AttributeError,TypeError,UnicodeError,OverflowError,RecursionError,json.JSONDecodeError):
            self.send(dict(error='请求字段无效，请检查格式'),code=400)
        except ValueError as e:self.send(dict(error=str(e)[:160]),code=409)
        except Exception:self.send(dict(error='服务未完成操作，请检查本机数据目录'),code=500)
    def do_GET(self):self.handle_request(False)
    def do_POST(self):self.handle_request(True)

def main(driver_factory=None,observer_only=False):
    cli=parser_for(sys.argv[1:],bool(driver_factory),version=release()[0])
    a=cli.parse_args()
    if driver_factory and (not a.profile or a.runner or a.pool or a.v5_db or a.observe):
        cli.error(message('conflict',a.lang))
    if os.name!='nt':os.umask(0o077)
    if a.init_profile:
        try:initialize(a.init_profile)
        except (OSError,ValueError) as err:cli.error(str(err))
        print(message('created',a.lang))
        return
    with ThreadingHTTPServer(('127.0.0.1',a.port),Handler) as server:
        try:
            queue=V5(outside(a.v5_db) if a.v5_db else None,a.v5_project) if a.v5_db or a.v5_project else None
            app=server.studio=Studio(a.data,a.observe,a.runner,a.profile,a.event_map,a.verifier,a.pool)
            app.observer_only=observer_only
            if not a.no_discovery:
                from adapters.discovery import discover
                app.inventory=discover()
            app.v5=queue
            if driver_factory:
                from adapters.external import Bridge
                Bridge(app,driver_factory(a.connection))
            app.bind_codex(a.codex,a.codex_project,a.codex_task or '')
        except (ValueError,TypeError,KeyError,OSError) as err:
            cli.error(str(err) if type(err) is ValueError else message('invalid',a.lang))
        url='http://127.0.0.1:'+str(server.server_port)+'/'
        if a.open:app.owner=E.key()
        print('ACP Studio '+app.version+'  '+url+'   '+message('stop',a.lang),flush=True)
        if a.open:threading.Timer(.25,webbrowser.open,args=(url+'#'+app.owner,)).start()
        if app.bridge:app.bridge.launch()
        try:server.serve_forever()
        except KeyboardInterrupt:pass
        finally:
            app.closing=True
            if app.bridge:app.bridge.shutdown()
            if app.controller:app.controller.shutdown()
            app.slots.close();app.pool.shutdown(cancel_futures=True)
if __name__=='__main__':main()
