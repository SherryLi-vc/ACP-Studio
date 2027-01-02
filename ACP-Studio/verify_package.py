"""Verify an ACP release or rebuild its archive from the exact approved source files."""
import argparse, hashlib, re, zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parent
MANIFEST='SHA256SUMS'
ALLOW=set("""
integrations/paperclip/watch.py integrations/paperclip/reconcile.py tests/test_external.py tests/test_patch281.py tests/test_obligations.py
NOTICE 外部执行.md examples/paperclip_trial.py examples/sample_worker.py
LICENSE src/requirements.py src/targets.py tests/test_patch282.py tests/test_patch283.py src/external.py adapters/external.py integrations/__init__.py
integrations/paperclip/__init__.py integrations/paperclip/client.py integrations/paperclip/driver.py
integrations/paperclip/start.py integrations/paperclip/worker.py
VERSION tests/test_release.py AGENTS.md onboard.py adapters/onboarding.py tests/test_onboarding.py 验收与升级.md 项目与会话.md 协作调度.md README.md DESIGN.md cast.py Start.bat acp.py agent.py audit.py supervise.py verify_package.py 工程说明.md 接入与交付.md 项目隔离.md
adapters/__init__.py adapters/codex.py adapters/project.py tests/test_runtime.py adapters/studio.py adapters/language.py adapters/process.py adapters/v5.py
主动调度.md tests/test_dispatch.py examples/ollama_broker.py examples/office.json examples/project.json examples/observer.py
office/API.md office/COLLABORATION.md office/__init__.py office/bridge.mjs office/check_live.py
office/examples/collaboration.json office/examples/write_collaboration.py office/office.py office/package.json
office/session_view.py office/verify_collaboration.mjs
office/public/i18n.js office/public/app.js office/public/identity.js office/public/marks.js office/public/fixtures.js office/public/floorplan.js office/public/placement.js office/public/art.js office/public/collab.js office/public/demo.js office/public/hero.js
office/public/human.js office/public/rigs.js office/public/spaces.js office/public/vendor/face-template.js
office/public/vendor/MediaPipe-LICENSE
ARTWORK.md
SKIN.md
MOTION.md
acp-motion-v1.schema.json
office/public/motion.js
examples/studio-gestures.acpmotion.json
skin.mjs
acp-skin-v1.schema.json
examples/cloud-station.acpskin.json
examples/fox-post.acpskin.json
examples/brass-workshop.acpskin.json
examples/paper-archive.acpskin.json
examples/star-library.acpskin.json
office/public/skin.js
office/public/import-skin.js
office/public/skin-model.js
web/skins.js web/quest.mjs tests/test_quest.py
office/public/library.js
office/public/atmosphere.js
office/public/vendor/GLTFLoader.js
office/public/vendor/SkeletonUtils.js
office/public/weather.js
office/public/outlook.js
office/public/outlook.css
office/public/landscape.js
office/public/paper.js
office/public/illustrator.js
office/public/court.js
office/public/village.js
office/public/stick.js
office/public/art/imperial.png
office/public/art/field.png
office/public/art/sideboard.png
office/public/art/forest.png
office/public/art/desk.png
office/public/art/city.png
office/public/art/academy.png
office/public/art/lagoon.png
office/public/art/candles.glb
office/public/art/column.glb
office/public/art/daniel.glb
office/public/art/knight.glb
office/public/art/lamp.glb
office/public/art/lantern.glb
office/public/art/mage.glb
office/public/art/marcus.glb
office/public/art/mei.glb
office/public/art/palm.glb
office/public/art/pennant.glb
office/public/art/pot.glb
office/public/art/rogue.glb
office/public/art/shelf.glb
office/public/art/shibu.glb
office/public/art/shino.glb
office/public/art/sofa.glb
office/public/art/sophia.glb
office/public/art/toadstools.glb
office/public/art/topiary.glb
office/public/icon.svg office/public/index.html office/public/layout.js office/public/models.js office/public/scene.js
office/public/style.css office/public/visit.js office/public/vendor/BufferGeometryUtils.js office/public/vendor/LICENSE
office/public/vendor/RoundedBoxGeometry.js office/public/vendor/three.core.min.js office/public/vendor/three.module.min.js
maintenance.py src/contract.py src/archive.py src/workspace.py src/changes.py src/policy.py adapters/verification.py adapters/git_evidence.py
src/__init__.py src/atm_dag.py src/atm_delivery_gap.py src/atm_handoff.py src/atm_proofset.py src/build.py src/engine.py src/schedule.py
templates/__init__.py templates/site_v2.py tests/test_site_language.py templates/site.py templates/site_plan.py templates/checklist.py
tests/__init__.py tests/test_contract.py tests/test_atm_dag.py tests/test_atm_delivery_gap.py tests/test_studio.py tests/test_design.py tests/test_boundary.py tests/test_governance.py tests/test_workspace.py
web/fonts/Manrope-OFL.txt web/fonts/Manrope.ttf web/fonts/Noto-OFL.txt web/fonts/NotoSerifSC.ttf
adapters/cli_language.py tests/test_cli_language.py adapters/workspace_errors.py tests/test_workspace_errors.py
web/errors.mjs adapters/errors.py tests/test_errors.py tests/test_error_http.py
web/dispatch.js src/dispatch.py adapters/controller.py adapters/discovery.py web/icons.js web/index.html web/ui.css web/ui.js web/coordination.js web/workspace.js
""".split())|{'启动 ACP.command'}

