"""Regression for acceptance boundaries introduced in 2.8.1."""
import json, tempfile, unittest, time
from pathlib import Path
from unittest.mock import patch
from copy import deepcopy
import audit
from adapters import verification
from adapters.project import Profile
from src import engine as E, policy as P
from src.build import bundle, digest, sha
from tests.test_obligations import plan, freeze, deliver, uid
from integrations.paperclip.driver import Driver
from integrations.paperclip.reconcile import lineage

FIELD=dict(file='a/x.json',type='string',keys=['status'],equals='ok')
BAN=dict(id='privacy',kind='forbidKey',value='rawLog',readers=['a'],scopeReason='全部记录')
SCRIPT="""import sys,json
j=json.load(sys.stdin)
%s
print(json.dumps(dict(binding=j['binding'],cases={k:dict(expected=k,actual=k) for k in ('positive','negative','changed')})))
"""
def task_spec(**kw):
    return dict(mode='custom',name='验收',goal='结果',accept='正确',avoid='错误',assurance='strict',
                tasks=[dict(id='a',name='分析',task='输出',**kw)])

class Delivery(unittest.TestCase):
    def test_negative_alone(self):
        p,_=plan(BAN)
        with self.assertRaises(ValueError):freeze(p)
    def test_undeclared_positive(self):
        p,t=plan(BAN,[FIELD])
        freeze(p)
        deliver(p,t,{'a/x.json':'{}'})
        with self.assertRaises(ValueError):E.approve(p,t,t['seal'])
    def test_required_file(self):
        p=E.plan(task_spec(checks=[FIELD],requiredFiles=['a/main.js']))
        freeze(p)
        t=p['tasks'][0]
        deliver(p,t,{'a/x.json':'{"status":"ok"}'})
        with self.assertRaises(ValueError):E.approve(p,t,t['seal'])
    def test_scope(self):
        for files in (['b/x'],['a/x','a/X'],['a/../x'],['a/x','a/x/y']):
            with self.assertRaises(ValueError):E.plan(task_spec(checks=[FIELD],requiredFiles=files))
    def test_required_bound(self):
        p=E.plan(task_spec(checks=[FIELD],requiredFiles=['a/main.js']))
        freeze(p)
        t=p['tasks'][0]
        deliver(p,t,{'a/x.json':'{"status":"ok"}','a/main.js':'example'})
        E.approve(p,t,t['seal'])
        audit.verify_bytes(bundle(p,None),p['candidate'],machine=True,baseline=digest(p['baseline']))
        t['requiredFiles']=[]
        with self.assertRaises(ValueError):bundle(p,None)
    def test_declared_variants(self):
        for body,ok in [('return 1',True),('return 2',False),(' ',False)]:
            rule=dict(type='text',file='a/x.txt',decision='mode',variants={'a':'return 1','b':'return 2'})
            p,t=plan(dict(id='mode',value='a',readers=['a']),[rule])
            freeze(p)
            deliver(p,t,{'a/x.txt':body})
            if ok:
                E.approve(p,t,t['seal'])
                audit.verify_bytes(bundle(p,None),p['candidate'],machine=True)
            else:
                with self.assertRaises(ValueError):E.approve(p,t,t['seal'])

class Precision(unittest.TestCase):
    def test_file_profile_exact(self):
        for token,actual,ok in [('100000000000000.01','100000000000000.01',True),
                 ('100000000000000.01','100000000000000.02',False),('1.234e-11','0.00000000001234',True),
                 ('-0.10','-0.1',True),('1e-128','1e-128',True),('9007199254740993','9007199254740993',True)]:
            with self.subTest(token=token,actual=actual),tempfile.TemporaryDirectory() as base:
                s=task_spec(checks=[dict(file='a/x.json',type='number',equals='RAW')])
                del s['mode']
                file=Path(base)/'profile.json'
                file.write_text(json.dumps(dict(schema=1,key='num',project=s)).replace('"RAW"',token))
                p=E.plan(Profile(file).spec)
                t=p['tasks'][0]
                freeze(p)
                deliver(p,t,{'a/x.json':actual})
                if ok:
                    E.approve(p,t,t['seal'])
                    audit.verify_bytes(bundle(p,None),p['candidate'],machine=True)
                else:
                    with self.assertRaises(ValueError):E.approve(p,t,t['seal'])
    def test_invalid_and_rounded_numbers(self):
        for v in ('NaN','01','1e9999','1.0  ','+1',0.1,True,'1'*129):
            with self.assertRaises(ValueError):E.plan(task_spec(checks=[dict(file='a/x.json',type='number',equals=v)]))
    def test_no_coercion_actual(self):
        p,t=plan(None,[dict(file='a/x.json',type='number',equals='1.0')])
        freeze(p)
        deliver(p,t,{'a/x.json':'"1.0"'})
        with self.assertRaises(ValueError):E.approve(p,t,t['seal'])

