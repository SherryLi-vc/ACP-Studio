"""Real local project/worker HTTP lifecycle, no external accounts or paid models."""
import http.client
import json
import threading
import unittest
from unittest.mock import patch

import acp
import agent
from tests import test_studio


class Quest(unittest.TestCase):
    def setUp(self):
        c=self.case=test_studio.Check()
        self.addCleanup(c.doCleanups)
        c.setUp()
        srv=acp.ThreadingHTTPServer(('127.0.0.1',0),acp.Handler)
        srv.studio=c.app
        threading.Thread(target=srv.serve_forever,daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        self.port=srv.server_port
        self.token=c.app.pair()['session']

    def get(self,path=None,token=True,expected=200):
        conn=http.client.HTTPConnection('127.0.0.1',self.port,timeout=5)
        try:
            conn.request('GET',path or '/api/quest?project='+self.case.pid,
                         headers={'X-ACP':self.token if token else ''})
            response=conn.getresponse()
            raw=response.read()
            self.assertEqual(response.status,expected,raw[:120])
            if path=='/quest.mjs':
                self.assertIn('text/javascript',response.getheader('Content-Type'))
                return raw
            return json.loads(raw)
        finally:conn.close()

    def test_read_only_worker_and_expiry(self):
        self.get(token=False,expected=401)
        self.assertIn(b'openQuest',self.get('/quest.mjs'))
        c=self.case
        card=dict(c.op('grant',id='logic'),port=self.port)
        agent.invoke(card,c.root,['pull'])
        agent.invoke(card,c.root,['pulse','Atlas'],skills=['code'],mcp=['GitHub'])
        before=c.p()
        def worker():return next(a for a in self.get()['agents'] if a['id']=='logic')
        row=worker()
        self.assertEqual((row['state'],row['model'],row['skills'],row['mcp']),
                         ('running','Atlas',['code'],['GitHub']))
        self.assertNotIn(before['tasks'][0]['lease']['token'],json.dumps(self.get()))
        self.assertEqual(before,c.p())
        with patch('adapters.studio.now',return_value=before['tasks'][0]['lease']['at']+13000):
            self.assertFalse(worker().get('skills'))
        agent.invoke(card,c.root,['pulse'])
        self.assertFalse(worker().get('mcp'))
        with self.assertRaises(ValueError):
            agent.invoke(card,c.root,['pulse'],mcp=['https://private.test'])
        with self.assertRaises(ValueError):
            agent.invoke(card,c.root,['pulse'],skills=['sk-'+'x'*20])
        self.assertEqual(self.get()['lead'],'lead')
        self.assertEqual(self.get()['tasks'][1]['deps'],['logic'])

    def test_review_and_rework(self):
        c=self.case
        for key in ('logic','docs','ui'):
            c.give(key)
            self.assertFalse(self.get()['candidate'])
            c.approve(key)
        data=self.get()
        self.assertEqual(data['phase'],'review')
        self.assertTrue(data['candidate'])
        self.assertTrue(all(t['state']=='ACCEPTED' for t in data['tasks']))
        c.op('return',id='logic',seal=c.p()['tasks'][0]['seal'],reason='处理空白')
        data=self.get()
        self.assertFalse(data['candidate'])
        self.assertNotEqual(data['tasks'][0]['state'],'ACCEPTED')
        self.assertNotEqual(data['tasks'][1]['state'],'ACCEPTED')
