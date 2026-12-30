"""Isolated fixtures, mock transports, and an independently enumerated allocation oracle."""
import copy,json,random,sqlite3,tempfile,time,unittest
from pathlib import Path
from itertools import product
from types import SimpleNamespace
from unittest.mock import patch
from adapters import discovery as I,controller as K
from examples import ollama_broker as B
from src import dispatch as D,engine as E
from tests import form

def route(k,lane=None,**scores):
    return dict(id=k,model='demo-'+k,lane=lane or k,skills=scores or {'text':3},source='test:sample')

def fixture(n=2):
    ids='abcdefgh'[:n]
    p=E.plan(dict(name='临时',goal='合并',mode='custom',parallel=2,accept='有序',avoid='乱序',
        tasks=[dict(id=k,name=k,task='分组'+k) for k in ids]))
    rows=[route('u'),route('v'),route('w')]
    pool=dict(schema=1,key='unit',routes=rows,tasks={k:dict(allow=['u','v','w'],skills=['text']) for k in ids})
    E.C.freeze(p,form(p),E.now())
    p['runner']='runner'
    p['dispatch']=D.authorization(p,pool,'runner')
    return p,pool

class Discovery(unittest.TestCase):
    def setUp(self):
        box=tempfile.TemporaryDirectory()
        self.addCleanup(box.cleanup)
        self.base=Path(box.name).resolve()

    def test_metadata_only(self):
        path=self.base/'.cc-switch/cc-switch.db'
        path.parent.mkdir()
        db=sqlite3.connect(path)
        db.execute('create table providers(app_type text,settings_config text,is_current int,meta text)')
        config=dict(env=dict(ANTHROPIC_MODEL='local:7b',ANTHROPIC_AUTH_TOKEN='do-not-share',OTHER_MODEL='ignored'),
            modelCatalog=dict(models=[dict(model='test[1m]')]),config='model = "tiny"\nkey = "do-not-share"')
        db.execute('insert into providers values(?,?,?,?)',('claude',json.dumps(config),1,'{"stackModels":["large"]}'))
        db.execute('create table proxy_request_logs(app_type,model,data_source,status_code,output_tokens,created_at)')
        for status,tokens,age in [(200,1,5),(500,1,0),(200,0,0),(200,1,90000)]:
            db.execute('insert into proxy_request_logs values(?,?,?,?,?,?)',('app','local','proxy',status,tokens,int(time.time())-age))
        db.commit();db.close()
        before=path.read_bytes()
        result=I.discover(self.base,False)
        self.assertEqual(result['verified'],[])
        self.assertEqual(result['ccSwitch']['routes'][0]['models'],['large','local:7b','test[1m]','tiny'])
        self.assertEqual(result['ccSwitch']['recent'][0]['count'],1)
        self.assertNotIn('do-not-share',json.dumps(result))
        self.assertEqual(before,path.read_bytes())

    def test_missing_and_malformed(self):
        f=self.base/'new'
        self.assertEqual(I.switch(f)['status'],'absent')
        f.write_bytes(b'broken')
        self.assertEqual(I.switch(f)['status'],'unknown')
        for val in ('https://host/path','sk-'+'x'*30,'x\ny','../../x','key@user'):
            self.assertFalse(I.label(val))

    @patch('http.client.HTTPConnection')
    def test_listing_not_a_proof(self,c):
        r=c.return_value.getresponse.return_value
        r.status=200;r.read.return_value=b'{"models":[{"name":"tiny:7b"},{"name":"bad token"}]}'
        self.assertEqual(I.local('ollama',11434,'/api/tags')['models'],['tiny:7b'])
        r.status=302
        self.assertFalse(I.local('ollama',11434,'/api/tags')['models'])

    @patch('http.client.HTTPConnection')
    def test_broker_checks_model_response(self,c):
        r=c.return_value.getresponse.return_value
        r.status=200
        req=dict(kind='acp.probe.v1',nonce='abcd',route='a',model='demo:7b')
        def reply(model='demo:7b',answer='abcd'):
            r.read.return_value=json.dumps(dict(model=model,done=True,message={'content':json.dumps(dict(answer=answer))})).encode()
        with self.assertRaises(ValueError):B.main(dict(req,model='remote-cloud'))
        c.assert_not_called()
        reply('changed')
        with self.assertRaises(ValueError):B.main(req)
        reply(answer='old')
        with self.assertRaises(ValueError):B.main(req)
        reply()
        with patch('builtins.print') as send:
            B.main(req)
            self.assertEqual(json.loads(send.call_args.args[0])['answer'],'abcd')
        self.assertEqual(c.return_value.request.call_args.args[:2],('POST','/api/chat'))

    def test_preflight_exact_authorization(self):
        f=self.base/'candidates';runner=self.base/'host.py'
        f.write_text('[{"id":"r","model":"demo"}]')
        runner.write_text('import json,sys\nj=json.load(sys.stdin)\nprint(json.dumps(dict(j,answer=j["nonce"])))')
        result=K.survey(f,runner,None)
        self.assertFalse(result['results'])
        self.assertTrue(K.survey(f,runner,result['ticket'])['results'][0]['ok'])
        runner.write_text('raise SystemExit(1)')
        with self.assertRaises(ValueError):K.survey(f,runner,result['ticket'])

