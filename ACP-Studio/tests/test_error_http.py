"""Contract checks on the running app, separate from either implementation."""
from contextlib import closing
import http.client, json
from types import SimpleNamespace
from threading import Thread
import unittest
import acp

class ErrorHTTP(unittest.TestCase):
    def setUp(self):
        version, build, hashes=acp.release()
        server=acp.ThreadingHTTPServer(('127.0.0.1',0),acp.Handler)
        server.studio=SimpleNamespace(version=version,build=build,web_hashes=hashes,owner='test-only',observer_only=True)
        self.port=server.server_port
        Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

    def call(self,method,path,headers,status):
        with closing(http.client.HTTPConnection('127.0.0.1',self.port,timeout=6)) as conn:
            conn.request(method,path,b'{}' if method=='POST' else None,headers)
            response=conn.getresponse()
            self.assertEqual(response.status,status)
            return response.getheader('Content-Type'),response.read()

    def test_translation_preserves_http_status_and_existing_clients(self):
        for method,path,headers,status,code in [
            ('GET','/api/projects',{},401,'SESSION_REQUIRED'),
            ('POST','/command',{},409,'READ_ONLY'),
            ('POST','/pair',{'X-ACP-Build':'0'*64},409,'STALE_BUILD'),
        ]:
            for locale in ('en','zh-CN','es'):
                mime,raw=self.call(method,path,dict(headers,**{'X-ACP-Language':locale}),status)
                data=json.loads(raw)
                self.assertEqual(data['code'],code)
                self.assertEqual(data['params'],{})
                self.assertEqual(data['error'].isascii(),locale=='en')
                self.assertNotIn('test-only',data['error'])
        mime,raw=self.call('GET','/errors.mjs',{},200)
        self.assertIn('javascript',mime)
        self.assertEqual(raw,(acp.ROOT/'web/errors.mjs').read_bytes())
