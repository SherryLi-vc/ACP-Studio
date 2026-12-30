"""Independent rejection cases for an incomplete or mixed release."""
import hashlib,http.client,json,threading,unittest
from types import SimpleNamespace
import acp,verify_package as vp

class Release(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.assets=vp.collect(vp.ROOT)

    def test_ui_matches_backend_and_manifest(self):
        version,build,assets=acp.release()
        self.assertEqual(version,self.assets['VERSION'].decode().strip())
        self.assertEqual(build,hashlib.sha256(self.assets['SHA256SUMS']).hexdigest())
        for path in ('web/index.html','web/dispatch.js','office/public/identity.js','office/public/models.js'):
            self.assertEqual(assets[path],hashlib.sha256(self.assets[path]).digest())

    def test_resealed_old_title_rejected(self):
        data=self.assets.copy()
        data['web/index.html']=data['web/index.html'].replace(b'<title>ACP Studio ',b'<title>ACP Studio 0.0.0 ')
        data['SHA256SUMS']=''.join(hashlib.sha256(data[f]).hexdigest()+'  '+f+'\n' for f in sorted(vp.ALLOW)).encode()
        with self.assertRaisesRegex(ValueError,'Web version'):vp.validate_files(data)

    def test_mixed_asset_rejected(self):
        data=self.assets.copy()
        data['office/public/scene.js']+=b'// stale'
        with self.assertRaisesRegex(ValueError,'scene.js'):vp.validate_files(data)

    def test_browser_cannot_write_or_read_swapped_bundle(self):
        v,b,files=acp.release()
        app=SimpleNamespace(version=v,build=b,web_hashes=dict(files,**{'web/ui.js':b''}),owner=None)
        server=acp.ThreadingHTTPServer(('127.0.0.1',0),acp.Handler)
        server.studio=app
        threading.Thread(target=server.serve_forever,daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        for method,path,payload in [('GET','/ui.js',None),('POST','/pair',b'{}')]:
            client=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
            client.request(method,path,payload,{'X-ACP':'local','X-ACP-Build':'0'*64,'Content-Type':'application/json'})
            response=client.getresponse()
            self.assertEqual(response.status,409)
            self.assertEqual(response.getheader('X-ACP-Build'),b)
            self.assertTrue(json.loads(response.read())['error'])
            client.close()