class Verifier(unittest.TestCase):
    def attempt(self,line):
        code=(SCRIPT%line).encode()
        p,t=plan(None,[FIELD],code)
        freeze(p)
        deliver(p,t,{'a/x.json':'{"status":"ok"}'})
        t['proof']=verification.verify(p,t,code)
        return p,t
    def test_crash_is_not_rejection(self):
        for line in ("j['files']['a/x.json']","if not j['files']:sys.exit(2)","if not j['files']:print('{}');sys.exit()"):
            p,t=self.attempt(line)
            self.assertEqual(t['proof']['status'],'UNKNOWN')
            with self.assertRaises(ValueError):E.approve(p,t,t['seal'])
    def test_controls_require_content(self):
        p,t=self.attempt("if not j['files']:print(json.dumps(dict(binding=j['binding'],reject='MISSING_ARTIFACT')));sys.exit()")
        self.assertNotEqual(t['proof']['status'],'PASS')
    def test_timeout_and_malformed(self):
        run=verification.run
        def bounded(code,payload,deadline):
            if not payload['files']:deadline=time.monotonic()+0.10
            return run(code,payload,deadline)
        with patch.object(verification,'run',bounded):
            for text in ("import time; time.sleep(4)","print('oops')","print(json.dumps(dict(binding='stale',reject='MISSING_ARTIFACT')))",
                         "print(json.dumps(dict(binding=j['binding'],reject='INVALID_ARTIFACT')))"):
                p,t=self.attempt("if not j['files']:"+text+";sys.exit()")
                self.assertEqual(t['proof']['status'],'UNKNOWN')
                with self.assertRaises(ValueError):E.approve(p,t,t['seal'])
    def test_same_shape_wrong_value(self):
        p,t=self.attempt("""if not j['files']:print(json.dumps(dict(binding=j['binding'],reject='MISSING_ARTIFACT')));sys.exit()
assert isinstance(json.loads(j['files']['a/x.json'])['status'],str)""")
        self.assertEqual(t['proof']['reason'],'CONTROL_NOT_REJECTED')
    def test_proof_recomputed(self):
        p,t=self.attempt("""if not j['files']: print(json.dumps(dict(binding=j['binding'],reject='MISSING_ARTIFACT')));sys.exit()
if json.loads(j['files']['a/x.json'])!={'status':'ok'}: print(json.dumps(dict(binding=j['binding'],reject='INVALID_ARTIFACT')));sys.exit()""")
        self.assertEqual(t['proof']['status'],'PASS')
        E.approve(p,t,t['seal'])
        audit.verify_bytes(bundle(p,None),p['candidate'],machine=True)
        t['proof']['controls'][0]['binding']='0'*64
        with self.assertRaises(ValueError):audit.external(p,t,t['result'],t['result']['files'].__getitem__)
        with self.assertRaises(ValueError):bundle(p,None)

class Projection(unittest.TestCase):
    def test_contradictions(self):
        issue,company,actor,run=[uid(k) for k in range(10,14)]
        info=dict(id=run,companyId=company,issueId=issue,agentId=actor,status='succeeded',invocationSource='assignment')
        state=dict(phase='completed',predecessorRunId=None,successorRunId=None,retryAt=None)
        for idx in range(5):
            def get(path):
                if path.endswith('/execution'):
                    ev=dict(runId=run,execution=state,agentId=uid(44) if idx==1 else actor,recoveryAction=None)
                    if idx==4:del ev['agentId']
                    return ev
                if path.endswith('/runs'):return [dict(runId=run,execution=state,contextIssueId=issue,taskRetryRequestId=uid(55) if idx==2 else None)]
                if path.endswith('/live-runs'):return []
                return dict(info,contextSnapshot={'issueId':uid(55) if idx==3 else issue})
            d=Driver.__new__(Driver)
            d.company=company
            d.api=type('Mock',(),dict(call=staticmethod(get)))()
            for func in (lambda:d.history(dict(id=issue),actor),
                         lambda:lineage(get,issue,company,actor,dict(run=run,chain=[run]))):
                if idx:
                    with self.subTest(idx=idx),self.assertRaises(ValueError):func()
                else:func()
