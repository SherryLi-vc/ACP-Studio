"""Offline negative controls. All identities and responses here are local test fixtures."""
import unittest
from copy import deepcopy
from src import engine as E,external as X
from adapters import studio
from integrations.paperclip.client import Api,parse
from integrations.paperclip.driver import Driver

class ExternalTests(unittest.TestCase):
    def setUp(self):
        tasks=[dict(id=k,name=k,task='生成'+k,deps=['a'] if k=='c' else [],
                    checks=[dict(type='text',file=k+'/v.txt',equals='ok')]) for k in 'abc']
        for task in tasks:task['targets']=[dict(id='output',basis='文本为 ok',rule=task['checks'][0])]
        self.p=p=E.plan(dict(mode='custom',name='检查',goal='验证',accept='正确',avoid='错误',
                            tasks=tasks,assurance='strict',parallel=2))
        pool=dict(schema=1,key='demo',routes=[dict(id=k,model='test',lane='one',skills={'write':3},
                  source='test:write') for k in 'uv'],tasks={k:dict(skills=['write'],allow=['u','v']) for k in 'abc'})
        self.policy=dict(schema=1,pool=pool,endpoint='fixture',actors={'u':'agent1','v':'agent2'})
        X.bind(p,self.policy,'demo')
        E.C.freeze(p,dict(approved=True,ticket=E.C.ticket(p),
            criteria={k:dict(positive='ok',negative='bad',expectations=[dict(id='output',kind='value',rule=dict(type='text',file=k+'/v.txt',equals='ok'))]) for k in 'abc'}),E.now())
        self.t=p['tasks'][0]
    def start(self):
        k=X.reserve(self.p,'a','u',{'u','v'})
        x=self.t['remote']
        X.observe(self.p,self.t,k,dict(issue='issue',phase='已建单'))
        x['sent']=True
        self.key=k
        self.receipt=dict(chain=['run'],issue='issue',run='run',assigned=True,phase='已收件',success=True,actor='agent1',
            receipt='receipt',delivery=dict(ack=dict(context=x['context'],turn=1,versions={}),issue='issue',run='run',context=x['context'],key=k,
            files={'a/v.txt':'ok'},test='checked'))
    def submit(self):X.observe(self.p,self.t,self.key,self.receipt)
    def test_binding(self):
        self.assertRaises(ValueError,X.bind,self.p,dict(self.policy,endpoint='elsewhere'),'demo')
        self.assertRaises(ValueError,E.claim,self.p,self.t)
        self.assertRaises(ValueError,E.grant,self.p,'a')
        self.assertRaises(ValueError,X.reserve,self.p,'a','u',set())
        self.p['assurance']='review'
        self.assertRaises(ValueError,X.bind,self.p,self.policy,'demo')
    def test_lane_and_dependency(self):
        self.start()
        self.assertIsNone(self.t['lease'])
        self.assertNotIn('token',self.t['remote']['job'])
        self.assertRaises(ValueError,X.reserve,self.p,'b','v',{'v'})
        self.submit()
        self.assertRaises(ValueError,X.reserve,self.p,'c','v',{'v'})
        self.assertEqual(self.t['state'],'SUBMITTED')
        self.assertRaises(ValueError,self.submit)
    def test_bad_output(self):
        self.start()
        self.receipt['delivery']['files']['a/v.txt']='bad'
        self.submit()
        self.assertNotEqual(self.t['result']['checks'][0]['status'],'PASS')
        self.assertTrue(X.choices(self.p,{'u'})['c'])
    def test_unauthorized_receipt(self):
        self.start()
        for key,value in [('assigned',False),('success',False),('actor','agent2'),('issue','other'),('run','other')]:
            p=deepcopy(self.p)
            self.assertRaises(ValueError,X.observe,p,p['tasks'][0],self.key,dict(self.receipt,**{key:value}))
        self.t['remote'].pop('sent')
        self.assertRaises(ValueError,self.submit)
    def test_replaced_context(self):
        self.start()
        for key in ('key','run','context','issue'):
            p=deepcopy(self.p)
            d=dict(self.receipt['delivery'],**{key:'other'})
            self.assertRaises(ValueError,X.observe,p,p['tasks'][0],self.key,dict(self.receipt,delivery=d))
        self.p['version']+=1
        self.assertRaises(ValueError,self.submit)
    def test_stop_quarantines_lane(self):
        self.start()
        E.stop(self.p,self.t)
        self.assertRaises(ValueError,self.submit)
        self.assertRaises(ValueError,X.reserve,self.p,'b','v',{'v'})
        self.assertTrue(self.t['stop']['needsEvidence'])
    def test_signal(self):
        self.start()
        self.assertFalse(studio.evidence(self.p,self.t,E.now())['claimed'])
        X.observe(self.p,self.t,self.key,dict(issue='issue',assigned=True,phase='运行',run='run',chain=['run'],running=True))
        now=self.t['remote']['at']
        self.assertEqual(studio.evidence(self.p,self.t,now)['heartbeat'],'fresh')
        self.assertEqual(studio.evidence(self.p,self.t,now+13000)['heartbeat'],'stale')
        self.assertFalse(studio.evidence(self.p,self.t,now)['providerVerified'])
        self.assertNotIn('job',studio.public(self.p)['tasks'][0]['remote'])
    def test_client(self):
        for url in ('http://remote.invalid','https://user@remote.invalid','https://remote.invalid/?key=value',
                    'https://remote.invalid/api/extra','https://remote.invalid'):
            self.assertRaises(ValueError,Api,url,local=True)
        self.assertRaises(ValueError,parse,'{"key":1,"key":2}')
        self.assertRaises(ValueError,Api,'http://127.0.0.1')
        self.assertNotIn('Authorization',Api('http://127.0.0.1',local=True).headers)
    def test_confirm(self):
        self.start();self.submit()
        r=self.t['result']
        d=Driver.__new__(Driver)
        d.inspect=lambda x:self.receipt
        d.confirm(r['external'],r)
        self.receipt['delivery']['files']={'a/v.txt':'changed'}
        self.assertRaises(ValueError,d.confirm,r['external'],r)
    def test_no_second_wake(self):
        from adapters.external import Bridge
        self.start()
        b=Bridge.__new__(Bridge)
        b.read=lambda:self.p
        b.write=lambda fn,*args:fn(self.p)
        b.driver=Driver.__new__(Driver)
        b.driver.inspect=lambda x:dict(issue='issue',assigned=False,phase='等待')
        b.driver.assign=lambda x:self.fail('repeated a possibly completed assignment')
        b.handle('a',self.t['remote'])
        self.assertFalse(self.t['remote']['dispatched'])
        self.assertIn('未重复',self.t['remote']['phase'])

    def test_receipt_requires_explicit_ack(self):
        self.start()
        for bad in (None,{},dict(context=self.t['remote']['context'],turn=1,versions={'unknown':2})):
            row=deepcopy(self.receipt)
            row['delivery']['ack']=bad
            p=deepcopy(self.p)
            self.assertRaises(ValueError,X.observe,p,p['tasks'][0],self.key,row)
    def test_fence_scope_reuse_expiry_and_control(self):
        import time
        self.start();self.submit()
        def stamp(age=0):return X.Live(self.p,{'a'},time.monotonic()-age)
        self.assertRaises(ValueError,E.approve,self.p,self.t,self.t['seal'])
        expired=stamp(31)
        self.assertRaises(ValueError,expired.consume,self.p,{'a'})
        old=stamp()
        self.p['control']+=1
        self.assertRaises(ValueError,old.consume,self.p,{'a'})
        valid=stamp()
        self.assertRaises(ValueError,valid.consume,self.p,{'b'})
        valid.consume(self.p,{'a'})
        self.assertRaises(ValueError,valid.consume,self.p,{'a'})
    def test_known_replacement_revokes_downstream(self):
        import time
        self.start();self.submit()
        E.approve(self.p,self.t,self.t['seal'],live=X.Live(self.p,{'a'},time.monotonic()))
        self.assertRaises(ValueError,X.reserve,self.p,'c','v',{'v'})
        X.reserve(self.p,'c','v',{'v'},X.Live(self.p,{'a'},time.monotonic()))
        old=self.t['seal']
        X.withdraw(self.p,'a',old)
        self.assertEqual(self.p['tasks'][2]['state'],'BLOCKED')
        self.assertTrue(self.p['tasks'][2]['stop']['needsEvidence'])
        self.assertEqual(self.p['tasks'][1]['turn'],0)
        self.assertIsNone(self.t['result'])
        self.assertRaises(ValueError,X.withdraw,self.p,'a',old)
    def test_old_run_never_revives(self):
        self.start()
        X.observe(self.p,self.t,self.key,dict(issue='issue',phase='失败',assigned=True,
                  run='run',chain=['run'],failed=True))
        self.assertRaises(ValueError,self.submit)
        self.receipt.update(run='retry',chain=['run','retry'])
        self.receipt['delivery']['run']='retry'
        self.submit()
        self.assertEqual(self.t['result']['external']['chain'],['run','retry'])

