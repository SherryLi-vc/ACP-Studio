"""Opt-in external execution. A single owner publishes granted work and reconciles durable facts."""
import threading,time,os
from src import engine as E,external as X,dispatch as D
from src.build import need,digest,spec

class Bridge:
    def __init__(self,app,driver):
        need(app.profile and not app.controller and not app.runner,'外部后端需要单独的项目，不能指定本机执行器')
        self.driver=driver
        self.store=app.store
        self.pid=app.profile_id
        self.policy=driver.policy
        self.sendLock=threading.RLock()
        self.halt=threading.Event()
        self.lastCheck={}
        self.nextReview=0
        self.authority=''
        self.thread=None
        self.online=False
        self.available=set()
        self.error=''
        self.lock=(app.folder/'external.lock').open('a+b')
        try:
            if os.name=='nt':
                import msvcrt
                self.lock.seek(0);msvcrt.locking(self.lock.fileno(),msvcrt.LK_NBLCK,1)
            else:
                import fcntl
                fcntl.flock(self.lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            p=self.read()
            if p.get('backend'):X.bind(p,self.policy,app.profile.key)
            else:self.write(lambda q:X.bind(q,self.policy,app.profile.key))
            if any(r['state']=='preparing' for r in p.get('externalWrites',{}).values()):
                self.write(X.interrupted,'receipt')
            with self.store.tx() as db:
                db.execute('CREATE TABLE IF NOT EXISTS external_cursor(project TEXT PRIMARY KEY,cursor TEXT NOT NULL)')
                row=db.execute('SELECT cursor FROM external_cursor WHERE project=?',(self.pid,)).fetchone()
                self.cursor=row[0] if row else 'evt_0'
        except Exception:
            self.lock.close()
            raise
        app.bridge=self

    def read(self):return self.store.read(self.pid)
    def write(self,fn,kind='external'):return self.store.apply(self.pid,kind,fn)

    def gates(self,p):
        gates=X.choices(p,self.available)
        if getattr(self.driver,'conditional',False) is not True:
            for t in p['tasks']:
                if t['deps'] and not gates[t['id']]:
                    gates[t['id']]='缺少原子条件写入，本机保留，未派发'
        return gates

    def guarded(self,action,p,x,deps,live):
        if not deps:return x
        need(getattr(self.driver,'conditional',False) is True,'缺少原子条件写入')
        parents={k:E.task_of(p,k)['result'] for k in sorted(deps)}
        need(all(r and digest(r)==E.task_of(p,k)['seal'] for k,r in parents.items()),'上游结果已变化')
        return dict(x,guard=dict(action=action,parents=parents,policy=digest(self.policy),key=x['key'],
                                job=digest(x['job']),until=live.started+30))

    def transmit(self,action,k,x,deps,live):
        # First reversible steps (including transaction acquisition and GETs)
        # must never hold the lock needed by pause. Keep it from the last
        # local check through the write and transaction exit, even on timeout.
        from contextlib import ExitStack
        key=x['key']
        flag='creating' if action=='create' else 'sent'
        begun=False
        with ExitStack() as stack:
            def before_send():
                nonlocal begun
                stack.enter_context(self.sendLock)
                p=self.read()
                actual=X.current(p,E.task_of(p,k),key)
                need(not begun and not self.halt.is_set() and self.authority==X.pin(p)
                     and actual['route'] in self.available and actual.get(flag)
                     and actual['issue']==x['issue'] and digest(actual['job'])==digest(x['job'])
                     and X.checkpoint(p,deps)==stamp and 0<=time.monotonic()-live.started<=30,
                     '发送前授权、轮次或上游已变化，取消本次写入')
                def admit(snapshot):
                    row=X.current(snapshot,E.task_of(snapshot,k),key)
                    need(X.checkpoint(snapshot,deps)==stamp and row.get(flag) and
                         row['issue']==x['issue'] and self.authority==X.pin(snapshot),'发送前状态改变')
                    X.journal(snapshot,row,action,'unknown')
                self.write(admit,'receipt')
                begun=True
            try:
                now=self.read()
                current=X.current(now,E.task_of(now,k),key)
                stamp=X.checkpoint(now,deps)
                envelope=self.guarded(action,now,current,deps,live)
                reply=getattr(self.driver,action)(dict(envelope,beforeSend=before_send))
                need(begun,'执行适配器未确认发送边界')
                if action=='assign':
                    def acknowledged(q):
                        task=E.task_of(q,k)
                        rec=task.get('remote') or (task.get('stop') or {}).get('external')
                        if rec and rec['key']==key:X.journal(q,rec,action,'confirmed')
                    self.write(acknowledged,'receipt')
                return reply
            finally:
                if not begun and not x.get(flag):
                    # Never erase evidence of an earlier ambiguous request.
                    def release(p):
                        task=E.task_of(p,k)
                        rec=task.get('remote') or (task.get('stop') or {}).get('external')
                        if rec and rec['key']==key and rec['issue']==x['issue']:
                            rec.pop(flag,None)
                            X.journal(p,rec,action,'unsent')
                            rec['phase']='发送前已停止，未提交请求'
                    self.write(release)

    def status(self,p):
        active=self.authority==X.pin(p) and p['phase']=='active'
        stopping=any((t.get('stop') or {}).get('external') and not t['stop'].get('cancelled') for t in p['tasks'])
        return dict(name=self.driver.name,active=active,stopping=stopping,online=self.online,available=sorted(self.available),
                    routes=[dict(id=r['id'],model=r['model'],actor=self.policy['actors'][r['id']],
                                 tasks=[k for k,v in self.policy['pool']['tasks'].items() if r['id'] in v['allow']])
                            for r in self.policy['pool']['routes']],
                    lastCheck=self.lastCheck.copy(),total=len(self.policy['actors']),error=self.error,ticket=X.pin(p),cursor=self.cursor,
                    target=self.driver.target,policy=digest(self.policy),
                    gates=self.gates(p),conditional=getattr(self.driver,'conditional',False) is True,watch=self.driver.summary)

    def authorize(self,b):
        p=self.read()
        E.active(p)
        need(self.online and self.available and not E.C.pending(p) and not p.get('preparing')
             and b.get('approved') is True and b.get('ticket')==X.pin(p) and b.get('rev')==p['rev'],
             '先核对任务书、连接状态、接收方与当前授权')
        self.authority=b['ticket']
        return self.status(p)

    def launch(self):
        self.thread=threading.Thread(target=self.loop,daemon=True,name='external-reconcile')
        self.thread.start()

    def shutdown(self):
        self.halt.set()
        if self.thread:self.thread.join(12)
        if not self.thread or not self.thread.is_alive():self.lock.close()

    def loop(self):
        while not self.halt.is_set():
            try:self.tick()
            except Exception as err:
                self.online=False
                self.available=set()
                self.error=self.driver.explain(err)
            self.halt.wait(1.5 if self.online else 4)

    def revalidate(self,p,keys,*,after=None):
        # Keep one 30-second limit across both sides of the local checkpoint.
        started=time.monotonic() if after is None else after.started
        observed={}
        if keys:
            try:
                for _ in range(2 if after is None else 1):
                    for k in sorted(keys):
                        need(time.monotonic()-started<=30,'外部核对超时')
                        t=E.task_of(p,k)
                        r=t['result']
                        need(t['state'] in ('ACCEPTED','SUBMITTED') and digest(r)==t['seal'],'交付已变化')
                        try:
                            self.driver.confirm(r['external'],r)
                            observed[k]=E.now()
                        except X.Superseded:
                            with self.sendLock:
                                self.authority=''
                                self.write(lambda q:X.withdraw(q,k,t['seal']),'withdraw')
                            raise
                need(time.monotonic()-started<=30,'核对超时')
            except Exception:
                for k in keys:self.lastCheck[k]=dict(at=E.now(),status='unknown')
                raise ValueError('外部运行或回执无法复核，已暂停使用相关成果') from None
            for k in keys:self.lastCheck[k]=dict(at=observed[k],status='matched',seal=E.task_of(p,k)['seal'])
        live=X.Live(p,keys,started)
        if after is not None:
            live.observed=E.now()
            live.byTask=observed
            live.checkRevision=p['rev']
        return live

    def stage_review(self,p,b,live):
        # Only a checkpoint is durable. Neither an authorization nor a review can be
        # recovered from it if the host dies or verification is interrupted.
        keys=X.selection(p)
        need(p['phase']=='review' and p['candidate'] and p['candidate']==b.get('candidate')==p.get('downloaded')
             and b.get('tried') is True and type(b.get('rev')) is int and b['rev']==p['rev'],'请先试用当前候选')
        E.C.pair({k:b.get(k) for k in ('positive','negative')})
        def prepare(q):
            need(q['rev']==p['rev'],'本地状态已更新，请重新核对')
            live.consume(q,keys)
            E.history(q,'外部试用复核检查点，未取得发布许可。','audit','lead','report')
            return q['rev']+1
        rev=self.write(prepare,'reviewCheck')
        current=self.read()
        need(rev==current['rev'],'检查期间项目已更新')
        # Re-read remote facts after the SQLite commit. The final record only
        # describes observations; it cannot confer current remote authority.
        return dict(b,rev=rev),self.revalidate(current,keys,after=live)

    def locate(self,b):
        # Read-only recovery after cancellation raced an ambiguous creation.
        p=self.read()
        k=b['id']
        x=E.task_of(p,k)['stop']['external']
        need(b.get('approved') is True and x.get('creating') and not x['issue'],'仅用于补登记未知工单')
        self.driver.read(dict(x,issue=b['issue']))
        self.attach(k,x['key'],b['issue'])
        return dict(located=True)

    def attach(self,k,key,issue):
        def save(q):
            t=E.task_of(q,k)
            s=t.get('stop') or {}
            target=s.get('external') or X.current(q,t,key)
            need(target['key']==key and not target['issue'],'外部建单轮次已变化')
            target.update(issue=issue,phase='待补偿撤销' if s else '已建单，等待派出')
            X.journal(q,target,'create','confirmed')
            if s:E.history(q,'已找回撤权期间建立的工单，等待取消与停机核对。')
        self.write(save)

    def handle(self,k,x):
        key=x['key']
        def update(ob):
            return self.write(lambda p:X.observe(p,E.task_of(p,k),key,ob),
                  'pulse' if ob.get('running') and x['at'] and x.get('run')==ob['run'] else 'external')
        p=self.read()
        target=E.task_of(p,k)
        x=X.current(p,target,key)
        deps=X.ancestors(p,target['deps'])
        if not x['issue']:
            if self.authority!=X.pin(p) or x['route'] not in self.available:return
            need(not deps or getattr(self.driver,'conditional',False) is True,'缺少条件写入，已暂停派发')
            live=self.revalidate(p,deps)
            def prepare(q):
                live.consume(q,deps)
                need(X.pin(q)==self.authority,'授权已更新')
                y=X.current(q,E.task_of(q,k),key)
                need(not y['issue'],'已有外部工单')
                X.journal(q,y,'create','preparing')
                y.update(creating=True,phase='建单结果待核对')
            self.write(prepare)
            self.attach(k,key,self.transmit('create',k,x,deps,live))
            return
        ob=self.driver.inspect(x)
        if not ob.get('assigned') and not x.get('sent') and not ob.get('terminal'):
            if self.authority!=X.pin(p) or x['route'] not in self.available:return
            need(not deps or getattr(self.driver,'conditional',False) is True,'缺少条件写入，已暂停派发')
            live=self.revalidate(p,deps)
            def mark(q):
                live.consume(q,deps)
                need(X.pin(q)==self.authority,'授权已更新')
                y=X.current(q,E.task_of(q,k),key)
                need(not y.get('sent'),'已发送，请先对账')
                X.journal(q,y,'assign','preparing')
                y['sent']=True
            self.write(mark)
            # Assignment may wake a paid agent. Never repeat an ambiguous POST.
            self.transmit('assign',k,x,deps,live)
            after=self.read()
            X.current(after,E.task_of(after,k),key)
            return
        if not ob.get('assigned') and x.get('sent'):ob['phase']='派发结果待核实，未重复唤醒'
        if ob.get('delivery'):
            proof=self.revalidate(p,deps)
            self.write(lambda q:(proof.consume(q,deps),X.observe(q,E.task_of(q,k),key,ob)))
            return
        if (ob.get('picked') and not x.get('picked')) or (ob.get('failed') and x.get('failedRun')!=ob['run']) or x['phase']!=ob['phase'] or x['dispatched']!=ob.get('assigned',False) or (
            ob.get('running') and E.now()-x['at']>=5000) or x.get('run')!=ob.get('run',''):
            update(ob)

    def tick(self):
        try:self.available=set(self.driver.discover())
        except Exception:
            self.available=set()
            self.online=False
            self.lastCheck.clear()
            raise
        self.online=True
        errors=[]
        p=self.read()
        if p['phase'] in ('active','review') and time.monotonic()>=self.nextReview:
            self.nextReview=time.monotonic()+30
            for task in p['tasks']:
                if task.get('result'):
                    try:self.revalidate(p,{task['id']})
                    except ValueError as err:errors.append(task['id']+' · '+self.driver.explain(err))
            p=self.read()
        for t in p['tasks']:
            if self.halt.is_set():return
            k=t['id'];s=t.get('stop') or {}
            try:
                if s.get('external') and not s.get('cancelled'):
                    x=s['external']
                    need(x['issue'] or not x.get('creating'),'外部工单编号未知，请按授权键找回')
                    if self.driver.cancel(x):
                        def mark(q):
                            old=E.task_of(q,k)['stop']
                            need(old and old['external']['key']==x['key'],'撤销轮次已更新')
                            old['cancelled']=True
                            E.history(q,'已撤销交付权限，重开前须确认原执行端已停止。')
                        self.write(mark)
                elif t.get('remote'):self.handle(k,t['remote'])
            except Exception as err:
                errors.append(k+' · '+self.driver.explain(err))
        p=self.read()
        if not self.halt.is_set() and self.authority==X.pin(p) and p['phase']=='active':
            busy={z['lane'] for t in p['tasks'] for z in (t.get('remote'),(t.get('stop') or {}).get('external')) if z}
            free=min(p['cap']-p['total'],p['parallel']-sum(bool(t.get('remote')) for t in p['tasks']))
            for pick in D.select(p,self.policy['pool'],self.available,free,busy,self.gates(p))['picks']:
                def create(q):
                    need(X.pin(q)==self.authority,'任务书已变化')
                    return X.reserve(q,pick['task'],pick['route'],self.available,live)
                try:
                    snap=self.read()
                    parents=X.ancestors(snap,E.task_of(snap,pick['task'])['deps'])
                    live=self.revalidate(snap,parents)
                    self.write(create)
                except ValueError as err:errors.append(pick['task']+' · '+str(err)[:70])
        if not errors:
            # Commit a cursor only after matching remote resources were reconciled.
            nxt=self.driver.events(self.cursor)
            if nxt!=self.cursor:
                with self.store.tx() as db:
                    db.execute('INSERT OR REPLACE INTO external_cursor VALUES(?,?)',(self.pid,nxt))
                self.cursor=nxt
        self.error=' / '.join(errors)[:180]

