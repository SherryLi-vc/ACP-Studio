"""Synthetic metadata and local transactions only. No Codex account or network."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import acp
from tests import form,OBS
from adapters import codex
from adapters.studio import config, room
from office import office
from src import engine as E

THREAD='00000000-0000-4000-8000-000000000001'
BASE=1800000000000

def plan():
    return dict(name='本地测试',goal='检查页面',mode='custom',accept='能打开',avoid='无标题',
        tasks=[dict(id='design',name='设计',task='完成稿件'),
               dict(id='build',name='制作',task='制作网页',deps=['design'])])

class TestRuntime(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home=Path(temp.name).resolve()
        env=patch.dict(os.environ,CODEX_HOME=str(self.home),CODEX_THREAD_ID=THREAD)
        env.start();self.addCleanup(env.stop)
        self.file=self.home/'sessions'/'2025'/'05'/'06'/('rollout-2025-05-06-'+THREAD+'.jsonl')
        self.file.parent.mkdir(parents=True)
        self.file.touch()
        self.clock=patch.object(codex,'now_ms',return_value=BASE)
        self.now=self.clock.start()
        self.addCleanup(self.clock.stop)

    def server(self,**opts):
        app=acp.Studio(self.home/'work',**opts)
        self.addCleanup(app.pool.shutdown)
        return app

    def emit(self,kind,turn='one',at=BASE,**rest):
        time=datetime.fromtimestamp(at/1000,timezone.utc).isoformat().replace('+00:00','Z')
        event=dict(timestamp=time,ordinal=7,type='event_msg',payload=dict(type=kind,turn_id=turn,**rest))
        if kind=='turn_context':event.update(type=kind,payload=dict(turn_id=turn,**rest))
        with self.file.open('a') as f:
            f.write(json.dumps(event,separators=(',',':'))+'\n')

    def test_exact_session_only(self):
        self.assertEqual(codex.locate('current'),self.file)
        for x in ('*','../'+THREAD,'1'+THREAD[1:]):
            with self.assertRaises(ValueError):codex.locate(x)
        self.file.with_name('rollout-duplicate-'+THREAD+'.jsonl').touch()
        with self.assertRaises(ValueError):codex.locate(THREAD)

    def test_no_read_until_opt_in(self):
        app=self.server()
        self.assertIsNone(app.bound)
        with self.assertRaises(ValueError):app.bind_codex('current','demo')
        p=E.plan(plan())
        r=room(p,dict(seats=dict(lead=dict(name='Codex'))))
        self.assertEqual(r['agents'][0]['state'],'unknown')

    def test_start_model_end_and_next_turn(self):
        self.emit('task_started')
        self.emit('turn_context',model='Unit-A',cwd='/PRIVATE')
        self.emit('item_completed',item={'text':'PRIVATE task_complete'})
        s=codex.Session(self.file,'正在检查交接动作')
        row=s.sample('lead')
        self.assertEqual((row['model'],row['state'],row['task']),('Unit-A','running','正在检查交接动作'))
        self.assertNotIn('PRIVATE',str(row))
        self.emit('task_complete',turn='other')
        self.assertEqual(s.sample('lead')['state'],'running')
        self.emit('task_complete',last_agent_message='PRIVATE')
        r=s.sample('lead')
        self.assertEqual(r['state'],'idle')
        self.assertNotIn('model',r)
        self.emit('task_started','new')
        self.emit('turn_context','new',model='Unit-B')
        r=s.sample('lead')
        self.assertEqual(r['model'],'Unit-B')
        self.assertNotIn('交接动作',r['task'])

    def test_unknown_on_failure_partial_write_or_missing_file(self):
        s=codex.Session(self.file)
        self.assertEqual(s.sample('owner')['state'],'unknown')
        for kind in ('turn_aborted','turn_failed','turn_cancelled'):
            self.emit('task_started')
            self.emit(kind)
            self.assertEqual(s.sample('owner')['state'],'unknown')
        self.emit('task_started')
        with self.file.open('a') as f:f.write('{"timestamp":')
        self.assertEqual(s.sample('owner')['state'],'unknown')
        with self.file.open('a') as f:f.write('0}\n')
        self.assertEqual(s.sample('owner')['state'],'running')
        self.file.unlink()
        self.assertEqual(s.sample('owner')['state'],'unknown')

    def test_silence_requires_writer_and_expires(self):
        self.emit('task_started')
        s=codex.Session(self.file)
        self.now.return_value=BASE+92000
        with patch.object(codex,'writer',return_value=False):
            self.assertEqual(s.sample('lead')['state'],'unknown')
        self.now.return_value+=3000
        with patch.object(codex,'writer',return_value=True):
            self.assertEqual(s.sample('lead')['state'],'running')
            self.now.return_value+=910000
            self.assertEqual(s.sample('lead')['state'],'unknown')
            self.emit('task_started','two',at=self.now.return_value+4000)
            self.assertEqual(s.sample('lead')['state'],'unknown')

    def test_project_binding_cannot_leak(self):
        app=self.server()
        pid=app.store.create(plan());other=app.store.create(plan())
        self.emit('task_started')
        app.bind_codex('current',pid)
        r=app.snapshot(pid)
        self.assertEqual(r['agents'][0]['state'],'running')
        self.assertNotIn('Codex',str(app.snapshot(other)))
        cfg=app.roster(pid,config(app.store.read(pid)))
        self.assertEqual(cfg['agents'][0]['name'],'Codex')
        self.assertNotIn(THREAD,str([r,cfg,app.store.read(pid)]))
        self.assertNotIn('Codex',str(app.roster('demo',app.example)))

    def test_solo_and_offline_external(self):
        app=self.server()
        self.emit('task_started')
        app.bind_codex('current')
        self.assertEqual(app.snapshot('observed')['agents'][0]['state'],'running')
        cfg=self.home/'office.json'
        cfg.write_text(json.dumps(dict(source=dict(type='file',path='missing.json'),
            agents=[dict(id='boss',name='主控'),dict(id='w',name='开发')])))
        app=self.server(external=cfg)
        app.bind_codex('current')
        r=app.snapshot('observed')
        self.assertEqual({a['id']:a['state'] for a in r['agents']},{'boss':'running','w':'unknown'})
        self.assertIn('offline',r['issues'])

    def test_committed_direction_reference_and_order(self):
        p=E.plan(plan());E.operator(p,form(p));design,build=p['tasks']
        with self.assertRaises(ValueError):E.claim(p,build)
        with patch.object(E,'now',return_value=office.now_ms()):
            first=E.claim(p,design)
            E.receive(p,design,first,{'design/info.txt':'v1'},'自测完成')
            E.approve(p,design,design['seal'],observation=OBS)
            self.assertNotIn('handoff',[e['type'] for e in p['events']])
            last=E.claim(p,build)
            E.receive(p,build,last,{'build/info.txt':'done'},'编译通过')
            events=room(p)['events']
        route=[(r['type'],r['src'],r['dst']) for r in reversed(events) if r.get('ref')=='V1-build-1']
        self.assertEqual(route,[('dispatch','lead','build'),('handoff','design','build'),('report','build','lead')])
        self.assertEqual(len(events),len({e['id'] for e in events}))

    def test_source_directions_must_agree(self):
        cfg=config(E.plan(plan()))
        event=dict(id='x',type='dispatch',src='lead',dst='build',text='检查测试',at=BASE)
        pkt=dict(version=1,agents=[],events=[event])
        self.assertEqual(office.snapshot(pkt,cfg,BASE)['events'][0]['src'],'lead')
        event.update({'from':'design','to':'build'})
        self.assertFalse(office.snapshot(pkt,cfg,BASE)['events'])

    def test_explicit_program_and_codex_seat(self):
        p=plan()
        p.pop('mode')
        source=self.home/'project.json'
        source.write_text(json.dumps(dict(key='check',schema=1,project=p,office=dict(seats={'build':{'program':True}}))))
        app=self.server(profile=source)
        self.emit('task_started')
        app.bind_codex('current')
        cfg=app.roster(app.profile_id,config(app.store.read(app.profile_id),app.profile.office))
        by={a['id']:a for a in cfg['agents']}
        self.assertTrue(by['build']['program'])
        self.assertFalse(by['lead']['program'])
        self.assertEqual(app.snapshot(app.profile_id)['agents'][0]['state'],'running')

    def test_queue_dispatch_and_return_do_not_imply_typing(self):
        import sqlite3
        path=self.home/'queue.sqlite'
        db=sqlite3.connect(path)
        at=office.now_ms()/1000-1
        db.executescript("""CREATE TABLE projects(p,active,epoch);
            INSERT INTO projects VALUES('one',1,1);
            CREATE TABLE jobs(id,p,w,state,n);
            INSERT INTO jobs VALUES('private-key','one','developer','REVIEWING',1);
            CREATE TABLE events(seq,at,id,state);""")
        db.executemany("INSERT INTO events VALUES(?,?,'private-key',?)",[(1,at,'RUNNING'),(2,at,'REVIEWING')])
        db.commit();db.close()
        _,r=acp.V5(path,'one').read()
        self.assertEqual([e['type'] for e in r['events']],['report','dispatch'])
        self.assertEqual(r['events'][0]['ref'],r['events'][1]['ref'])
        self.assertNotIn('private-key',str(r))
        self.assertTrue(all(x['state']=='unknown' for x in r['agents']))

    def test_existing_dispatch_alias_upgrades(self):
        (self.home/'events.json').write_text(json.dumps(dict(version=1,agents=[],events=[dict(type='dispatch')])))
        read=office.make_reader(dict(type='file',path='events.json',eventTypes={'dispatch':'handoff'}),self.home)
        self.assertEqual(read()['events'][0]['type'],'dispatch')


class EquipmentSamples(unittest.TestCase):
    def test_redact_expire_and_do_not_infer(self):
        cfg=dict(agents=[dict(id='worker',zone='Desk')],staleMs=4000)
        row=dict(zone='Desk',at=6000,source='Local sample',cpu=0,gpu=33.48,temperature=46,unused='private')
        def read(*items):
            out=office.snapshot(dict(version=1,agents=[],events=[],metrics=list(items)),cfg,9000)
            self.assertEqual(out['agents'][0]['state'],'unknown')
            return out['metrics']
        self.assertEqual(read(row),[dict(zone='Desk',at=6000,source='Local sample',cpu=0,gpu=33.5,temperature=46)])
        self.assertEqual(read(row,row),[])
        for update in [dict(zone='Other'),dict(at=2000),dict(at=14000),dict(source=''),dict(source='token=bad'),
                       dict(gpu=True,cpu=-1,temperature=400)]:
            self.assertEqual(read(dict(row,**update)),[])
