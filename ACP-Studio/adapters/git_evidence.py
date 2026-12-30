"""Optional, read-only Git evidence. Git is only needed on the integrating host."""
import argparse, hashlib, io, json, re, subprocess, sys, zipfile
from pathlib import Path

def check(repo,base,rev,bundle,expected):
    from audit import verify_bytes
    raw=bundle.read_bytes()
    result=verify_bytes(raw,expected)
    if not all(re.fullmatch('[a-f0-9]{40}|[a-f0-9]{64}',v) for v in (base,rev)):
        raise ValueError('请提供完整 Git 提交号')
    def git(*args):
        return subprocess.run(['git','-C',str(repo.resolve()),*args],check=True,
                              stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=30).stdout
    git('merge-base','--is-ancestor',base,rev)
    head=git('rev-parse','--verify','HEAD').decode().strip()
    git('merge-base','--is-ancestor',rev,head)
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        leaves={n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if not n.startswith('_acp/')}
    for name,h in leaves.items():
        for commit in {rev,head}:
            mode=git('ls-tree','-z',commit,'--',name).split(b' ',1)[0]
            if mode not in (b'100644',b'100755') or hashlib.sha256(git('cat-file','blob',commit+':'+name)).hexdigest()!=h:
                raise ValueError('集成文件不一致')
    if git('rev-parse','--verify','HEAD').decode().strip()!=head:
        raise ValueError('核对期间仓库已变化')
    return dict(candidate=expected,project=result['project'],base=base,integrated=rev,head=head,matched=len(leaves))

if __name__=='__main__':
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    cli=argparse.ArgumentParser(description='核对候选文件是否按原路径进入指定 Git 提交，且仍存在于 HEAD')
    cli.add_argument('repo',type=Path)
    cli.add_argument('base')
    cli.add_argument('rev')
    cli.add_argument('bundle',type=Path)
    cli.add_argument('expected')
    try:print(json.dumps(check(**vars(cli.parse_args()))))
    except (ValueError,KeyError,TypeError,subprocess.SubprocessError,OSError,zipfile.BadZipFile):
        raise SystemExit('无法证明指定基线和候选已正确集成')
