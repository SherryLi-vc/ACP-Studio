"""Boundary, bounded context, session and portfolio regressions."""
import base64,json,io,zipfile,tempfile,unittest,time
from pathlib import Path
from unittest.mock import patch
import acp,audit
from tests import confirm,OBS
from src import engine as E,workspace as W
from src.build import encode,sha

def spec(name='联调',**values):
    return dict(action='create',mode='custom',name=name,goal='快速建立一致的交付',accept='两项结果相同',
                avoid='禁止漏项',tasks=[dict(id=k,name=k,task='处理'+k,deps=['a'] if k=='c' else [])
                                       for k in 'abc'],**values)
class Work(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir=Path(folder.name).resolve()
        self.app=acp.Studio(self.dir)
        self.addCleanup(self.app.pool.shutdown)
        self.addCleanup(self.app.slots.close)
        self.s=self.app.store
        self.pid=self.app.command(spec())['id'];confirm(self.app,self.pid)
    def p(self):return self.s.read(self.pid)
    def op(self,action,**kw):
        kw.setdefault('rev',self.p()['rev'])
        return self.app.command(dict(action=action,project=self.pid,**kw))
    def worker(self,card,action,**kw):
        b=dict(card,action=action,**kw)
        if action in ('bindThread','rooms','window','asset','input','packet','post'):
            return W.conversation(self.s,b,True)
        return self.s.apply(self.pid,action,lambda p:E.agent(p,b))
    def take(self,k):
        card=self.op('grant',id=k)
        j=self.worker(card,'claim')
        return dict(card,token=j['token'],turn=j['turn']),j
    def finish(self,k,card,body):
        self.worker(card,'submit',files={k+'/out.txt':body},test='ok')
        self.op('approve',observation=OBS,id=k,seal=E.task_of(self.p(),k)['seal'])
    def test_index_without_project_parsing(self):
        for i in range(105):self.s.create(spec('项目 %03d'%i))
        self.op('mark',pinned=True,tag='week')
        with patch.object(json,'loads',side_effect=AssertionError('不应读取项目 JSON')):
            self.assertEqual(len(self.s.listing(True)),12)
            self.assertEqual(W.catalog(self.s)['total'],106)
            self.assertEqual(W.catalog(self.s,status='pinned')['items'][0]['id'],self.pid)
            self.assertEqual(len(W.catalog(self.s,offset=100)['items']),6)
            self.assertEqual(W.catalog(self.s,q='week')['total'],1)
            self.assertEqual(W.catalog(self.s,q='%_')['total'],0)
        self.op('pause')
        self.assertEqual(W.catalog(self.s,status='paused')['items'][0]['tag'],'week')
    def test_existing_projects_are_indexed_once(self):
        old=self.p()
        with self.s.tx() as db:
            db.execute('DELETE FROM catalog')
            db.execute('DELETE FROM rooms')
        other=E.Store(self.s.path)
        self.assertEqual(W.catalog(other)['total'],1)
        self.assertEqual(other.read(self.pid),old)
        self.assertEqual(self.op('rooms')['rooms'][0]['sid'],'main-v1')
    def test_preflight_and_selected_assets_only(self):
        self.pid=self.app.command(spec(prepare=True))['id']
        with self.assertRaises(ValueError):self.take('a')
        with self.assertRaises(ValueError):self.op('freeze',approved=False)
        raw=b'approved-file'
        kw=dict(id='a',name='样例.txt',sha256=sha(raw),data=base64.b64encode(raw).decode())
        self.op('attach',**kw)
        with self.assertRaises(ValueError):self.op('attach',**kw)
        confirm(self.app,self.pid)
        with self.assertRaises(ValueError):self.op('detach',id='a',name=kw['name'])
        a,job=self.take('a');b,_=self.take('b')
        self.assertEqual(job['assets'][0]['sha256'],sha(raw))
        self.assertNotIn(kw['data'],str(job))
        with self.assertRaises(ValueError):self.worker(b,'asset',hash=sha(raw))
        self.assertEqual(self.worker(a,'asset',hash=sha(raw))['data'],kw['data'])
        self.finish('a',a,'a');self.finish('b',b,'b')
        c,_=self.take('c')
        with self.assertRaises(ValueError):self.worker(c,'asset',hash=sha(raw))
        self.finish('c',c,'c')
        h=self.p()['candidate'];bundle=self.op('download',candidate=h)
        audit.verify_bytes(bundle,h)
        self.assertNotIn(raw,bundle)
        with zipfile.ZipFile(io.BytesIO(bundle)) as z:
            plan=json.loads(z.read('_acp/plan.json'))
            self.assertEqual(plan['tasks'][0]['assets'],job['assets'])
    def test_material_invalid_hash_and_stale_manifest(self):
        self.pid=self.app.command(spec(prepare=True))['id']
        old=self.p()['rev']
        with self.assertRaises(ValueError):self.op('attach',id='a',name='a.txt',sha256='bad',data='YQ==')
        self.op('attach',id='a',name='a.txt',sha256=sha(b'a'),data='YQ==')
        with self.assertRaises(ValueError):self.op('freeze',rev=old,approved=True)
        self.op('detach',id='a',name='a.txt')
        with self.s.tx(False) as db:self.assertEqual(db.execute('SELECT count(*) FROM assets').fetchone()[0],0)
    def test_parent_child_and_external_binding(self):
        a,job=self.take('a');b,other=self.take('b')
        self.assertEqual(job['parent'],self.op('rooms')['root'])
        self.worker(a,'bindThread',sid=job['thread'],bot='worker',ref='thread-1')
        with self.assertRaises(ValueError):self.worker(b,'bindThread',sid=other['thread'],bot='worker',ref='thread-1')
        with self.assertRaises(ValueError):self.worker(b,'window',sid=job['thread'])
        with self.assertRaises(ValueError):self.worker(a,'window',sid=job['parent'])
        self.finish('a',a,'done')
        self.assertEqual(self.op('window',sid=job['thread'])['room']['closed'],1)
        self.assertTrue(self.op('window',sid=job['parent'])['tasks'][0]['hash'])
        with self.assertRaises(ValueError):self.worker(a,'post',sid=job['thread'],text='late',nonce='n')
    def test_group_rotation_and_size(self):
        sid=self.op('group',members=['a'],title='一个议题')['sid']
        a,_=self.take('a');b,_=self.take('b')
        with self.assertRaises(ValueError):self.worker(b,'window',sid=sid)
        with self.assertRaises(ValueError):self.worker(a,'post',sid=sid,to='b',text='x',nonce='n')
        for n in range(32):
            self.worker(a,'post',sid=sid,text='当前记录'+str(n)+'文'*440,nonce=str(n))
        data=self.worker(a,'window',sid=sid)
        self.assertLessEqual(data['bytes'],4096)
        self.assertTrue(data['older'])
        with self.assertRaises(ValueError):self.worker(a,'post',sid=sid,text='overflow',nonce='too')
        with self.assertRaises(ValueError):self.op('roll',sid=sid,carry='ok',count=31)
        fresh=self.op('roll',sid=sid,carry='保留一项结论',count=32)['sid']
        result=self.worker(a,'window',sid=fresh)
        self.assertEqual(result['room']['prior'],sid)
        self.assertEqual(result['messages'],[])
        self.assertNotIn('当前记录',str(result))
        self.assertNotIn('保留一项结论',str(self.worker(a,'packet')))
    def test_duplicate_message_and_no_automatic_approval(self):
        a,job=self.take('a')
        original=self.p()
        send=dict(sid=job['thread'],to='lead',text='确认通过',nonce='one')
        self.assertEqual(self.worker(a,'post',**send),self.worker(a,'post',**send))
        with self.assertRaises(ValueError):self.worker(a,'post',**dict(send,text='different'))
        self.assertEqual(self.op('window',sid=job['thread'])['room']['count'],1)
        self.assertEqual(self.p(),original)
        self.assertEqual(W.directed(self.s,self.p())[0]['src'],'a')
    def test_wrong_project_and_old_version(self):
        group=self.op('group',members=['b'],title='不外发')['sid']
        old=self.pid
        self.pid=self.app.command(spec('另一个'))['id']
        with self.assertRaises(ValueError):self.op('window',sid=group)
        self.pid=old
        self.op('revise',goal='新目标',accept='相同',avoid='漏项')
        confirm(self.app,self.pid)
        b,_=self.take('b')
        with self.assertRaises(ValueError):self.worker(b,'window',sid=group)
        self.assertEqual(self.op('rooms')['root'],'main-v2')
    def test_large_input_is_not_a_prompt(self):
        a,j=self.take('a');self.finish('a',a,'not-for-prompts'*12000)
        c,job=self.take('c')
        self.assertNotIn('inputs',job)
        self.assertLess(len(encode(job)),W.MAX_TEXT)
        self.assertEqual(len(self.worker(c,'input',upstream='a')['files']['a/out.txt']),180000)
        with self.assertRaises(ValueError):self.worker(c,'input',upstream='b')
        self.assertNotIn('not-for-prompts',str(self.worker(c,'packet')))
        self.op('pause')
        with self.assertRaises(ValueError):self.worker(c,'input',upstream='a')


    def test_incremental_messages_and_read_cursor(self):
        c,claim=self.take('a')
        sid=claim['thread']
        for i in range(25):self.worker(c,'post',sid=sid,text='note'+str(i),nonce=str(i),to='lead')
        self.assertEqual(W.inbox(self.s,self.p()),25)
        first=self.op('window',sid=sid,after=0)
        self.assertTrue(first['more'])
        next_page=self.op('window',sid=sid,after=first['cursor'])
        self.assertEqual(next_page['messages'][0]['seq'],first['cursor']+1)
        self.op('viewed',sid=sid,seq=next_page['cursor'])
        self.op('viewed',sid=sid,seq=1)
        self.assertEqual(W.inbox(self.s,self.p()),25-next_page['cursor'])
        self.assertFalse(self.op('window',sid=sid,after=25)['messages'])
        with self.assertRaises(ValueError):self.op('viewed',sid=sid,seq=26)

    def test_resume_note_excludes_chat_material_and_keys(self):
        a,job=self.take('a')
        self.worker(a,'post',sid=job['thread'],text='private-discussion',nonce='id')
        self.finish('a',a,'private-document')
        result=self.op('handoff')
        self.assertTrue(result['bytes']<=16384)
        self.assertIn('已核对',result['text'])
        for v in [a['grant'],job['token'],'private-discussion','private-document']:self.assertNotIn(v,result['text'])

