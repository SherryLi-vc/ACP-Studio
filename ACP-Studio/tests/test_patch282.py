"""Regression for the reviewed counterexamples. No platform credentials or network."""
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import patch
import io,json,unittest,zipfile
import audit
from src import engine as E,policy as P,requirements
from src.build import bundle,digest
from adapters import verification
from tests import form
from tests.test_obligations import plan,deliver,freeze,uid
from integrations.paperclip.driver import Driver
from integrations.paperclip.reconcile import lineage

STATUS=dict(file='a/r.json',type='string',keys=['status'],equals='ok')
AMOUNT=dict(file='a/r.json',type='integer',keys=['amount'],equals=42)
def goal(name,rule):return dict(id=name,basis='任务书要求 '+name,rule=deepcopy(rule))

class Coverage(unittest.TestCase):
    def test_unknown_inventory_refused(self):
        p,t=plan(checks=[STATUS])
        b=form(p)
        del b['criteria']['a']['targets']
        self.assertRaises(ValueError,E.C.freeze,p,b,E.now())
    def test_unrelated_check_does_not_cover(self):
        for expected,actual in [(STATUS,dict(AMOUNT,keys=['format'],equals=1)),(AMOUNT,STATUS),
                                (AMOUNT,dict(AMOUNT,equals=True)),(STATUS,dict(STATUS,file='a/other.json'))]:
            p,t=plan(checks=[STATUS])
            t.update(targets=[goal('needed',expected)],checks=[actual])
            with self.subTest(actual=actual),self.assertRaises(ValueError):freeze(p)
    def test_duplicate_or_invalid_goal(self):
        for rows in [[goal('dup',STATUS)]*2,[dict(goal('g',STATUS),basis=' ')],[goal('g',STATUS)]*17]:
            p,t=plan(checks=[STATUS])
            t['targets']=rows
            self.assertRaises(ValueError,freeze,p)
    def test_targets_survive_invalidation(self):
        p,t=plan(checks=[AMOUNT])
        freeze(p)
        E.C.invalidate(p,['a'])
        t['checks']=[STATUS]
        with self.assertRaises(ValueError):freeze(p)
    def test_independent_proof(self):
        p,t=plan(checks=[AMOUNT,STATUS])
        t['targets']=[goal('status',STATUS),goal('amount',AMOUNT)]
        freeze(p)
        deliver(p,t,{'a/r.json':'{"status":"ok","amount":42}'})
        E.approve(p,t,t['seal'])
        raw=bundle(p,None)
        audit.verify_bytes(raw,p['candidate'],machine=True)
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            spec=json.loads(z.read('_acp/plan.json'))
            row=json.loads(z.read('_acp/a.json'))
            files={n:z.read(n).decode() for n in row['paths']}
        task=spec['tasks'][0]
        audit.obligations(spec,task,row,{},files.__getitem__)
        for item in ('coverage','targetProofs','targets'):
            for online in [False,True]:
                q=deepcopy(t if online else task)
                proof=deepcopy(t['result'] if online else row)
                if item=='coverage':q['criteria']['coverage']['index'][0]['rules']=[1]
                elif item=='targets':q['targets'].pop()
                else:proof['targetProofs'].pop()
                with self.subTest(item=item,online=online),self.assertRaises(ValueError):
                    if online:P.validate_result(p,q,proof)
                    else:audit.obligations(spec,q,proof,{},files.__getitem__)
    def test_review_does_not_bypass_machine_scope(self):
        for declared in [False,True]:
            p,t=plan(checks=[STATUS])
            p['assurance']='review'
            if declared:t['targets']=[goal('status',STATUS)]
            freeze(p)
            deliver(p,t,{'a/r.json':'{"status":"ok"}'})
            E.approve(p,t,t['seal'])
            raw=bundle(p,None)
            audit.verify_bytes(raw,p['candidate'])
            if declared:audit.verify_bytes(raw,p['candidate'],machine=True)
            else:self.assertRaises(ValueError,audit.verify_bytes,raw,p['candidate'],machine=True)
    def test_wrong_value(self):
        p,t=plan(checks=[AMOUNT,STATUS])
        freeze(p)
        deliver(p,t,{'a/r.json':'{"status":"ok","amount":0}'})
        self.assertEqual([s['status'] for s in t['result']['targetProofs']],['FAIL','PASS'])
        self.assertRaises(ValueError,E.approve,p,t,t['seal'])