class Planning(unittest.TestCase):
    def test_fail_closed(self):
        p,pool=fixture()
        D.validate(pool,'unit','ab')
        for change in (dict(refreshBudget=True),dict(refreshBudget=33),dict(key='else'),dict(token='x'),dict(reviewer='u')):
            with self.assertRaises(ValueError):D.validate(dict(pool,**change),'unit','ab')
        for change in (dict(skills={'text':0}),dict(source='test:'),dict(source='https://host/?key=x'),dict(model='../key')):
            rows=copy.deepcopy(pool['routes'])
            rows[0].update(change)
            with self.assertRaises(ValueError):D.validate(dict(pool,routes=rows),'unit','ab')

    def test_brute_force(self):
        rng=random.Random(4612)
        for _ in range(100):
            p,pool=fixture(8)
            tasks=p['tasks']
            for t in tasks:
                t['owner']=rng.choice('abcdef')
                t['resource']=rng.choice('abcd')
                rule=pool['tasks'][t['id']]
                rule.update(priority=rng.randrange(10),allow=rng.sample(list('uvw'),rng.randrange(1,4)))
            for r in pool['routes']:
                r.update(skills=dict(text=rng.randrange(1,6)),lane=rng.choice('XYZ'))
            E.C.invalidate(p,[t['id'] for t in tasks])
            E.C.freeze(p,form(p),E.now())
            p['dispatch']=D.authorization(p,pool,'runner')
            live=set(rng.sample(list('uvw'),rng.randrange(4)))
            edges=[(i,j) for i,t in enumerate(tasks) for j,r in enumerate(pool['routes'])
                   if r['id'] in live and r['id'] in pool['tasks'][t['id']]['allow']]
            def score(group):
                return (len(group),sum(pool['tasks'][tasks[i]['id']]['priority'] for i,j in group),
                        sum(pool['routes'][j]['skills']['text'] for i,j in group))
            best=(0,0,0)
            for a,b in product([None]+edges,repeat=2):
                if a and b:
                    left,right=tasks[a[0]],tasks[b[0]]
                    if any(left[k]==right[k] for k in ('id','owner','resource')):continue
                    if pool['routes'][a[1]]['lane']==pool['routes'][b[1]]['lane']:continue
                best=max(best,score([v for v in (a,b) if v]))
            picks=D.choose(p,pool,'runner',live)['picks']
            got=[('abcdefgh'.index(r['task']),'uvw'.index(r['route'])) for r in picks]
            self.assertEqual(score(got),best)
            self.assertTrue(all(pair in edges for pair in got))

    def test_stale_and_unrelated(self):
        p,pool=fixture()
        p['tasks'][0]['task']='改方向'
        picks=D.choose(p,pool,'runner',{'u','v'})['picks']
        self.assertEqual([r['task'] for r in picks],['b'])
        p['version']+=1
        self.assertFalse(D.choose(p,pool,'runner',{'u','v'})['picks'])

    def test_refresh_on_demand_and_budget(self):
        p,pool=fixture()
        c=K.Controller.__new__(K.Controller)
        c.lock=K.threading.RLock();c.review=None;c.active=True;c.stopped=False
        c.generation=1;c.event=K.threading.Event();c.budget=1;c.votes={}
        c.pid=p['id'];c.tag='pool';c.pool=pool;c.routes={r['id']:r for r in pool['routes']}
        c.app=SimpleNamespace(runner_id='runner',runner=b'')
        c.proofs={k:dict(ok=True,at=E.now(),tick=time.monotonic()-901) for k in c.routes}
        self.assertFalse(c.live())
        with patch.object(K,'challenge',return_value=({'nonce':'sample'},True,E.now())) as call:
            c.renew(dict(p,phase='paused'));call.assert_not_called()
            c.renew(p);c.renew(p)
            self.assertEqual((len(c.live()),c.budget,call.call_count),(1,0,1))
            for item in c.proofs.values():item['at']=E.now()-900001
            self.assertFalse(c.live())

    def test_model_cannot_override_rules(self):
        p,pool=fixture()
        t=p['tasks'][0];t['checks']=[dict(file='a/row.json',keys=['n'],type='integer',equals=12)]
        p['baseline']['specs']['a']=E.spec(p,t)
        job=E.claim(p,t)
        E.receive(p,t,job,{'a/row.json':'{"n":120}'},'模型表示通过')
        t['direction']=dict(verdict='allow')
        with self.assertRaises(ValueError):E.approve(p,t,t['seal'],None,None)
        self.assertNotEqual(t['state'],'ACCEPTED')
