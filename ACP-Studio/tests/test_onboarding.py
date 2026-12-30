"""Synthetic project roots only. Browser acceptance tests do not call a provider."""
import copy
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import onboard
from adapters.onboarding import Acceptance,chain,route
from office import office
from tests import test_runtime


class Join(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name).resolve()
        self.dir=self.root/'.acp'
        self.dir.mkdir()
        self.data=self.dir/'live'
        self.data.mkdir()
        self.path=self.dir/'office.json'
        self.src=dict(type='directory',scope='test',seats=['a','b'],path='live')
        self.raw=dict(lead='owner',agents=[dict(id=k,name=k,post='开发' if k!='owner' else '负责人') for k in ('owner','a','b')],source=self.src)
        self.save(self.path,self.raw)
        self.cfg=office.validate(self.raw)
        self.cfg['agents'][0]['codex']=True
        self.t=office.now_ms()
        self.report=self.root/'probe.json'
        self.app=SimpleNamespace(sessions={'owner':None},profile_id=None)
        self.events=[dict(id=str(i),ref='r',src=x,dst=y,type=k,at=self.t,text='核对这一版')
             for i,(k,x,y) in enumerate([('dispatch','owner','b'),('handoff','a','b'),('report','b','owner')])]
        self.gate=self.make()
    def save(self,path,data):
        path.write_text(json.dumps(data))
    def make(self,inventory=('owner','a','b'),solo=False):
        return Acceptance(self.app,self.cfg,self.report,'test','scoped',set(inventory) if inventory else None,solo,lambda:self.t)
    def load(self):return json.loads(self.report.read_text())
    def frame(self,edit=None):
        self.t+=1
        rows=[dict(id=a['id'],state='running',at=self.t,source='sensor',task='测试本席状态',
             tasks=['测试本席状态'],model='UNIT') for a in self.cfg['agents']]
        packet=dict(agents=rows,now=self.t,events=copy.deepcopy(self.events),issues=[],project=dict(stage='核对',at=self.t))
        cards=[dict(id=r['id'],state='running',mode='typing',model='UNIT',line=r['task'],mark='running',
            kind='agent',post=a['post'],executor='Codex' if r['id']=='owner' else a['name']) for a,r in zip(self.cfg['agents'],rows)]
        if edit:edit(rows,cards)
        self.ticket=self.gate.issue(packet)['observe']
        self.gate.receive(dict(ticket=self.ticket,seats=cards,stage='核对',reduced=False))
    def play(self,replay=False):
        for event in self.events:
            self.gate.receive(dict(ticket=self.ticket,visit=event,replay=replay,contact=7))

    def test_bounded_discovery(self):
        self.assertEqual(onboard.pick(self.root),('observe',self.path))
        self.save(self.root/'office.json',self.raw)
        with self.assertRaises(ValueError):onboard.pick(self.root)
        self.assertEqual(onboard.pick(self.root,self.path)[1],self.path)
        self.assertRaises(ValueError,onboard.members,'a,a')
    def test_sample_and_out_of_scope_rejected(self):
        for doc in (dict(self.raw,example=True),dict(self.raw,source=dict(type='demo')),
                    dict(self.raw,source=dict(type='file',path='../../another.json'))):
            self.save(self.path,doc)
            self.assertRaises(ValueError,onboard.pick,self.root)
    def test_directory_does_not_mix_or_refresh_others(self):
        read=office.make_reader(self.src,self.dir)
        self.save(self.data/'agent-a.json',dict(id='a',scope='different',at=self.t))
        self.save(self.data/'agent-b.json',dict(id='b',scope='test',at=self.t-180000,state='running'))
        self.save(self.data/'schedule.json',dict(scope='other',events=self.events))
        self.assertEqual([row['id'] for row in read()['agents']],['b'])
        self.assertFalse(read()['events'])
        self.assertEqual(office.snapshot(read(),self.cfg)['agents'][0]['reason'],'stale')
        self.save(self.data/'schedule.json',dict(scope='test',events=self.events))
        self.assertEqual(len(read()['events']),3)
        self.save(self.data/'agent-a.json',dict(id='b',scope='test',at=self.t))
        self.assertEqual(len(read()['agents']),1)
    def test_counts_alone_cannot_prove_work_or_rest(self):
        for number in (0,2):
            packet=dict(version=1,agents=[dict(id='a',count=number,model='Sample',task='处理测试文件',at=self.t,source='队列')])
            seen=next(r for r in office.snapshot(packet,self.cfg,self.t)['agents'] if r['id']=='a')
            self.assertEqual(seen['state'],'unknown')
            self.assertNotIn('model',seen)
    def test_full_live_render_and_expiration(self):
        self.frame();self.play()
        self.assertEqual(self.load()['status'],'PENDING')
        self.frame()
        self.assertEqual(onboard.status(self.report,'scoped')['status'],'PASS')
        self.assertEqual(self.load()['purpose'],'office-rendering')
        self.assertIsNone(self.load()['businessAccepted'])
        for key in ('independentIdentity','providerVerified','usageVerified'):self.assertFalse(self.load()[key])
        for text in ('测试本席状态','核对这一版','UNIT'):
            self.assertNotIn(text,self.report.read_text())
        with patch.object(office,'now_ms',return_value=self.t+300000):
            self.assertEqual(onboard.status(self.report,'scoped')['status'],'PENDING')
        self.assertRaises(ValueError,onboard.status,self.report,'wrong')
        self.gate.report(closed=True)
        self.assertEqual(self.load()['status'],'PENDING')
    def test_visual_identity_matches_receipt(self):
        self.frame();self.frame();self.play()
        self.assertEqual(self.load()['status'],'PASS')
        for field in ('executor','post','kind','mark','model'):
            self.frame(lambda rows,cards:cards[0].update({field:'wrong'}))
            self.assertEqual(self.load()['status'],'PENDING')
    def test_script_and_agent_labels_are_distinct(self):
        self.raw['agents'][1].update(post='复核',script='review.py',program=True)
        self.raw['agents'][2].update(post='界面开发',agent='Claude Code')
        people=office.validate(self.raw)['agents']
        self.assertEqual((people[1]['script'],people[2]['agent']),('review.py','Claude Code'))
        for wrong in [dict(script='/home/name/unsafe.py'),dict(script='app --flag'),dict(program=False),dict(agent='Codex')]:
            bad=copy.deepcopy(self.raw)
            bad['agents'][1].update(wrong)
            self.assertRaises(ValueError,office.validate,bad)

    def test_reconnect_requires_two_good_frames(self):
        self.frame();self.frame();self.play()
        self.assertEqual(self.load()['status'],'PASS')
        self.frame(lambda r,c:r[2].update(state='unknown'))
        self.frame()
        self.assertEqual(self.load()['status'],'PENDING')
        self.frame()
        self.assertEqual(self.load()['status'],'PASS')
        self.t+=self.cfg['staleMs']
        self.frame()
        self.assertEqual(self.load()['freshFrames'],1)
        self.assertEqual(self.load()['status'],'PENDING')
        self.assertEqual(json.loads((self.root/'last-pass.json').read_text())['status'],'PASS')
    def test_external_program_must_not_masquerade_as_model(self):
        self.raw['agents'][1]['program']=True
        self.assertTrue(office.validate(self.raw)['agents'][1]['program'])
        self.raw['agents'][1]['model']='UNIT'
        self.assertRaises(ValueError,office.validate,self.raw)
    def test_queued_delivery_with_original_ticket(self):
        self.frame()
        ticket=self.ticket
        for _ in range(6):self.frame()
        self.ticket=ticket
        self.play()
        self.assertEqual(self.load()['status'],'PASS')

    def test_replay_unknown_model_or_inactive_never_suffice(self):
        self.frame();self.frame();self.play(True)
        self.assertEqual(self.load()['status'],'PENDING')
        self.play()
        for edit in (lambda rows,cards:rows[1].pop('model'),lambda r,c:c[0].update(mode='rest'),
                     lambda r,c:r[2].update(state='unknown'),lambda r,c:c.pop(),lambda r,c:c[1].update(line='工作中')):
            self.frame(edit)
            self.assertEqual(self.load()['status'],'PENDING')
    def test_wrong_direction_stale_ticket_and_partial_motion(self):
        self.frame()
        for body in (dict(contact=1),dict(ticket='wrong'),dict(visit=dict(self.events[0],dst='a'))):
            args=dict(ticket=self.ticket,visit=self.events[0],contact=7,replay=False)
            args.update(body)
            self.assertRaises(ValueError,self.gate.receive,args)
        self.assertEqual(sum(self.load()['live'].values()),0)
        self.events[0]['at']-=2000
        self.frame()
        self.assertTrue(self.gate.invalid)
    def test_roster_and_cycle_must_match(self):
        for inventory in (None,['owner','a']):
            self.gate=self.make(inventory)
            self.frame();self.frame();self.play()
            self.assertEqual(self.load()['status'],'PENDING')
        original=list(map(route,self.events))
        self.assertTrue(chain(original,'owner',{'a','b'}))
        for wrong in (dict(ref='x'),dict(dst='a'),dict(at=self.t-10)):
            self.assertFalse(chain(original[:-1]+[route(dict(self.events[-1],**wrong))],'owner',{'a','b'}))
        self.assertFalse(chain(original[::2],'owner',{'a','b'}))
        self.assertTrue(chain(original[::2],'owner',{'b'}))
    def test_explicit_solo_is_not_a_team_pass(self):
        self.cfg['agents']=self.cfg['agents'][:1]
        self.gate=self.make(['owner'],True)
        self.frame();self.frame()
        self.assertEqual(self.load()['status'],'SOLO')
    def test_thread_map_rejects_reuse_and_does_not_publish_ids(self):
        path=self.root/'map.json'
        self.save(path,{'a':test_runtime.THREAD})
        self.app.sessions={'owner':SimpleNamespace(path=self.path)}
        with patch.object(onboard.codex,'locate',return_value=self.path):
            self.assertRaises(ValueError,onboard.bind,self.app,self.cfg,path)
        self.save(path,{'owner':test_runtime.THREAD})
        self.assertRaises(ValueError,onboard.bind,self.app,self.cfg,path)

    def test_agent_instructions_in_release(self):
        for file in ('AGENTS.md','README.md','接入与交付.md'):
            spec=(onboard.acp.ROOT/file).read_text(encoding='utf8')
            self.assertIn('onboard.py',spec)
            self.assertIn('--check',spec)
