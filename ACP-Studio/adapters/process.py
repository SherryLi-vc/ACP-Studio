"""Explicitly enabled adapter. A directory boundary is not an OS sandbox."""
import os,subprocess,sys,time,tempfile
from contextlib import nullcontext
from pathlib import Path
from agent import collect,save_asset,reported_model
from src import engine as E
from src.build import need,sha,encode,clean_path

def execute(app,pid,tid,version,epoch,turn,dispatch=None):
    def begin(p):
        need(p['runner'] and p['runner'] in (app.runner_id,app.site_id) and p['version']==version,'执行器或目标已变化')
        t=E.task_of(p,tid)
        need(E.current(p,t,version,epoch,turn),'排队轮次已失效')
        if dispatch:app.controller.admit(p,t,dispatch)
        need(bool(p.get('dispatch'))==bool(dispatch),'不可绕过持续调度')
        job=E.claim(p,t)
        if dispatch:
            t['lease']['dispatch']=dispatch
            job.update(kind='acp.work.v1',dispatch={k:dispatch[k] for k in ('task','model','route','lane','nonce','turn')})
            need(len(encode({k:v for k,v in job.items() if k not in ('token','inputs')}))<=E.W.MAX_TEXT,'任务卡超出限制')
        return job,p['runner']
    try:
        with app.controller.lock if dispatch else nullcontext():
            job,runner_id=app.store.apply(pid,'claim',begin)
    except ValueError:return
    process=None
    def checked(p):
        t=E.task_of(p,tid)
        E.lease(p,t,job)
        return t
    def beat(p):
        t=checked(p)
        model=reported_model(jobdir)
        if dispatch and model:need(model==dispatch['model'],'执行端切换了模型')
        E.pulse(p,t,dict(job,model=model))
        if not t['process']:
            record=dict(adapter=runner_id,pid=process.pid,start=started,turn=job['turn'],version=version,task=tid,project=pid)
            if dispatch:record['dispatch']=dispatch
            t['process']=record
            p['starts'].append(record.copy())
    def finish(p):
        t=checked(p)
        need(t['process'] and t['process']['pid']==process.pid and t['process']['turn']==job['turn'],'进程与轮次不符')
        if job['decisions']:E.adopt(p,t,dict(job,context=adoption))
        t['process'].update(exit=process.returncode,stop=E.now())
        E.receive(p,t,dict(job,model=reported_model(jobdir)),files,'执行器退出码为 0，业务结果待人工核对。')
    def fail(p):
        t=checked(p)
        t['failures']+=1
        t['reason']='此次未交付，请核查运行条件、输出范围与证据。'
        if t['failures']>=2:t['reason']='连续两次没有交付，继续前请记录改动依据。'
        E.revoke(t);t['state']='BLOCKED'
        if process and t.get('process'):
            t['process'].update(stop=E.now(),exit=process.returncode)
        E.history(p,t['reason'],tid,'lead','report',E.reference(p,t))
    try:
        with tempfile.TemporaryDirectory(dir=app.folder,prefix='job-') as temp:
            jobdir=Path(temp)
            (jobdir/'output').mkdir()
            if job.get('assets'):
                with app.store.tx(False) as db:
                    p=app.store.load(db,pid)
                    t=checked(p)
                    for m in job['assets']:save_asset(jobdir,m,E.W.asset(db,p,t,m['sha256']))
            for fileset in job['inputs'].values():
                for n,v in fileset.items():
                    path=jobdir/'inputs'/clean_path(n);path.parent.mkdir(exist_ok=True,parents=True);path.write_bytes(v.encode())
            card={k:v for k,v in job.items() if k not in ('token','inputs')}
            (jobdir/'task.json').write_bytes(encode(card))
            script=jobdir/'adapter.py';script.write_bytes(app.site if runner_id==app.site_id else app.runner)
            need(sha(script.read_bytes())==runner_id,'执行器摘要不符')
            start=time.monotonic();started=E.now()
            with (jobdir/'task.json').open('rb') as src,app.store.tx() as db:
                p=app.store.load(db,pid);checked(p)
                if dispatch:
                    need(app.controller.unchanged() and 0<=started-dispatch['sampled']<900000,'执行前路由凭据已过期或配置变化')
                process=subprocess.Popen([sys.executable,'-IB',str(script)],cwd=jobdir/'output',
                      stdin=src,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                      env={k:os.environ[k] for k in ('PATH','LANG','SYSTEMROOT','TEMP','TMP','TMPDIR') if k in os.environ})
                app.live[(pid,tid)]=process
                beat(p);app.store.save(db,p,'started')
            try:
                while process.poll() is None:
                    need(time.monotonic()-start<900 and not app.closing,'到达停止条件')
                    try:process.wait(timeout=3)
                    except subprocess.TimeoutExpired:app.store.apply(pid,'pulse',beat)
                need(process.returncode==0,'执行器退出异常')
                if dispatch:
                    from .controller import check_result
                    check_result(job,jobdir/'route.json')
                    need(reported_model(jobdir)==dispatch['model'],'缺少执行端模型回执')
                adoption=None
                if job['decisions']:
                    ack=jobdir/'output'/'acp-adopt.txt'
                    need(not ack.is_symlink() and ack.is_file() and ack.stat().st_size<=128,'执行器未明确采纳约定')
                    adoption=ack.read_text(encoding='utf8').strip()
                    ack.unlink()
                files=collect(jobdir/'output',job['scope'])
                app.store.apply(pid,'submit',finish)
            finally:
                if process.poll() is None:
                    process.terminate()
                    try:process.wait(timeout=3)
                    except subprocess.TimeoutExpired:process.kill();process.wait()
    except Exception:
        if process is not None and process.poll() is None:
            process.kill();process.wait()
        if dispatch and not app.closing:
            current=E.task_of(app.store.read(pid),tid)
            if current['lease'] and current['turn']==job['turn']:app.controller.reject_route(dispatch)
        try:app.store.apply(pid,'failed',fail)
        except ValueError:pass

    finally:
        # Only our own observed exit can discharge this round's local stop.
        if process and process.returncode is not None:
            def stopped(p):
                t=E.task_of(p,tid)
                hold=t.get('stop') or {}
                old=hold.get('process') or {}
                need(hold.get('turn')==job['turn'] and old.get('pid')==process.pid,'不是本轮停机')
                t['stop']['exited']=E.now()
                E.history(p,'已观察到直属进程退出，待确认写权限已撤销。',tid,'lead')
            try:
                if E.task_of(app.store.read(pid),tid).get('stop'):app.store.apply(pid,'exit',stopped)
            except ValueError:pass

        if app.live.get((pid,tid)) is process:app.live.pop((pid,tid),None)
        if not app.closing:app.run(pid)
