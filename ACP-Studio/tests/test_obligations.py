"""Independent fixtures for the active protocol. No network, platform or model account needed."""
import io,json,unittest,uuid,zipfile
from copy import deepcopy
from types import SimpleNamespace
import audit
from adapters import verification
from src import engine as E, policy as P
from src.build import bundle,digest,sha
from integrations.paperclip.driver import Driver
from integrations.paperclip.reconcile import lineage
from tests import form

def plan(decision=None,checks=None,probe=b''):
    p=E.plan(dict(mode='custom',name='校验',goal='保留时间格式',origin='只按业务需要分工',accept='正确',
                  avoid='错项',assurance='strict',decisions=[decision] if decision else [],
                  tasks=[dict(id='a',task='输出记录',name='输出',checks=checks or [],probe=bool(probe))],
                  verifier=sha(probe) if probe else ''))
    return p,p['tasks'][0]

def freeze(p):E.C.freeze(p,form(p),E.now())
def deliver(p,t,files):
    job=E.claim(p,t)
    if job['decisions']:E.adopt(p,t,job)
    E.receive(p,t,job,files,'声明通过')

class Requirements(unittest.TestCase):
    field=dict(file='a/x.json',keys=['unit'],type='string')
    item=dict(id='unit',value='unix_ms',readers=['a'])
    ban=dict(id='privacy',kind='forbidKey',value='rawLog',readers=['a'],scopeReason='所有记录均不含原始日志')
    def test_unrelated_rule_and_shape(self):
        for checks in ([self.field],[dict(self.field,keys=['state'],equals='ok')],[]):
            p,t=plan(self.item,checks)
            self.assertRaises(ValueError,freeze,p)
    def test_verified_target(self):
        for value in ('unix_ms','local_string'):
            p,t=plan(self.item,[dict(self.field,decision='unit')])
            freeze(p)
            deliver(p,t,{'a/x.json':json.dumps(dict(unit=value))})
            if value=='unix_ms':
                E.approve(p,t,t['seal'])
                raw=bundle(p,None)
                audit.verify_bytes(raw,sha(raw),machine=True,baseline=digest(p['baseline']))
            else:self.assertRaises(ValueError,E.approve,p,t,t['seal'])
    def test_all_files_and_unknowns(self):
        for name,data in [('x.json','{"ok":1,"rawLog":null}'),('x.json','[{"r":[{"rawLog":0}]}]'),
                          ('x.json','{"a":0,"a":1}'),('x.json','null'),('x.json','bad'),('x.txt','{}')]:
            p,t=plan(self.ban)
            t.update(inspectionReason="只查禁键",requiredFiles=["a/safe.json"])
            freeze(p)
            deliver(p,t,{'a/safe.json':'{}','a/'+name:data})
            self.assertRaises(ValueError,E.approve,p,t,t['seal'])
    def test_negative_pass_and_forged_receipt(self):
        p,t=plan(self.ban)
        t.update(inspectionReason='只查禁键',requiredFiles=['a/x.json'])
        freeze(p)
        deliver(p,t,{'a/x.json':'[{"log":"omit"}]'})
        E.approve(p,t,t['seal'])
        raw=bundle(p,None)
        audit.verify_bytes(raw,p['candidate'],machine=True)
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            a=json.loads(z.read('_acp/plan.json'))
            r=json.loads(z.read('_acp/a.json'))
            task=a['tasks'][0]
            for field in ('basis','artifact','status','version','rules'):
                edited=deepcopy(r)
                edited['requirements']['privacy'][field]='wrong'
                self.assertRaises(ValueError,audit.obligations,a,task,edited,a['decisions'],t['result']['files'].__getitem__)
            self.assertRaises(ValueError,audit.obligations,a,task,r,a['decisions'],lambda n:'[{"rawLog":0}]')
    def test_manual_no_downgrade(self):
        p,t=plan(self.item,[dict(self.field,decision='unit')])
        freeze(p)
        self.assertRaises(ValueError,P.decision,p,dict(self.item,kind='manual',rationale='改为人看',reviewer='eva'),E.now())
        self.assertRaises(ValueError,plan,dict(self.item,kind='manual'))
    def test_manual_binding(self):
        p,t=plan(dict(id='tone',value='语气亲切',readers=['a'],kind='manual',reviewer='eva',rationale='读者感受'))
        freeze(p)
        deliver(p,t,{'a/readme.txt':'欢迎回来'})
        pair=dict(positive='语气自然',negative='未使用命令句')
        self.assertRaises(ValueError,E.approve,p,t,t['seal'],observation=pair)
        self.assertRaises(ValueError,E.approve,p,t,t['seal'],reviews={'tone':dict(reviewer='other',observed=pair)})
        E.approve(p,t,t['seal'],reviews={'tone':dict(reviewer='eva',observed=pair)})
        raw=bundle(p,None)
        self.assertRaises(ValueError,audit.verify_bytes,raw,p['candidate'],machine=True)
        t['reviews']['tone']['seal']='changed'
        self.assertRaises(ValueError,bundle,p,None)
    def test_blind_probe(self):
        script=b"""import json,sys
x=json.load(sys.stdin)
print(json.dumps(dict(binding=x['binding'], cases={k:dict(expected=k,actual=k) for k in ('changed','positive','negative')})))
"""
        p,t=plan(None,[dict(self.field,equals='unix_ms')],script)
        freeze(p)
        deliver(p,t,{'a/x.json':'{"unit":"unix_ms"}'})
        t['proof']=verification.verify(p,t,script)
        self.assertEqual(t['proof']['missingArtifact'],'ACCEPTED')
        self.assertRaises(ValueError,E.approve,p,t,t['seal'])
    def test_intent_diff_and_no_automatic_rewrite(self):
        intent=dict(objective='business_value',modality='forbid',object='quota_only_dispatch',
                    scope='development',exception='none',idle='allowed')
        original=dict(self.item,intent=intent,priority=1)
        p,t=plan(original,[dict(self.field,decision='unit')])
        freeze(p)
        for edit in (dict(objective='max_calls'),dict(object='idle'),dict(priority=3),dict(exception='quota_expiring'),
                     dict(scope='production'),dict(modality='allow'),dict(object='idle',idle='forbidden',objective='max_calls'),{}):
            update=dict(original,priority=edit.get('priority',1),intent=dict(intent,**{k:v for k,v in edit.items() if k!='priority'}))
            patch=dict(decision=update)
            if not edit:
                self.assertRaises(ValueError,E.changes.preview,p,patch,E.now())
                continue
            _,report=E.changes.preview(p,patch,E.now())
            self.assertEqual(set(report['intentDiff']),set(edit))
            b=dict(patch=patch,ticket=report['ticket'],approved=True,reason='调试')
            self.assertRaises(ValueError,E.changes.apply,p,b)
            self.assertEqual(p['decisions']['unit']['intent'],intent)
            q=deepcopy(p)
            E.changes.apply(q,dict(b,scopeConfirmed=True))
            self.assertTrue(E.C.pending(q))
            self.assertEqual(q['decisions']['unit']['history'],[p['decisions']['unit']])
    def test_prohibited_scope(self):
        self.assertRaises(ValueError,plan,dict(self.ban,scopeReason=''))
        self.assertRaises(ValueError,plan,dict(self.ban,readers=[]))
    def test_probe_only_is_not_a_strict_test(self):
        p,_=plan(probe=b'no output')
        self.assertRaises(ValueError,freeze,p)