class Predicate(unittest.TestCase):
    def test_all_primitive_types(self):
        for kind,value in [('integer',2),('number',2.5),('boolean',True),('string','other')]:
            rule=dict(type=kind,file='a/r.json',keys=['data','field'])
            raw=json.dumps(dict(data=dict(field=value),amount=42))
            alt=requirements.alternate(raw,rule)
            self.assertIsNone(json.loads(alt)['data']['field'])
            self.assertEqual(json.loads(alt)['amount'],42)
            self.assertFalse(P.match({},None,{'a/r.json':alt},rule))
    def test_plain_text_and_required_only(self):
        for rule in [dict(file='a/t',type='text'),None]:
            p,t=plan(checks=[STATUS]+([rule] if rule else []))
            t['requiredFiles']=['a/t']
            freeze(p)
            deliver(p,t,{'a/t':'legal','a/r.json':'{"status":"ok"}'})
            changed=[v for k,v in requirements.controls('test',t,{}) if k['path']=='a/t' and k['case']=='changed']
            self.assertEqual(changed,[{'a/t':' ','a/r.json':'{"status":"ok"}'}])
    def test_legal_and_illegal_titles(self):
        host=b"""import sys,json
x=json.load(sys.stdin)
r=json.loads(x['files']['a/r.json']) if x['files'] else {}
b=dict(binding=x['binding'])
if not x['files']:b['reject']='MISSING_ARTIFACT'
elif r.get('status')!='ok' or type(r.get('title'))!=str or not r['title'].strip():b['reject']='INVALID_ARTIFACT'
else:b['cases']={v:dict(expected=v,actual=v) for v in ['positive','negative','changed']}
print(json.dumps(b))
"""
        title=dict(file='a/r.json',type='string',keys=['title'],nonblank=True)
        for value in ['Hello','other','中文标题',' ',None,1,False]:
            p,t=plan(checks=[STATUS,title],probe=host)
            freeze(p)
            deliver(p,t,{'a/r.json':json.dumps(dict(status='ok',title=value))})
            t['proof']=verification.verify(p,t,host)
            if type(value) is str and value.strip():
                self.assertEqual([k['case'] for k in t['proof']['controls']],
                                 ['empty','changed','changed','wrongType','missingKey','sameLayout',
                                  'asNumber','asBoolean','asList','asNumber','asBoolean','asList','equivalent'])
                E.approve(p,t,t['seal'])
                audit.verify_bytes(bundle(p,None),p['candidate'],machine=True)
            else:self.assertRaises(ValueError,E.approve,p,t,t['seal'])
    def test_no_fabricated_failure(self):
        p,t=plan(checks=[STATUS],probe=b'approved')
        freeze(p)
        deliver(p,t,{'a/r.json':'{"status":"ok"}'})
        def run(code,j,deadline):
            if not j['files']:return dict(binding=j['binding'],reject='MISSING_ARTIFACT')
            return dict(binding=j['binding'],cases={k:dict(expected=k,actual=k) for k in ('positive','negative','changed')})
        with patch.object(verification,'run',run),patch.object(requirements,'alternate',lambda text,rule:text):
            self.assertEqual(verification.verify(p,t,b'approved')['status'],'UNKNOWN')

class Atomicity(unittest.TestCase):
    def test_no_ordinary_transport_fallback(self):
        d=Driver.__new__(Driver)
        d.policy={}
        def forbidden(*args):self.fail('ordinary HTTP called')
        d.api=SimpleNamespace(call=forbidden,issue=forbidden)
        x=dict(key='k',job=dict(inputs={'a':{}},digests={'a':'v'}),grant=dict(inputs={'a':'v'}))
        for fn in (d.create,d.assign):
            with self.assertRaises(ValueError):fn(x)
    def test_projections(self):
        run,company,issue,actor=map(uid,range(1,5))
        detail=dict(id=run,companyId=company,issueId=issue,agentId=actor,status='succeeded',invocationSource='assignment')
        valid=dict(phase='completed',successorRunId=None,predecessorRunId=None,retryAt=None)
        d=Driver.__new__(Driver)
        d.company=company
        def get(path):
            if path.endswith('/live-runs'):return []
            if path.endswith('/runs'):return [entry]
            if path.endswith('/execution'):return top
            return detail
        d.api=SimpleNamespace(call=get)
        ev=dict(run=run,chain=[run])
        for location in ['top','list']:
            for delta in ([dict(phase=s) for s in ('finishing','waiting_for_access','waiting_for_answer',
                         'recovery_needed','retry_scheduled','unknown')]+[dict(successorRunId=uid(9)),
                         dict(predecessorRunId=uid(9)),dict(retryAt=1),dict(recoveryOwner='someone'),None]):
                state=None if delta is None else dict(valid,**delta)
                entry=dict(runId=run,contextIssueId=issue,execution=state if location=='list' else valid)
                top=dict(runId=run,agentId=actor,recoveryAction=None,execution=state if location=='top' else valid)
                with self.subTest(location=location,delta=delta):
                    self.assertRaises(ValueError,d.history,dict(id=issue),actor)
                    self.assertRaises(ValueError,lineage,get,issue,company,actor,ev)
