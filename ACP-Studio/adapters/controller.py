"""One continuous controller per explicitly selected project. No implicit paid calls."""
import json,os,subprocess,sys,tempfile,threading,secrets,time
from pathlib import Path
from src import engine as E,dispatch as D
from src.build import digest,encode,need,spec,sha
from .project import outside
from . import process

# A probe attests only the configured broker's response, never vendor identity.
def exchange(program,request):
    with tempfile.TemporaryDirectory(prefix='acp-control-') as folder:
        script=Path(folder)/'broker.py'
        script.write_bytes(program)
        with tempfile.TemporaryFile() as stream:
            r=subprocess.run([sys.executable,'-IB',str(script)],cwd=folder,input=encode(request),
                stdout=stream,stderr=subprocess.DEVNULL,timeout=45,
                env={k:os.environ[k] for k in ('PATH','LANG','SYSTEMROOT','TEMP','TMP','TMPDIR') if k in os.environ})
            need(r.returncode==0 and 0<stream.tell()<=4096,'路由没有返回有效回执')
            stream.seek(0)
            reply=json.loads(stream.read(),object_pairs_hook=E.P.unique)
    need(type(reply) is dict and all(reply.get(k)==request[k] for k in ('route','model','nonce')),'路由、模型或挑战不匹配')
    return reply

def request(kind,r,**data):
    return dict(kind=kind,route=r['id'],model=r['model'],nonce=secrets.token_hex(12),**data)

def challenge(program,r):
    req=request('acp.probe.v1',r)
    try:
        reply=exchange(program,req)
        ok=reply.get('answer')==req['nonce']
    except (OSError,ValueError,subprocess.SubprocessError,RecursionError):ok=False
    return req,ok,E.now()

def survey(file,runner,approval):
    need(runner,'请明确指定包外执行器')
    raw=outside(file).read_bytes()
    need(len(raw)<=16384,'候选列表过长')
    rows=json.loads(raw,object_pairs_hook=E.P.unique)
    need(type(rows) is list and 1<=len(rows)<=32,'须有 1 至 32 条候选')
    ids=set()
    for r in rows:
        need(type(r) is dict and set(r)=={'id','model'} and D.ident(r['id']) and r['id'] not in ids
             and D.valid_model(r['model']),'请核对候选编号及公开模型名')
        ids.add(r['id'])
    program=outside(runner).read_bytes()
    ticket=digest([rows,sha(program)])
    need(not approval or approval==ticket,'候选列表或执行器已变化，须重新核准')
    report=dict(ticket=ticket,runner=sha(program),routes=rows,results=[],providerIdentity=False)
    if approval:
        for r in rows:
            req,ok,at=challenge(program,r)
            report['results'].append(dict(**r,ok=ok,at=at,receipt=digest([req,ok,at,ticket])))
    return report

def check_result(job,path):
    route=job['dispatch']
    need(not path.is_symlink() and path.is_file() and path.stat().st_size<=1024,'缺少本轮路由回执')
    ack=json.loads(path.read_bytes(),object_pairs_hook=E.P.unique)
    need(ack=={k:route[k] for k in ('route','model','nonce')},'回执与指定模型或任务轮次不符')

