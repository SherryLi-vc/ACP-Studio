import concurrent.futures, http.client, io, json, tempfile, threading, time, unittest, zipfile
from pathlib import Path
import acp,agent,supervise
from tests import confirm,OBS
from src import engine as E
from adapters import studio as view
from src.build import check_files,bundle,sha,encode,manifest
from src.atm_proofset import verify
from audit import verify_bytes

def sample():
    return dict(action='create',name='合成试点',goal='能展示标题',mode='custom',accept='看到标题',avoid='拒绝空白',
        tasks=[dict(id='logic',name='开发',task='准备程序'),
               dict(id='ui',name='工程',task='使用程序',deps=['logic']),
               dict(id='docs',name='文档',task='写指南')])

class Check(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name).resolve();self.app=acp.Studio(self.root);self.addCleanup(self.app.pool.shutdown)
        self.s=self.app.store;self.pid=self.s.create(sample());confirm(self.app,self.pid)
    def p(self):return self.s.read(self.pid)
    def op(self,action,**x):
        if action=='approve':x['observation']=OBS
        return self.app.command(dict(project=self.pid,rev=self.p()['rev'],action=action,**x))
    def send(self,card,action,**x):
        b=dict(card,action=action,**x)
        return self.s.apply(self.pid,action,lambda p:E.agent(p,b))
    def take(self,id):
        c=self.op('grant',id=id)
        claim=self.send(c,'claim')
        return dict(c,turn=claim['turn'],token=claim['token'])
    def give(self,id):
        c=self.take(id)
        self.send(c,'submit',files={id+'/file.txt':'from '+id},test='测试待核对')
        return c
    def approve(self,id):
        self.op('approve',id=id,seal=E.task_of(self.p(),id)['seal'])
    def until(self,fn):
        for _ in range(150):
            if fn(self.p()):return
            time.sleep(.02)
        self.fail('等待超时')
    def test_chair_assignments_survive_new_team_and_restart(self):
        pid=self.app.command(sample())['id']
        p=self.s.read(pid)
        cast=p['seatAvatars']
        self.assertEqual(len(set(cast.values())),5)
        p['tasks'].append(dict(id='alt',name='新开发席',scope='api'))
        view.seat_plan(p)
        self.assertEqual(len(set(p['seatAvatars'].values())),6)
        self.assertTrue(cast.items()<=p['seatAvatars'].items())
        self.assertEqual(E.Store(self.s.path).read(pid)['seatAvatars'],cast)

    def test_model_name_never_survives_stale_pulse(self):
        c=self.take('logic')
        self.send(c,'pulse',model='Orchid-9')
        p=self.p()
        t=E.task_of(p,'logic')
        self.assertEqual(view.room(p)['agents'][1]['model'],'Orchid-9')
        t['lease']['at']-=13000
        row=view.room(p)['agents'][1]
        self.assertEqual(row['state'],'unknown')
        self.assertNotIn('model',row)
        self.assertNotIn('Orchid-9',json.dumps(view.public(p)))

    def test_runner_identity_is_bounded_optional_and_data_only(self):
        f=self.root/'model.txt'
        self.assertEqual(agent.reported_model(self.root),'')
        f.write_text('Family/Core-3.1:12B\n')
        self.assertEqual(agent.reported_model(self.root),'Family/Core-3.1:12B')
        f.write_text('x'*257)
        self.assertEqual(agent.reported_model(self.root),'')
        invalid=self.root/'other'
        invalid.write_text('Private')
        f.unlink()
        f.symlink_to(invalid)
        self.assertEqual(agent.reported_model(self.root),'')

    def test_occupied_names(self):
        for reserved in ('plan','manifest','lead','audit'):
            card=sample()
            card['tasks'][2]['id']=reserved
            with self.assertRaises(ValueError):self.s.create(card)
    def test_false_dependency_even_after_repack(self):
        for k in ('logic','docs','ui'):self.give(k);self.approve(k)
        with zipfile.ZipFile(io.BytesIO(bundle(self.p()))) as z:
            data={k:z.read(k) for k in z.namelist() if k!='_acp/manifest.json'}
        proof=json.loads(data['_acp/ui.json'])
        proof['inputs']={}
        data['_acp/ui.json']=encode(proof)
        data['_acp/manifest.json']=encode({k:sha(v) for k,v in data.items()})
        out=io.BytesIO()
        with zipfile.ZipFile(out,'w') as z:
            for k,v in data.items():
                info=zipfile.ZipInfo(k);info.external_attr=0o100644<<16;z.writestr(info,v)
        raw=out.getvalue()
        with self.assertRaises(ValueError):verify_bytes(raw,sha(raw))
    def test_recheck(self):
        self.give('logic')
        self.op('return',id='logic',seal=self.p()['tasks'][0]['seal'],reason='处理空白')
        c=self.take('logic')
        self.assertEqual(self.p()['tasks'][0]['fix']['state'],'CLAIMED')
        self.send(c,'submit',files={'logic/file.txt':'修订'},test='实测空白')
        with self.assertRaises(ValueError):self.approve('logic')
        t=view.public(self.p())['tasks'][0]
        self.assertNotEqual(t['fix']['previous'],t['fix']['new'])
        self.op('approve',id=t['id'],seal=t['seal'],evidence='空白已拒绝')
        self.assertEqual(self.p()['tasks'][0]['fix']['state'],'CLOSED')
        forged=self.p()
        forged['tasks'][0]['fix']['evidence']=''
        self.assertIn('开发 · 返修关闭证据不一致',supervise.validate(forged)['issues'])
    def test_queue_fence(self):
        self.pid=self.s.create(dict(mode='quick',name='周末',goal='筹备',items=['订票']))
        self.op('pause')
        self.s.apply(self.pid,'resume',lambda p:E.operator(p,dict(rev=p['rev'],action='resume')))
        self.app.generate(self.pid,'view',1,0,0)
        self.assertEqual(self.p()['total'],0)
    def test_fairness(self):
        work=[];out=[]
        class Pool:
            def submit(self,fn,*args):work.append(lambda:fn(*args))
        q=acp.FairSlots(Pool())
        def batch(keys):return [(k[0],k,out.append,(k,)) for k in keys]
        q.enqueue('a',batch(['a1','a2','a3','a4','a4']))
        self.assertEqual(len(work),1)
        q.enqueue('b',batch(['a5','b1']))
        q.enqueue('c',batch(['b2']));q.cancel_waiting('c')
        while work:work.pop(0)()
        self.assertEqual(out,['a1','b1','a2','a5','a3','a4'])
    def test_readonly_runner(self):
        import sqlite3
        path=self.root/'v5.sqlite'
        db=sqlite3.connect(path)
        db.executescript("""
        CREATE TABLE projects(p primary key,repo unique,goal,active,epoch);
        CREATE TABLE jobs(id primary key,p,w,card,base,state,n,created,ready,sid,epoch,receipt,proof);
        CREATE TABLE events(seq,at,id,state,detail);
        CREATE TABLE inbox(ticket,p,id,status,note);
        INSERT INTO projects VALUES('demo','/hidden','secret',1,5);
        INSERT INTO jobs(id,p,w,card,state,n,sid) VALUES('a','demo','north','secret','RUNNING',1,'secret'),('b','demo','south','secret','REVIEWING',2,'secret'),('c','other','south','secret','HOLD',1,'secret');
        INSERT INTO inbox VALUES ('1','demo','b','OPEN','secret');
        INSERT INTO events VALUES(1,strftime('%s','now')+0,'b','REVIEWING','secret');
        """)
        db.close()
        h=sha(path.read_bytes())
        obj,snap=acp.V5(path,'demo').read()
        self.assertEqual(obj['by']['north']['running'],1)
        self.assertEqual(obj['by']['south']['blocked'],0)
        self.assertEqual(obj['inbox'],{'OPEN':1})
        self.assertEqual(snap['events'][0]['src'],'south')
        self.assertNotIn('secret',json.dumps([obj,snap]))
        self.assertTrue(all(t['state']=='unknown' for t in snap['agents']))
        self.assertEqual(h,sha(path.read_bytes()))
        with self.assertRaises(ValueError):acp.V5(path,'missing')
    def test_parallel_single_claim(self):
        c=self.op('grant',id='logic')
        def tryit(i):
            try:self.send(c,'claim');return 1
            except ValueError:return 0
        with concurrent.futures.ThreadPoolExecutor(6) as pool:self.assertEqual(sum(pool.map(tryit,range(16))),1)
        self.assertEqual(self.p()['total'],1)
    def test_repeated_create(self):
        b=dict(sample(),request='abcd'*8)
        self.assertEqual(self.app.command(b),self.app.command(b))
        with self.assertRaises(ValueError):self.app.command(dict(b,name='不同目标'))
    def test_dependency(self):
        c=self.op('grant',id='ui')
        self.give('logic')
        with self.assertRaises(ValueError):self.send(c,'claim')
        self.approve('logic')
        got=self.send(c,'claim')
        self.assertEqual(got['inputs'],{'logic':{'logic/file.txt':'from logic'}})
        self.assertEqual(got['digests']['logic'],E.digest(manifest(got['inputs']['logic'])))
    def test_origin_is_not_a_role_name(self):
        c=self.give('logic')
        with self.assertRaises(ValueError):self.send(c,'approve')
        data=view.public(self.p())
        self.assertEqual('已收文件',data['tasks'][0]['level'])
        self.assertFalse(data['tasks'][0]['facts']['providerVerified'])
        self.assertNotIn('grant',json.dumps(data))
        self.assertNotIn(c['token'],json.dumps(data))
    def test_reject_replay_and_different_owner(self):
        c=self.give('logic')
        for post in (c,dict(c,seat='ui'),dict(c,version=2),dict(c,turn=0)):
            with self.assertRaises(ValueError):self.send(post,'submit',files={'logic/a':'a'},test='x')
    def test_invalid_paths(self):
        for name in ('../x','/a','a//b','a/.git/z','a/X/../a','a\\b','NUL','x.pem','a:1'):
            with self.assertRaises(ValueError):check_files({name:'x'})
        c=self.take('logic')
        with self.assertRaises(ValueError):self.send(c,'submit',files={'ui/other':'a'},test='x')
    def test_change_with_late_result(self):
        c=self.take('logic');self.op('revise',goal='改为副标题',accept='显示副标题',avoid='禁止空白')
        with self.assertRaises(ValueError):self.send(c,'submit',files={'logic/a':'a'},test='x')
        self.assertEqual(self.p()['total'],1)
        self.assertEqual(self.p()['version'],2)
    def test_scoped_rework(self):
        for k in ('logic','docs'):self.give(k);self.approve(k)
        downstream=self.take('ui')
        self.op('return',id='logic',seal=self.p()['tasks'][0]['seal'],reason='处理空白')
        with self.assertRaises(ValueError):self.send(downstream,'submit',files={'ui/x':'x'},test='x')
        self.assertEqual(self.p()['tasks'][2]['state'],'ACCEPTED')
        with self.assertRaises(ValueError):self.give('logic')
    def test_pause_and_deferred_stop(self):
        c=self.take('logic');self.op('pause')
        with self.assertRaises(ValueError):self.send(c,'pulse')
        self.op('resume')
        with self.assertRaises(ValueError):self.send(c,'claim')
        self.op('retry',id='logic',stopped=True)
        self.take('logic')
        with self.assertRaises(ValueError):self.send(c,'pulse')
    def test_stale_and_expired_signals(self):
        c=self.take('logic')
        def state():return next(x['state'] for x in view.room(self.p())['agents'] if x['id']=='logic')
        self.assertEqual(state(),'unknown')
        self.send(c,'pulse');self.assertEqual(state(),'running')
        self.s.apply(self.pid,'test',lambda p:p['tasks'][0]['lease'].update(at=E.now()-15000))
        self.assertEqual(state(),'unknown')
        self.s.apply(self.pid,'test',lambda p:p['tasks'][0]['lease'].update(until=0))
        self.assertEqual(self.p()['tasks'][0]['state'],'BLOCKED')
        with self.assertRaises(ValueError):self.send(c,'pulse')
    def test_fail_budget(self):
        for i in range(3):
            c=self.take('logic');self.send(c,'fail',reason='使用数据不完整')
            if i<2:self.op('retry',id='logic',stopped=True,reason='新输入已齐')
        with self.assertRaises(ValueError):self.op('retry',id='logic',stopped=True,reason='重试')
    def test_compare_and_swap(self):
        rev=self.p()['rev'];self.op('pause')
        with self.assertRaises(ValueError):self.app.command(dict(action='resume',rev=rev,project=self.pid))
    def test_proof_duplicate_fields(self):
        b=b'{"ok":1,"ok":2}'
        with self.assertRaises(ValueError):verify(self.pid,{'a.json':sha(b)},{'a.json':b})
    def test_candidate_pinning_and_independent_check(self):
        for k in ('logic','docs','ui'):self.give(k);self.approve(k)
        p=self.p();h=p['candidate']
        with self.assertRaises(ValueError):self.op('accept',candidate=h,positive='x',negative='x',tried=True)
        raw=self.op('download',candidate=h)
        self.assertEqual(verify_bytes(raw,h)['inputs'],1)
        self.assertEqual(raw,bundle(p))
        with self.assertRaises(ValueError):verify_bytes(raw+b'old',h)
        p['tasks'][0]['result']['files']['logic/file.txt']='swapped'
        with self.assertRaises(ValueError):bundle(p)
        self.assertTrue(supervise.validate(p)['issues'])
        self.assertTrue(supervise.check(self.s.path,self.pid,'别的目标')['issues'])
        self.assertEqual(supervise.check(self.s.path,self.pid,'能展示标题')['issues'],[])
        with self.assertRaises(ValueError):self.op('accept',candidate='old',positive='x',negative='x',tried=True)
        with self.assertRaises(ValueError):self.op('accept',candidate=h,positive='x',negative='x',tried=True)
        self.op('accept',candidate=h,positive='显示标题',negative='空白被拦截',tried=True)
        with self.assertRaises(ValueError):self.op('accept',candidate=h,positive='显示标题',negative='空白被拦截',tried=True)
    def test_zip_no_secret_and_quick(self):
        self.pid=self.app.command(dict(action='create',name='<a>',goal='测试',mode='quick',items=['</script>']))['id']
        self.until(lambda p:p['phase']=='review')
        data=self.op('download',candidate=self.p()['candidate'])
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertIn(b'&lt;a&gt;',z.read('index.html'))
            self.assertIn(b'\\u003c/script>',z.read('index.html'))
            self.assertNotIn(b'"token"',data)
    def test_site_two_independent_lanes(self):
        self.pid=self.app.command(dict(action='create',preset='site',name='测试',goal='<script>演示</script>'))['id']
        self.until(lambda p:all(t['result'] for t in p['tasks'][:2]))
        self.assertEqual(self.p()['tasks'][2]['turn'],0)
        live={i['id']:i for i in view.room(self.p())['agents']}
        self.assertEqual(live['copy']['state'],'waiting')
        self.assertIn('内容',live['page']['task'])
        self.assertIn('设计',live['page']['task'])
        self.approve('theme');self.assertEqual(self.p()['tasks'][2]['turn'],0)
        self.approve('copy')
        self.until(lambda p:p['tasks'][2]['state']=='SUBMITTED')
        self.approve('page')
        report=supervise.check(self.s.path,self.pid)
        self.assertEqual((report['issues'],report['processes']),([],3))
        raw=self.op('download',candidate=self.p()['candidate'])
        self.assertEqual(verify_bytes(raw,sha(raw))['inputs'],2)
        self.assertIn(b'&lt;script&gt;',zipfile.ZipFile(io.BytesIO(raw)).read('page/index.html'))
    def test_pinned_custom_adapter(self):
        source=self.root/'approved.py'
        source.write_text("from pathlib import Path\nPath('readme.txt').write_text('local')\n")
        other=acp.Studio(self.root,runner=source);self.addCleanup(other.pool.shutdown)
        source.write_text("raise ValueError()")
        self.pid=other.command(dict(sample(),runner=other.runner_id))['id']
        confirm(other,self.pid)
        self.until(lambda p:p['tasks'][0]['state']=='SUBMITTED')
        self.assertEqual(self.p()['tasks'][0]['result']['files'],{'logic/readme.txt':'local'})
    def test_http_and_worker(self):
        srv=acp.ThreadingHTTPServer(('127.0.0.1',0),acp.Handler)
        srv.studio=self.app
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        self.addCleanup(srv.server_close);self.addCleanup(srv.shutdown)
        token=self.app.pair()['session']
        def req(url,k='',post=None):
            c=http.client.HTTPConnection('127.0.0.1',srv.server_port,timeout=5)
            c.request('POST' if post else 'GET',url,encode(post) if post else None,{'X-ACP':k,'Content-Type':'application/json'})
            r=c.getresponse();body=r.read();c.close();return r.status,body
        version=json.loads(req('/api/version')[1])
        self.assertEqual(version,dict(version=self.app.version,build=self.app.build))
        self.assertIn('ACP Studio '+version['version']+' · ',req('/')[1].decode())
        catalog=json.loads(req('/api/projects',token)[1])
        self.assertEqual({k:catalog[k] for k in version},version)
        self.assertEqual(req('/api/projects')[0],401)
        self.assertEqual(req('/api/projects',token)[0],200)
        self.assertEqual(req('/pair','local',{'ok':True})[0],409)
        self.assertEqual(req('/command','',dict(action='pause',project=self.pid,rev=1))[0],401)
        c=dict(self.op('grant',id='logic'),port=srv.server_port)
        self.assertEqual(req('/worker','',dict(c,action='approve'))[0],409)
        agent.invoke(c,self.root,['pull'])
        def seen():
            data=json.loads(req('/api/snapshot?project='+self.pid,token)[1])
            return next(a for a in data['agents'] if a['id']=='logic')
        agent.invoke(c,self.root,['pulse','Atlas-1'])
        self.assertEqual(seen()['model'],'Atlas-1')
        agent.invoke(c,self.root,['pulse'])
        self.assertNotIn('model',seen())
        agent.invoke(c,self.root,['pulse','Atlas-2'])
        self.assertEqual(seen()['model'],'Atlas-2')
        f=next(self.root.glob('*/turn-1/output'));(f/'demo.txt').write_text('ready')
        agent.invoke(c,self.root,['submit','已核对'])
        self.assertNotIn('model',seen())
        self.assertEqual(seen()['lastModel'],'Atlas-2')
        self.assertEqual(self.p()['tasks'][0]['state'],'SUBMITTED')
        self.assertEqual(req('/api/audit?project='+self.pid,token)[0],200)
        self.assertEqual(req('/api/snapshot?project='+self.pid,token)[0],200)
        self.assertEqual(req('/room/../acp.py',token)[0],404)
