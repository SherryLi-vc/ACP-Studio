"""Compare a complete release, its ZIP and a loopback server without pairing to the owner's browser."""
from pathlib import Path
import hashlib,http.client,json,zipfile,argparse

def sha(raw):return hashlib.sha256(raw).hexdigest()
def require(ok,label):
    if not ok:raise ValueError(label)

def run(root,archive,port=None):
    version=(root/'VERSION').read_text().strip()
    manifest=(root/'SHA256SUMS').read_bytes()
    expected={k:h for h,k in (line.split('  ',1) for line in manifest.decode().splitlines())}
    expected['SHA256SUMS']=sha(manifest)
    with zipfile.ZipFile(archive) as z:
        require(len(expected)==len(z.infolist()),'zip file count')
        require({n for n in z.namelist()}=={'ACP-Studio/'+n for n in expected},'archive membership')
        for k,d in expected.items():
            require(sha((root/k).read_bytes())==d==sha(z.read('ACP-Studio/'+k)),k)
    report=dict(version=version,build=sha(manifest),archive=sha(archive.read_bytes()),files=len(expected))
    if port:
        def request(path):
            c=http.client.HTTPConnection('127.0.0.1',port,timeout=5)
            try:
                c.request('GET',path)
                res=c.getresponse()
                require(res.status==200 and res.getheader('X-ACP-Build')==report['build']
                        and res.getheader('X-ACP-Version')==version,'response '+path)
                return res.read()
            finally:c.close()
        info=json.loads(request('/api/version'))
        require(info==dict(version=version,build=sha(manifest)),'service mismatch')
        urls={'/':'web/index.html','/ui.js':'web/ui.js','/ui.css':'web/ui.css','/icons.js':'web/icons.js','/skins.js':'web/skins.js','/dispatch.js':'web/dispatch.js'}
        urls.update({'/'+f:'web/'+f for f in ('coordination.js','workspace.js','errors.mjs','quest.mjs')})
        urls.update({'/room/'+name:'office/public/'+name for name in ('i18n.js','index.html','app.js','identity.js','marks.js','scene.js','models.js','hero.js','layout.js','paper.js','style.css','fixtures.js','floorplan.js','placement.js','skin.js','skin-model.js','import-skin.js','art.js','spaces.js','atmosphere.js','court.js','village.js','stick.js','visit.js')})
        for url,name in urls.items():
            raw=request(url)
            require(sha(raw)==expected[name],name)
            if url=='/':require(('<title>ACP Studio '+version+' · ').encode() in raw,'title')
        report.update(port=port,identicalAssets=len(urls))
    print(json.dumps(dict(report,verified=True),indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('root',type=Path)
    p.add_argument('archive',type=Path)
    p.add_argument('--port',type=int)
    args=p.parse_args()
    run(args.root,args.archive,args.port)