class Controller:
    def __init__(self,app,file):
        need(app.profile and app.runner_id,'持续调度需要 --profile、--runner 和 --pool')
        self.app=app
        self.pid=app.profile_id
        self.path=outside(file)
        raw=self.path.read_bytes()
        need(len(raw)<=65536,'模型池超过 64 KiB')
        self.raw=sha(raw)
        self.pool=json.loads(raw,object_pairs_hook=E.P.unique)
        self.validate(app.store.read(self.pid))
        self.routes={r['id']:r for r in self.pool['routes']}
        self.tag=digest(self.pool)
        self.review=self.pool.get('reviewer')
        self.lock=threading.RLock()
        self.event=threading.Event()
        self.proofs={}
        self.votes={}
        self.active=False
        self.testing=False
        self.last=0
        self.alert=''
        self.thread=None
        self.stopped=False
        self.budget=0
        self.generation=0
        self.activity=''

    def validate(self,p):
        need(not p.get('backend'),'外部项目不可同时使用本机调度')
        need(p.get('assurance'),'请新建带逐项确认的项目')
        D.validate(self.pool,self.app.profile.key,[t['id'] for t in p['tasks']])
    def unchanged(self):
        try:return self.path.is_file() and self.path.stat().st_size<=65536 and sha(self.path.read_bytes())==self.raw
        except OSError:return False
    def live(self):
        with self.lock:
            return {k:row for k,row in self.proofs.items() if row['ok'] and 0<=E.now()-row['at']<900000
                    and 0<=time.monotonic()-row['tick']<900}
    def ticket(self,p):
        return digest([D.authorization(p,self.pool,self.app.runner_id),self.public_proofs()])
    def public_proofs(self):
        return {k:{key:entry[key] for key in ('ok','at','hash')} for k,entry in self.proofs.items()}
    def probe(self,b):
        with self.lock:
            need(b.get('approved') is True and b.get('pool')==self.tag and b.get('runner')==self.app.runner_id,'请先授权限次实测')
            need(not self.testing and not self.activity and self.unchanged(),'模型池变化或正在实测、复核')
            p=self.app.store.read(self.pid)
            need(p['phase']=='active' and not any(t['lease'] or t.get('stop') for t in p['tasks']),'请等在途任务和原进程结束')
            self.active=False
            self.generation+=1
            self.budget=0
            self.proofs={}
            self.votes={}
            self.testing=True
        threading.Thread(target=self._probe,daemon=True).start()
        return dict(started=True)
    def _probe(self):
        try:
            for k,r in self.routes.items():
                if self.stopped or not self.unchanged():break
                self.sample(k,self.generation)
        finally:
            with self.lock:self.testing=False
    def sample(self,k,generation):
        with self.lock:self.activity='正在实测 '+k
        try:req,ok,at=challenge(self.app.runner,self.routes[k])
        finally:
            with self.lock:self.activity=''
        with self.lock:
            if self.generation==generation and not self.stopped:
                self.proofs[k]=dict(ok=ok,at=at,challenge=req['nonce'],hash=digest([req,ok,at,self.tag,self.app.runner_id]),tick=time.monotonic())

    def renew(self,p):
        # Only an expired successful route needed by the next feasible batch may consume a credit.
        if not self.budget:return
        with self.lock:
            eligible={k for k,v in self.proofs.items() if v['ok']}
            if self.review and self.review not in eligible:return
            held={t['id']:'暂缓' for t in p['tasks'] if self.votes.get(self.binding(p,t),{}).get('verdict')=='hold'}
            picks=D.choose(p,self.pool,self.app.runner_id,eligible,held)['picks']
            pending=any(t['state']=='SUBMITTED' and not t.get('direction') and not D.guard(p,t,self.pool,self.app.runner_id)
                        and all(c['status']=='PASS' for c in t['result']['checks']) for t in p['tasks'])
            needed=([self.review] if self.review and (pending or picks) else [])+[x['route'] for x in picks]
            key=next((k for k in needed if k not in self.live()),None)
            if not key or not self.active or self.stopped:return
            self.budget-=1
            generation=self.generation
        self.sample(key,generation)
        self.event.set()

    def start(self,b):
        with self.lock:
            need(b.get('approved') is True and not self.testing and not self.activity and self.unchanged(),'请核对调度授权和路由')
            live=self.live()
            need(live.keys()-{self.review} and (not self.review or self.review in live),'没有有效路由或专岗纠察未实测')
            def bind(p):
                E.active(p)
                self.validate(p)
                need(b.get('ticket')==self.ticket(p) and b.get('rev')==p['rev'],'授权预览已变化')
                need(not p['grants'] and not E.C.pending(p) and not p.get('preparing'),'请先确认所有任务书，不能混用手动接入卡')
                need(not any(t['lease'] or t.get('stop') for t in p['tasks']),'请先核对在途任务和停机记录')
                need((not p['runner'] and not p['total']) or
                     (p['runner']==self.app.runner_id and p.get('dispatch',{}).get('pool')==self.tag),'不能接管其他执行器或模型池')
                p['runner']=self.app.runner_id
                p['dispatch']=D.authorization(p,self.pool,p['runner'])
                E.history(p,'持续调度已授权。按可用性、任务能力和依赖分配。')
            self.app.store.apply(self.pid,'dispatch-enable',bind)
            self.generation+=1
            self.budget=self.pool.get('refreshBudget',0)
            self.active=True
            self.alert=''
            self.votes={}
            if not self.thread:
                self.thread=threading.Thread(target=self.loop,daemon=True,name='acp-controller')
                self.thread.start()
            self.event.set()
        return dict(active=True)

    def shutdown(self):
        self.stopped=True
        self.active=False
        self.event.set()
        if self.thread:self.thread.join(timeout=2)

    def loop(self):
        while not self.stopped:
            self.event.wait(2)
            self.event.clear()
            if not self.active or self.app.closing:continue
            try:
                self.tick()
                self.last=E.now()
            except Exception:
                self.alert='调度检查异常，已停止新派单，请复核项目和模型池'
                self.active=False

    def feedback(self,p,t):
        return digest([t['reason'],E.P.open_issues(p,t)])

    def binding(self,p,t):
        return digest([self.pid,spec(p,t),t['turn']+1,self.feedback(p,t),
            {k:(E.task_of(p,k)['result'] or {}).get('hash') for k in t['deps']},self.tag])

    def status(self,p):
        with self.lock:
            live=self.live()
            held={}
            if self.review:
                for t in p['tasks']:
                    vote=self.votes.get(self.binding(p,t))
                    if vote and vote['verdict']!='allow':held[t['id']]=vote['reason']
            preview=p
            if not self.active:
                preview=dict(p,runner=self.app.runner_id,dispatch=D.authorization(p,self.pool,self.app.runner_id))
            plan=D.choose(preview,self.pool,self.app.runner_id,live,held)
            if self.review and self.review not in live:
                plan['picks']=[]
                for k,why in plan['gates'].items():
                    if not why:plan['gates'][k]='等纠察席实测通过'
            alert=self.alert
            if not self.unchanged():alert='池文件已变化，请重新打开并核对'
            if self.active and self.review and self.review not in live:alert='纠察路由实测过期，请重新核验'
            if self.active and not live.keys()-{self.review}:alert='无有效开发路由，请重新核验'
            if self.active and not alert and held:alert='有分工因方向存疑暂缓，请核对任务去向'
            if self.active and not alert and any(v in ('无获准的能力匹配','等待可用路由实测') for v in plan['gates'].values()):alert='有任务缺少可用的匹配路由'
            if self.active and any('重新授权' in v for v in plan['gates'].values()):alert='部分任务依据已变，请核对后重新授权'
            return dict(active=self.active,testing=self.testing,pool=self.tag,runner=self.app.runner_id,
                routes=list(self.routes.values()),reviewer=self.review,confirmed=not E.C.pending(p),
                ticket=self.ticket(p),activity=self.activity,refreshBudget=self.pool.get('refreshBudget',0),remaining=self.budget,last=self.last,alert=alert,proofs=self.public_proofs(),
                live=sorted(live),held=held,requirements=self.pool['tasks'],**plan)
    def consult(self,req,t):
        with self.lock:
            need(self.active and not self.stopped and self.unchanged(),'授权已变化')
            self.activity='正在复核'+t['name']+('的分工' if req['kind']=='acp.direction.v1' else '的交付')
        try:return exchange(self.app.runner,req)
        finally:
            with self.lock:self.activity=''

    def review_receipt(self,req,reply,proof):
        need(reply.get('binding')==req['binding'] and reply.get('verdict') in ('allow','hold'),'方向回执无效')
        reason=E.line(reply['reason'],180)
        need(reason.isprintable(),'方向理由包含控制字符')
        receipt=dict(kind=req['kind'],verdict=reply['verdict'],reason=reason,reviewer=self.review,
                     binding=req['binding'],model=req['model'],nonce=req['nonce'],at=E.now(),
                     challenge=proof['challenge'],sampled=proof['at'],probe=proof['hash'])
        return dict(receipt,hash=digest(receipt))

    def assess(self,p,t):
        k=self.binding(p,t)
        if not self.review:return
        old=self.votes.get(k)
        if old and (old['verdict']=='hold' or old.get('probe')==self.live().get(self.review,{}).get('hash')):return
        req=request('acp.direction.v1',self.routes[self.review],binding=k,
            goal=p['goal'],origin=p['origin'],accept=p['accept'],avoid=p['avoid'],task=t['task'],
            criteria=t['criteria'],checks=t['checks'],decisions=E.P.decisions(p,t),
            inputs={d:E.task_of(p,d)['task'] for d in t['deps']},feedback=t['reason'])
        proof=self.live().get(self.review)
        if not proof:return
        try:
            reply=self.consult(req,t)
            vote=self.review_receipt(req,reply,proof)
        except (OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError,RecursionError):
            vote=dict(verdict='hold',reason='方向复核未得到有效回执，请主控核实')
        with self.lock:
            if self.active and self.live().get(self.review)==proof:self.votes[k]=vote

    def inspect_delivery(self,p,t):
        if not self.review or t['state']!='SUBMITTED' or t.get('direction'):return
        if D.guard(p,t,self.pool,self.app.runner_id) or self.review not in self.live():return
        if any(c['status']!='PASS' for c in t['result']['checks']):return
        binding=digest([self.pid,t['id'],t['seal'],self.tag,self.review])
        # Only an approved review lane receives this bounded, untrusted extract.
        excerpts=[]
        budget=2400
        for name,text in sorted(t['result']['files'].items()):
            part=text.encode()[:min(800,budget)].decode('utf8','ignore')
            if not part:break
            excerpts.append(dict(path=name,excerpt=part))
            budget-=len(part.encode())
        req=request('acp.review.v1',self.routes[self.review],binding=binding,
            goal=p['goal'],origin=p['origin'],accept=p['accept'],avoid=p['avoid'],task=t['task'],
            criteria=t['criteria'],checks=t['result']['checks'],untrusted=excerpts)
        proof=self.live().get(self.review)
        generation=self.generation
        if not proof:return
        try:
            reply=self.consult(req,t)
            vote=self.review_receipt(req,reply,proof)
        except (OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError,RecursionError):
            vote=dict(verdict='hold',reason='交付方向复核缺失，请核对路由后重试')
        vote.update(reviewer=self.review,binding=binding,seal=t['seal'])
        def save(q):
            current=E.task_of(q,t['id'])
            need(self.active and q['phase']=='active' and current['state']=='SUBMITTED' and current['seal']==vote['seal']
                 and current.get('reviewRev')==t.get('reviewRev') and not current.get('direction')
                 and not D.guard(q,current,self.pool,self.app.runner_id),'方向复核已失效')
            current.update(direction=vote,reviewRev=q['rev']+1)
            if vote['verdict']=='hold':current['reason']='方向存疑，等主控核实'
            E.history(q,('方向存疑。' if vote['verdict']=='hold' else '方向已复核。')+vote['reason'],'audit',t['id'])
        with self.lock:
            if generation!=self.generation or not self.unchanged() or proof!=self.live().get(self.review):return
            try:self.app.store.apply(self.pid,'direction',save)
            except ValueError:pass

    def tick(self):
        if not self.unchanged():raise ValueError()
        p=self.app.store.read(self.pid)
        if p['phase']!='active' or not self.active:return
        self.renew(p)
        if self.review and self.review not in self.live():return
        plan=self.status(p)
        for pick in plan['picks']:
            if not self.active or self.stopped or not self.unchanged():return
            p=self.app.store.read(self.pid)
            t=E.task_of(p,pick['task'])
            if E.allowed(p)[t['id']] or D.guard(p,t,self.pool,self.app.runner_id):continue
            self.assess(p,t)
            with self.lock:
                if not self.active or self.stopped:return
                binding=self.binding(p,t)
                vote=self.votes.get(binding)
                if self.review and (not vote or vote['verdict']!='allow'):continue
                proof=self.live().get(pick['route'])
                if not proof:continue
                dispatch=dict(pick,pool=self.tag,probe=proof['hash'],challenge=proof['challenge'],sampled=proof['at'],binding=binding,spec=spec(p,t),
                              feedback=self.feedback(p,t),direction=vote or None,nonce=secrets.token_hex(12))
                ticket=(self.pid,t['id'],p['version'],p.get('epoch',0),t['turn'])
                self.app.slots.enqueue(self.pid,[(E.P.resource(t),ticket,process.execute,(self.app,)+ticket+(dispatch,))])

        if self.review:
            for t in p['tasks']:
                if not self.active or self.stopped:return
                if t['state']=='SUBMITTED' and not t.get('direction'):
                    q=self.app.store.read(self.pid)
                    if q['phase']!='active' or not self.unchanged():return
                    self.inspect_delivery(q,E.task_of(q,t['id']))

    def admit(self,p,t,d):
        # Called with controller lock and write transaction. Never trust an earlier queue snapshot.
        need(self.active and not self.stopped and self.unchanged() and self.pid==p['id'],'持续调度未激活')
        need(not D.guard(p,t,self.pool,self.app.runner_id) and d['binding']==self.binding(p,t),'任务书或方向已变化')
        r=self.routes[d['route']]
        proof=self.live().get(r['id'])
        need(proof and proof['hash']==d['probe'] and d['model']==r['model'] and d['lane']==r['lane']
             and d['task']==t['id'] and d['turn']==t['turn']+1 and D.rank(self.pool,t,r)==d['fit']>0,'路由凭据失效')
        if self.review:
            vote=self.votes.get(d['binding']) or {}
            need(self.review in self.live() and vote.get('probe')==self.live()[self.review]['hash'] and vote.get('verdict')=='allow' and vote==d['direction'],'缺少本轮纠察结论')
        for other in p['tasks']:
            for record in (other['lease'],other.get('stop')):
                need(not record or (record.get('dispatch') or {}).get('lane')!=r['lane'],'执行通道尚未释放')

    def reject_route(self,d):
        with self.lock:
            proof=self.proofs.get(d['route'])
            if proof and proof['hash']==d['probe']:proof['ok']=False
