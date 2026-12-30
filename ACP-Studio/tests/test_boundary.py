"""Black-box project isolation and import boundary checks using only temporary synthetic data."""
import ast, copy, json, sqlite3, tempfile, time, unittest, subprocess,sys
from pathlib import Path

import acp
from adapters import project,studio
from office import office
from src import engine
from src.build import encode

ROOT=Path(__file__).resolve().parents[1]

class Separation(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base=Path(temp.name).resolve()
        self.data=self.base/'data'
        self.profile=self.base/'first'/'project.json'
        project.initialize(self.profile)
        self.spec=json.loads(self.profile.read_bytes())

    def make(self,path,runner=None):
        service=acp.Studio(self.data,profile=path,runner=runner)
        self.addCleanup(service.pool.shutdown)
        self.addCleanup(service.slots.close)
        return service

    def test_controller_assignment_and_explicit_wardrobe(self):
        from cast import prepare
        self.spec['office']['seats']={'lead':{'avatar':'bear'},'records':{'avatar':'bear','model':'Cedar-7B'},'search':{'color':'#997755'}}
        self.profile.write_bytes(encode(self.spec))
        before=project.Profile(self.profile).identity
        preview=prepare(self.profile)
        self.assertFalse(preview['saved'])
        self.assertEqual(json.loads(self.profile.read_bytes()),self.spec)
        self.assertEqual(preview['seats']['lead'],'bear')
        self.assertEqual(len(set(preview['seats'].values())),4)
        self.assertTrue(prepare(self.profile,True)['saved'])
        self.assertEqual(prepare(self.profile,True)['changes'],[])
        profile=project.Profile(self.profile)
        self.assertEqual(before,profile.identity)
        self.assertEqual(profile.office['seats']['search']['color'],'#997755')
        self.assertEqual(profile.office['seats']['records']['model'],'Cedar-7B')
        self.assertEqual(json.loads(self.profile.read_bytes())['project'],self.spec['project'])

    def test_fifteen_distinct_agents_even_after_reordering(self):
        from cast import prepare
        for count in range(1,16):
            rows=[dict(id='a'+str(i),name='开发',role='开发',avatar='bear') for i in range(count)]
            cfg=dict(lead='a0',agents=rows,source={'type':'file','path':'run.json'})
            def cast():return {a['id']:a['avatar'] for a in office.validate(cfg)['agents']}
            original=cast()
            self.assertEqual(len(set(original.values())),count)
            rows.reverse()
            self.assertEqual(cast(),original)
        self.profile.write_bytes(encode(cfg))
        self.assertEqual(prepare(self.profile,True)['seats'],original)
        self.assertEqual(json.loads(self.profile.read_bytes())['source'],cfg['source'])

    def test_model_evidence_separate_from_configuration(self):
        from office.session_view import from_session
        now=1700000000000
        row=dict(id='a',name='开发',model='Preset')
        cfg=office.validate(dict(agents=[row],source={'type':'file'}))
        self.assertEqual(cfg['agents'][0]['model'],'Preset')
        raw=dict(scope='team',thread='t',turn='now',at=now,source='runtime',state='running',model='Active')
        mapped=from_session('a','team','t',raw,{})
        self.assertNotIn('model',from_session('a','other','t',raw,{}))
        def sample(rows):return office.snapshot(dict(version=1,agents=rows),cfg,now)['agents'][0]
        self.assertEqual(sample([mapped])['model'],'Active')
        for rows in [[],[mapped,mapped],[dict(mapped,at=now-20000)],[dict(mapped,state='unknown')]]:
            self.assertNotIn('model',sample(rows))
        for value in ['https://example.test','../ab','x'*65,'x\ny','<p>','api_key=xyz',42,None]:
            r=sample([dict(mapped,model=value)])
            self.assertEqual(r['state'],'running')
            self.assertNotIn('model',r)

    def test_package_cannot_be_the_project(self):
        with self.assertRaises(ValueError):project.Profile(ROOT/'examples/project.json')
        with self.assertRaises(ValueError):acp.Studio(ROOT/'tests')
        with self.assertRaises(FileExistsError):project.initialize(self.profile)
        with self.assertRaises(ValueError):office.make_reader({'type':'adapter'},self.base)
        with self.assertRaises(ValueError):office.make_reader({'type':'adapter'},self.base,adapter=ROOT/'examples/observer.py')

    def test_two_profiles_same_key_same_task_ids(self):
        second=self.base/'another.json'
        other=copy.deepcopy(self.spec)
        other['project'].update(name='仓库盘点',goal='定位空货架')
        other['office']={'sign':'STOCK','seats':{'records':{'zone':'DEPOT','avatar':'koala'},'lead':{'name':'调度'}}}
        other['maxParallel']=1
        other['resources']={'records':'shared','search':'shared'}
        second.write_bytes(encode(other))
        a,b=self.make(self.profile),self.make(second)
        self.assertNotEqual(a.store.path,b.store.path)
        self.assertEqual([x.slots.limit for x in (a,b)],[2,1])
        for service,data in [(a,self.spec),(b,other)]:
            pid=service.profile_id
            self.assertEqual(service.store.listing(),[dict(id=pid,name=data['project']['name'])])
            state=service.store.read(pid)
            seats=service.presentation(pid)
            cfg=studio.config(state,seats)
            self.assertEqual(cfg['sign'],data['office']['sign'])
            self.assertEqual(cfg['agents'][1]['zone'],data['office']['seats']['records']['zone'])
            self.assertEqual(service.resource(pid,state['tasks'][0]),data['resources']['records'])
            self.assertNotIn('resources',cfg)
            self.assertNotIn(str(self.base),str(cfg))
            self.assertEqual(state['total'],0)
        from tests import confirm
        confirm(a,a.profile_id)
        card=a.command(dict(project=a.profile_id,action='grant',id='records',rev=2))
        with self.assertRaises(ValueError):b.store.read(a.profile_id)
        with self.assertRaises(ValueError):engine.agent(b.store.read(b.profile_id),dict(card,action='claim',project=b.profile_id))
        self.assertEqual(b.store.read(b.profile_id)['total'],0)
        reopened=self.make(self.profile)
        self.assertEqual(reopened.profile_id,a.profile_id)
        self.assertEqual(len(reopened.store.listing()),1)
        self.assertFalse((self.data/'studio.sqlite').exists())
        result=subprocess.run([sys.executable,'-IB',str(ROOT/'supervise.py'),a.profile_id,
             '--profile',str(self.profile),'--data',str(self.data)],check=True,stdout=subprocess.PIPE)
        self.assertEqual(json.loads(result.stdout)['issues'],[])

    def test_visual_edits_do_not_reset_work(self):
        app=self.make(self.profile)
        app.command(dict(action='pause',project=app.profile_id,rev=1))
        self.spec['office']['sign']='FLOOR2'
        self.profile.write_bytes(encode(self.spec))
        next_app=self.make(self.profile)
        self.assertEqual(app.profile_id,next_app.profile_id)
        status=next_app.store.read(app.profile_id)
        self.assertEqual(status['phase'],'paused')
        self.assertEqual(studio.config(status,next_app.presentation(app.profile_id))['sign'],'FLOOR2')

    def test_edited_definition_does_not_overwrite(self):
        app=self.make(self.profile)
        modified=copy.deepcopy(self.spec)
        modified['project']['goal']='另一个目标'
        self.profile.write_bytes(encode(modified))
        with self.assertRaises(ValueError):self.make(self.profile)
        self.assertEqual(app.store.read(app.profile_id)['goal'],self.spec['project']['goal'])

    def test_no_commands_or_policy_bypass(self):
        for field,bad in [('runner','script'),('data','local'),('source',{'path':'file'}),
                          ('schema',True),('maxParallel',3),('maxParallel',True),('key','../outside'),
                          ('resources',{'ghost':'x'}),('office',{'seats':{'ghost':{}}}),
                          ('office',{'seats':{'records':{'id':'lead'}}}),
                          ('office',{'seats':{'lead':{'name':'目录'}}})]:
            self.profile.write_bytes(encode(dict(self.spec,**{field:bad})))
            with self.assertRaises(ValueError):self.make(self.profile)
        self.spec['project']['tasks'][0]['command']='go'
        self.profile.write_bytes(encode(self.spec))
        with self.assertRaises(ValueError):self.make(self.profile)
        self.assertFalse(self.data.exists())

    def test_runner_needs_operator_approval(self):
        runner=self.base/'approved.py'
        runner.write_text("from pathlib import Path\nPath('test.txt').write_text('sample')\n")
        app=self.make(self.profile,runner)
        b=dict(project=app.profile_id,action='enable',runner=app.runner_id,rev=1)
        with self.assertRaises(ValueError):app.command(b)
        with self.assertRaises(ValueError):app.command(dict(b,approved=True,runner='other'))
        self.assertEqual(app.store.read(app.profile_id)['total'],0)
        from tests import confirm
        confirm(app,app.profile_id)
        b['rev']=app.store.read(app.profile_id)['rev']
        app.command(dict(b,approved=True))
        for i in range(150):
            p=app.store.read(app.profile_id)
            if p['tasks'][0]['state']=='SUBMITTED':break
            time.sleep(.02)
        self.assertEqual([t['state'] for t in p['tasks']],['SUBMITTED','READY'])
        with self.assertRaises(ValueError):app.command(dict(b,approved=True))
        self.assertEqual(app.store.read(app.profile_id)['total'],1)

    def test_event_map_is_local_to_selected_source(self):
        raw={'version':1,'agents':[],'events':[{'type':'outbound'},{'type':'reply'}]}
        (self.base/'packet.json').write_bytes(encode(raw))
        plain={'type':'file','path':'packet.json'}
        x=office.make_reader(dict(plain,eventTypes={'outbound':'handoff','reply':'report'}),self.base)
        self.assertEqual([r['type'] for r in x()['events']],['handoff','report'])
        self.assertEqual(office.make_reader(plain,self.base)(),raw)
        with self.assertRaises(ValueError):office.make_reader(dict(plain,eventTypes={'message':'report'}),self.base)
        with self.assertRaises(ValueError):office.make_reader(dict(plain,eventTypes={'x':'done'}),self.base)

    def test_separate_event_map_is_opt_in(self):
        file=self.base/'source.json';aliases=self.base/'events.json'
        aliases.write_bytes(encode({'originated':'handoff'}))
        file.write_bytes(encode(dict(agents=[dict(id='a',name='One'),dict(id='b',name='Two')],
            source=dict(type='file',path='readings.json'))))
        now=engine.now()
        packet=dict(version=1,agents=[dict(id=i,state='idle',at=now,source='sample') for i in ('a','b')],
                    events=[dict(id='e',at=now,type='originated',text='Here',**{'from':'a','to':'b'})])
        (self.base/'readings.json').write_bytes(encode(packet))
        for mapping,count in [(aliases,1),(None,0)]:
            app=acp.Studio(self.data,external=file,event_map=mapping)
            self.addCleanup(app.pool.shutdown)
            cfg,stream=app.external
            self.assertNotIn('originated',str(cfg))
            data=stream.poll()
            self.assertEqual(len(data['events']),count)
            if mapping:self.assertEqual(data['events'][0]['type'],'handoff')
        with self.assertRaises(ValueError):acp.Studio(self.data,event_map=aliases)

    def test_v5_empty_queue_and_new_workers(self):
        path=self.base/'queue.sqlite'
        db=sqlite3.connect(path);self.addCleanup(db.close)
        db.executescript("""
            CREATE TABLE projects(p primary key,active,epoch);
            CREATE TABLE jobs(id primary key,p,w,state,n);
            CREATE TABLE events(seq integer primary key,at,id,state);
            INSERT INTO projects VALUES('test',1,1);
            INSERT INTO jobs VALUES(1,'other','other','RUNNING',1);
        """)
        bridge=acp.V5(path,'test')
        self.assertFalse(bridge.read()[0]['by'])
        self.assertEqual(len(bridge.config['agents']),1)
        for i,w in enumerate(('alpha','beta','gamma'),start=2):
            db.execute("INSERT INTO jobs VALUES(?,'test',?,'RUNNING',1)",(i,w));db.commit()
            self.assertEqual(len(bridge.config['agents']),i)
        metrics,snapshot=bridge.read()
        self.assertEqual(set(metrics['by']),{'alpha','beta','gamma'})
        self.assertTrue(all(x['state']=='unknown' for x in snapshot['agents']))

    def test_core_import_boundary(self):
        blocked={'adapters','templates','office','agent','acp','web','subprocess','urllib','http','socket','importlib'}
        for path in (ROOT/'src').glob('*.py'):
            tree=ast.parse(path.read_bytes())
            for node in ast.walk(tree):
                if isinstance(node,ast.Import):names=[a.name for a in node.names]
                elif isinstance(node,ast.ImportFrom):names=[node.module or '']
                else:continue
                self.assertFalse(blocked.intersection(n.split('.')[0] for n in names),path.name)

    def test_default_workspace_has_no_project(self):
        app=acp.Studio(self.data)
        self.addCleanup(app.pool.shutdown)
        self.assertEqual(app.store.listing(),[])
        self.assertFalse(app.profile or app.external or app.v5 or app.runner_id)
        self.assertIsNone(app.presentation(None))

    def test_optional_release_sign_keeps_project_identity(self):
        first=self.make(self.profile)
        self.assertEqual(first.presentation(first.profile_id)['sign'],self.spec['office']['sign'])
        self.spec['office']['sign']='@version'
        self.profile.write_bytes(encode(self.spec))
        second=self.make(self.profile)
        self.assertEqual(first.profile_id,second.profile_id)
        self.assertIn(second.version,second.presentation(second.profile_id)['sign'])

    def test_unexpected_file_cannot_ship(self):
        import shutil, verify_package as release
        staged=self.base/'portable'
        shutil.copytree(ROOT,staged)
        release.collect(staged)
        (staged/'local-private.json').write_text('{}')
        with self.assertRaises(ValueError):release.collect(staged)

    def test_zip_rejects_extra_member(self):
        import verify_package as release,zipfile
        archive=self.base/'distribute.zip'
        data=release.collect(ROOT)
        release.package(archive,data)
        with zipfile.ZipFile(archive,'a') as z:z.writestr('ACP-Studio/private.db',b'sample')
        with self.assertRaises(ValueError):release.verify_zip(archive,data)