def uid(n):return str(uuid.UUID(int=n))
class RunHistory(unittest.TestCase):
    def setUp(self):
        self.company=uid(500)
        self.actor=uid(501)
        self.issue=uid(502)
        self.driver=Driver.__new__(Driver)
        self.driver.company=self.company
        self.driver.api=SimpleNamespace(call=self.get)
        self.root=dict(id=uid(1),companyId=self.company,agentId=self.actor,issueId=self.issue,
                       status='succeeded',invocationSource='assignment')
        self.failed=dict(self.root,id=uid(2),retryOfRunId=uid(1),status='failed')
        self.retry=dict(self.root,id=uid(3),retryOfRunId=uid(2))
        self.live=[]
        self.recovery=None
    def get(self,path):
        def projection(r):
            return dict(phase='completed' if r['status']=='succeeded' else r['status'],predecessorRunId=r.get('retryOfRunId'),
                        successorRunId=next((a['id'] for a in self.rows if a.get('retryOfRunId')==r['id']),None),retryAt=None)
        if path.endswith('/runs'):return [dict(runId=r['id'],status=r['status'],contextIssueId=r['issueId'],execution=projection(r)) for r in self.rows]
        if path.endswith('/live-runs'):return self.live
        if path.endswith('/execution'):
            last=next((r for r in self.rows if r['issueId']==self.issue and r['invocationSource']!='timer' and not projection(r)['successorRunId']),self.root)
            return dict(runId=last['id'],agentId=self.actor,recoveryAction=self.recovery,execution=projection(last))
        return next(r for r in self.rows if path.endswith(r['id']))
    def both(self,rows,expected,chain=(1,)):
        self.rows=rows
        ev=dict(chain=list(map(uid,chain)),run=uid(chain[-1]))
        try:
            trail,leaf=self.driver.history(dict(id=self.issue),self.actor)
            online=bool(leaf and leaf['status']=='succeeded' and trail==ev['chain'])
        except ValueError:online=False
        try:
            lineage(self.get,self.issue,self.company,self.actor,ev)
            separate=True
        except ValueError:separate=False
        self.assertEqual((online,separate),(expected,expected))
    def test_unordered_retries(self):
        self.both([self.root],True)
        self.both([self.root,self.failed],False)
        self.both([self.retry,self.root,self.failed],False)
        self.both([self.retry,self.root,self.failed],True,(1,2,3))
    def test_unrelated(self):
        for row in [dict(self.root,id=uid(5),issueId=uid(900)),dict(self.root,id=uid(5),invocationSource='timer')]:
            self.both([row,self.root],True)
    def test_ambiguous(self):
        a,b,c=self.root,self.failed,self.retry
        for rows in ([],[a,a],[a,c],[a,dict(c,retryOfRunId=None)],[a,b,dict(c,retryOfRunId=a['id'])],
                     [a,dict(b,retryOfRunId=c['id']),c],[dict(a,invocationSource=None)],
                     [dict(a,contextSnapshot={'taskRetryRequestId':'missing'})],
                     [dict(a,scheduledRetryAt='later')],[dict(a,agentId=uid(9))],[a,dict(b,status='running')]):
            self.both(rows,False)
    def test_live_and_recovery(self):
        self.live=[self.root]
        self.both([self.root],False)
        self.live=[]
        self.recovery={'id':'r'}
        self.both([self.root],False)
    def test_process_only(self):
        self.assertTrue(Driver.supported(dict(adapterType='process')))
        for row in ({},dict(adapterType='paperclip_runner'),dict(adapterType='process',adapterConfig={'provider':'grok_bot'})):
            self.assertFalse(Driver.supported(row))
    def test_ambiguous_cancel(self):
        self.assertFalse(self.driver.cancel(dict(issue='',creating=True)))
        self.assertTrue(self.driver.cancel(dict(issue='')))