def require(condition,message):
    if not condition:raise ValueError(message)

def version_of(data):
    version=data['VERSION'].decode('ascii').strip()
    require(re.fullmatch(r'(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}',version),'Invalid release version')
    page=data['web/index.html'].decode('utf8')
    require(page.count('<meta name="acp-version"')==1 and
            '<meta name="acp-version" content="'+version+'">' in page and
            page.count('<title>')==1 and '<title>ACP Studio '+version+' · ' in page,'Web version mismatch')
    for name in ('README.md','协作调度.md','项目与会话.md','验收与升级.md'):
        require(data[name].decode('utf8').startswith('# ACP Studio '+version+' '),'Version mismatch in '+name)
    return version

def collect(folder):
    folder=folder.resolve()
    inventory=ALLOW|{MANIFEST}
    for path in folder.rglob('*'):
        name=path.relative_to(folder).as_posix()
        require(not path.is_symlink(),'Link in release tree')
        if path.is_dir():continue
        if path.name=='.DS_Store' or (path.parent.name=='__pycache__' and path.suffix=='.pyc'):continue
        require(name in inventory and path.is_file() and path.stat().st_nlink==1,'Unlisted file or hard link in release tree')
    data={name:(folder/name).read_bytes() for name in sorted(inventory)}
    validate_files(data)
    return data

def validate_files(data):
    version_of(data)
    seen=set()
    for row in data[MANIFEST].decode('utf8').splitlines():
        value,sep,name=row.partition('  ')
        require(sep and re.fullmatch('[a-f0-9]{64}',value) and name in ALLOW and name not in seen,'Invalid manifest entry')
        require(hashlib.sha256(data[name]).hexdigest()==value,'Changed: '+name)
        seen.add(name)
    require(seen==ALLOW,'Incomplete manifest')
    return hashlib.sha256(data[MANIFEST]).hexdigest()

def runtime_release():
    # Pin the code and static files to one manifest. Unlisted project data is never served.
    data={name:(ROOT/name).read_bytes() for name in ALLOW|{MANIFEST}}
    build=validate_files(data)
    hashes={name:hashlib.sha256(raw).digest() for name,raw in data.items()
            if name.startswith(('web/','office/public/'))}
    return version_of(data),build,hashes

def mode(name):
    return 0o100755 if name.endswith('.command') else 0o100644

def verify_zip(file,data):
    with zipfile.ZipFile(file) as z:
        require(len(z.infolist())==len(data),'Unexpected archive size')
        expected={'ACP-Studio/'+name:name for name in data}
        for item in z.infolist():
            name=expected.pop(item.filename,None)
            require(name and item.external_attr>>16==mode(name),'Unexpected member, duplicate or mode')
            require(item.file_size==len(data[name]) and z.read(item)==data[name],'Archive differs from approved files')
        require(not expected,'Incomplete archive')

def package(file,data):
    require(not file.resolve().is_relative_to(ROOT),'Write the archive outside ACP Studio')
    with zipfile.ZipFile(file,'x') as z:
        for name in sorted(data):
            info=zipfile.ZipInfo('ACP-Studio/'+name,(2026,1,1,0,0,0))
            info.create_system=3
            info.external_attr=mode(name)<<16
            z.writestr(info,data[name],compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    verify_zip(file,data)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    action=parser.add_mutually_exclusive_group()
    action.add_argument('--zip',type=Path)
    action.add_argument('--pack',type=Path)
    args=parser.parse_args()
    try:
        data=collect(ROOT)
        if args.pack:package(args.pack,data)
        if args.zip:verify_zip(args.zip,data)
        print('ACP Studio',version_of(data),'· Verified',len(data),'files including the manifest.')
    except (OSError,ValueError,zipfile.BadZipFile) as err:raise SystemExit(str(err))
