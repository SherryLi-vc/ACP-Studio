"""Extra protocol 4 tests. Exercise the production gates without provider credentials."""
import json,unittest
from decimal import Decimal
from copy import deepcopy
from unittest.mock import patch
import audit
from adapters import verification
from src import engine as E, external as X, requirements as Q
from src.build import bundle
from tests import form
from tests.test_obligations import plan,deliver,freeze

STATUS=dict(file='a/r.json',type='string',keys=['status'],equals='ok')
AMOUNT=dict(file='a/r.json',type='integer',keys=['amount'],equals=42)

class Intent(unittest.TestCase):
    def proposal(self,actual):
        p,t=plan(checks=[STATUS,actual])
        t['targets']=[dict(id='s',basis='order state',rule=STATUS),
                      dict(id='a',basis='amount must be 42',rule=actual,unit='CNY',consumer='cashier')]
        cmd=form(p)
        cmd['criteria']['a']['expectations']=[
            dict(id='s',kind='value',rule=dict(file='a/r.json',type='string',keys=['status'],equals='ok')),
            dict(id='a',kind='value',unit='CNY',consumer='cashier',rule=deepcopy(AMOUNT))]
        return p,t,cmd
    def test_mismatched_inventory(self):
        for check in (STATUS,dict(AMOUNT,equals=0),dict(AMOUNT,keys=['format']),{k:v for k,v in AMOUNT.items() if k!='equals'}):
            p,t,cmd=self.proposal(check)
            with self.subTest(check=check),self.assertRaises(ValueError):E.C.freeze(p,cmd,E.now())
    def test_operator_confirmation_required(self):
        for mode in ['old','unit','consumer','kind','id','repeat']:
            p,t,cmd=self.proposal(AMOUNT)
            row=cmd['criteria']['a']
            if mode=='old':row.pop('expectations')
            elif mode=='repeat':row['expectations'][1]=row['expectations'][0]
            else:row['expectations'][1][mode]='different'
            with self.subTest(mode=mode),self.assertRaises(ValueError):E.C.freeze(p,cmd,E.now())
    def test_web_confirmation_and_evidence(self):
        p,t,cmd=self.proposal(AMOUNT)
        items=cmd['criteria']['a']['expectations']
        for n,obj in enumerate(items):
            items[n]=dict(id=obj.pop('id'),spec=json.dumps(obj))
        E.C.freeze(p,cmd,E.now())
        deliver(p,t,{'a/r.json':'{"status":"ok","amount":42}'})
        E.approve(p,t,t['seal'])
        audit.verify_bytes(bundle(p,None),p['candidate'],machine=True)
        t['criteria']['coverage']['targets'][1]['unit']='USD'
        with self.assertRaises(ValueError):bundle(p,None)
    def test_semantic_alias(self):
        for first,second in [(dict(AMOUNT,equals='42'),AMOUNT),
                             (dict(file='a/r.json',type='number',equals='1.00'),
                              dict(file='a/r.json',type='number',keys=[],equals=1))]:
            p,t=plan(checks=[first,second])
            with self.assertRaisesRegex(ValueError,'复用'):freeze(p)
    def test_duplicate_rule_under_different_labels(self):
        p,t=plan(checks=[STATUS])
        t['targets']=[dict(id=k,basis=k,rule=STATUS) for k in ['state','amount']]
        with self.assertRaisesRegex(ValueError,'复用'):freeze(p)

class Contrasts(unittest.TestCase):
    def test_nested_precision_and_format(self):
        raw=' { "x" : [1, {"a":"b"}], "r" : {"a\\u0062": 12.3400}, "a": " :  \\" " } '
        rule=dict(file='a/r.json',type='number',keys=['r','ab'],equals='12.3400')
        values=dict(Q.substitutions(raw,rule))
        for key,new in [('lower','12.3399'),('upper','12.3401'),('asString','"12.3400"')]:
            self.assertEqual(values[key],raw.replace('12.3400',new))
        self.assertEqual(json.loads(raw,parse_float=Decimal),json.loads(Q.equivalent(raw),parse_float=Decimal))
    def test_negative_zero_and_large(self):
        for v in ['0','-42','9007199254740993','-1.2e-8','100000000000000.01']:
            changes=dict(Q.substitutions(v,dict(type='number',equals=v)))
            self.assertLess(Decimal(changes['lower']),Decimal(v))
            self.assertGreater(Decimal(changes['upper']),Decimal(v))
    def test_tamper_equivalent(self):
        p,t=plan(checks=[AMOUNT],probe=b'local')
        freeze(p)
        deliver(p,t,{'a/r.json':'{"amount": 42}'})
        def run(c,j,d):
            ret=dict(binding=j['binding'])
            if not j['files']:ret.update(reject='MISSING_ARTIFACT')
            elif json.loads(j['files']['a/r.json'])['amount']!=42:ret.update(reject='INVALID_ARTIFACT')
            else:ret.update(cases={k:dict(expected=k,actual=k) for k in ('positive','negative','changed')})
            return ret
        with patch.object(verification,'run',run):t['proof']=verification.verify(p,t,b'local')
        self.assertEqual(t['proof']['status'],'PASS')
        E.approve(p,t,t['seal'])
        self.assertEqual(t['proof']['controls'].pop()['case'],'equivalent')
        self.assertRaises(ValueError,audit.external,p,t,t['result'],t['result']['files'].__getitem__)
    def test_equivalent_is_a_positive(self):
        p,t=plan(checks=[AMOUNT],probe=b'local')
        freeze(p)
        deliver(p,t,{'a/r.json':'{"amount": 42}'})
        def run(c,j,d):
            if j['files']==t['result']['files']:
                return dict(binding=j['binding'],cases={k:dict(expected=k,actual=k) for k in ('positive','negative','changed')})
            return dict(binding=j['binding'],reject='INVALID_ARTIFACT' if j['files'] else 'MISSING_ARTIFACT')
        with patch.object(verification,'run',run):t['proof']=verification.verify(p,t,b'local')
        self.assertEqual(t['proof']['reason'],'EQUIVALENT_REJECTED')
        self.assertRaises(ValueError,E.approve,p,t,t['seal'])

class Restart(unittest.TestCase):
    def test_restart_does_not_repeat_unknown(self):
        for action,flag in [('create','creating'),('assign','sent')]:
            for stage in ['preparing','unknown','confirmed']:
                x=dict(key='id',job=dict(id='a'),issue='',**{flag:True})
                p=dict(tasks=[dict(remote=x)])
                X.journal(p,x,action,stage)
                X.interrupted(p)
                self.assertEqual(bool(x.get(flag)),stage!='preparing')
                self.assertEqual(p['externalWrites'][action+'.id']['state'],'unsent' if stage=='preparing' else stage)
    def test_unknown_not_downgraded(self):
        x=dict(key='id',job=dict(id='a'),issue='')
        p={}
        for stage in ['unknown','preparing','unsent']:X.journal(p,x,'create',stage)
        self.assertEqual(p['externalWrites']['create.id']['state'],'unknown')
