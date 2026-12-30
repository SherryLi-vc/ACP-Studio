"""Acceptance/regression scenarios using isolated owner and worker sessions."""
import tempfile,unittest,zlib
from pathlib import Path
import acp,supervise,maintenance,audit
from adapters.studio import public
from src import engine as E
from tests import confirm,form,OBS

def row(k,**fields):
    return dict(id=k,name=k,task='处理'+k,**fields)

class Contract(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.base=Path(folder.name).resolve()
        self.app=acp.Studio(self.base)
        self.addCleanup(self.app.pool.shutdown)
        self.addCleanup(self.app.slots.close)
        self.s=self.app.store
    def create(self,*tasks,**more):
        self.pid=self.app.command(dict(action='create',mode='custom',name='测试',origin='原始需求',goal='执行本批工作',
               accept='有预期结果',avoid='无输入时报错',tasks=list(tasks),**more))['id']
    def project(self):return self.s.read(self.pid)
    def task(self,k):return E.task_of(self.project(),k)
    def op(self,action,**opts):
        return self.app.command(dict(action=action,project=self.pid,rev=self.project()['rev'],**opts))
    def worker(self,b,action,**opts):
        return self.s.apply(self.pid,action,lambda p:E.agent(p,dict(b,action=action,**opts)))
    def take(self,k):
        c=self.op('grant',id=k)
        j=self.worker(c,'claim')
        return dict(c,token=j['token'],turn=j['turn'])
    def give(self,k,text='12'):
        self.worker(self.take(k),'submit',files={k+'/test.txt':text},test='通过')
    def pass_task(self,k):
        self.op('approve',id=k,seal=self.task(k)['seal'],observation=OBS)
    def patch(self,**kw):
        v=self.op('preview',patch=kw)
        return self.op('apply',patch=kw,approved=True,ticket=v['ticket'],reason='复核后调整')
    def test_no_auto_launch_and_confirmation_atomic(self):
        self.create(row('a'),row('b'),prepare=False)
        with self.assertRaises(ValueError):self.take('a')
        req=form(self.project())
        req['criteria']['b']=dict(positive='x',negative=' x ')
        with self.assertRaises(ValueError):self.app.command(req)
        self.assertEqual(public(self.project())['pendingCriteria'],['a','b'])
        self.assertNotIn('baseline',self.project())
    def test_initial_policy_cannot_be_laundered_by_type(self):
        self.create(row('a',checks=[dict(file='a/test.txt',type='integer')]),assurance='strict')
        with self.assertRaisesRegex(ValueError,'值比对'):confirm(self.app,self.pid)
        self.patch(edits=[dict(id='a',addChecks=[dict(file='a/test.txt',type='integer',equals=12)])])
        confirm(self.app,self.pid)
        self.give('a');self.pass_task('a')
        h=self.project()['candidate']
        baseline=public(self.project())['baselineHash']
        raw=self.op('download',candidate=h)
        audit.verify_bytes(raw,h,'原始需求',True,baseline)
        for opt in [dict(origin='另一个需求'),dict(baseline='0'*64)]:
            with self.assertRaises(ValueError):audit.verify_bytes(raw,h,**opt)
    def test_contradictory_value_type_rejected(self):
        for typ,value in [('boolean',1),('integer',True),('text',False),('string',12)]:
            with self.assertRaises(ValueError):self.create(row('a',checks=[dict(file='a/t',type=typ,equals=value)]))
    def test_global_change_revokes_task_book(self):
        self.create(row('a'));confirm(self.app,self.pid)
        prev=form(self.project())
        self.op('revise',goal='更换任务',accept='完成新的结果',avoid='沿用旧结果')
        self.assertFalse(public(self.project())['baselineHash'])
        with self.assertRaises(ValueError):self.take('a')
        with self.assertRaises(ValueError):self.app.command(dict(prev,rev=self.project()['rev']))
        confirm(self.app,self.pid);self.take('a')
    def test_limited_invalidation_preserves_active_lease(self):
        self.create(row('a'),row('b',deps=['a']),row('c'))
        confirm(self.app,self.pid)
        card=self.take('c')
        self.patch(edits=[dict(id='a',task='范围已改变')])
        self.assertEqual(public(self.project())['pendingCriteria'],['a','b'])
        self.worker(card,'pulse')
        with self.assertRaises(ValueError):self.take('a')
        confirm(self.app,self.pid)
        self.worker(card,'submit',files={'c/test':'新数据'},test='本席结果')
        self.pass_task('c')
    def test_owner_and_lane_fences(self):
        self.create(row('a',assignee='one',resource='old'),row('b',assignee='one'),row('c',resource='old'))
        confirm(self.app,self.pid)
        old=self.take('a')
        self.patch(edits=[dict(id='a',assignee='two',resource='new')])
        confirm(self.app,self.pid)
        for k in 'bc':
            with self.assertRaises(ValueError):self.take(k)
        self.op('retry',id='a',stopped=True,stopEvidence='原进程已退出')
        with self.assertRaises(ValueError):self.worker(old,'claim')
        for k in 'abc':self.take(k)
    def test_claim_pulse_expiry_and_provider_distinct(self):
        self.create(row('a'));confirm(self.app,self.pid)
        card=self.take('a')
        self.assertEqual(public(self.project())['tasks'][0]['facts']['heartbeat'],'none')
        self.worker(card,'pulse',model='reported')
        p=self.project()
        self.assertEqual(public(p)['tasks'][0]['facts']['heartbeat'],'fresh')
        p['tasks'][0]['lease']['at']-=13000
        data=public(p)['tasks'][0]
        self.assertEqual(data['state'],'UNKNOWN')
        self.assertEqual(data['facts']['heartbeat'],'stale')
        self.assertFalse(data['facts']['providerVerified'] or data['facts']['usageVerified'])
    def test_manual_must_repeat_after_recheck(self):
        self.create(row('a'));confirm(self.app,self.pid)
        self.give('a')
        self.pass_task('a')
        h=self.project()['candidate']
        raw=self.op('download',candidate=h)
        with self.assertRaises(ValueError):audit.verify_bytes(raw,h,machine=True)
        self.patch(recheck=['a'])
        self.assertNotIn('observation',self.task('a'))
        with self.assertRaises(ValueError):self.op('approve',id='a',seal=self.task('a')['seal'])
    def test_claim_requires_current_spec(self):
        self.create(row('a'));confirm(self.app,self.pid)
        for k,v in [('origin','其他'),('assurance','strict'),('goal','新目标')]:
            p=self.project()
            p[k]=v
            with self.assertRaises(ValueError):E.claim(p,p['tasks'][0])
    def test_archival_blob_unique_and_scoped(self):
        for _ in range(2):
            self.create(row('a'),row('b'));confirm(self.app,self.pid)
            for k in 'ab':self.give(k,'some-file-content');self.pass_task(k)
        with self.s.tx(False) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM artifacts').fetchone()[0],2)
            for raw, in db.execute('SELECT body FROM ledger WHERE length(body)>0'):
                self.assertNotIn(b'some-file-content',zlib.decompress(raw[2:]))
            for raw, in db.execute('SELECT body FROM projects'):
                self.assertNotIn(b'some-file-content',raw)
    def test_orphaned_historical_content_detected(self):
        self.create(row('a'));confirm(self.app,self.pid);self.give('a')
        self.op('return',id='a',seal=self.task('a')['seal'],reason='文件需修改')
        with self.s.tx() as db:db.execute('DELETE FROM artifacts')
        self.assertTrue(supervise.check(self.s.path,self.pid)['storageIssues'])
        with self.assertRaises(ValueError):maintenance.inspect(self.s.path)
    def test_storage_corruption_refuses_read(self):
        self.create(row('a'));confirm(self.app,self.pid);self.give('a')
        with self.s.tx() as db:db.execute("UPDATE artifacts SET raw=x'3030'")
        with self.assertRaises(ValueError):self.project()
        self.assertTrue(supervise.check(self.s.path,self.pid)['storageIssues'])
    def test_backup_exclusive_and_reopen(self):
        self.create(row('a'));confirm(self.app,self.pid);self.give('a');self.pass_task('a')
        backup=self.base/'backup.sqlite'
        summary=maintenance.backup(self.s.path,backup)
        self.assertEqual(summary['artifacts'],1)
        with self.assertRaises(FileExistsError):maintenance.backup(self.s.path,backup)
        self.assertEqual(E.Store(backup).read(self.pid),self.project())
