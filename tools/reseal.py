"""Rebuild the runtime manifest only after reviewing every changed file."""
import hashlib,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'ACP-Studio'
sys.path.insert(0,str(root))
import verify_package as release

def rebuild():
    if sys.argv[1:]!=['--reviewed']:
        raise SystemExit('Review changes and use --reviewed to rebuild SHA256SUMS')
    paths=sorted(release.ALLOW)
    manifest=root/'SHA256SUMS'
    if manifest.is_symlink():raise ValueError('unexpected manifest link')
    for path in root.rglob('*'):
        if path.is_symlink():raise ValueError('unexpected symlink')
    data={name:(root/name).read_bytes() for name in paths}
    raw=''.join(hashlib.sha256(data[name]).hexdigest()+'  '+name+'\n' for name in paths).encode()
    release.validate_files(dict(data,SHA256SUMS=raw))
    old=manifest.read_bytes()
    if old!=raw:
        manifest.write_bytes(raw)
    try:release.collect(root)
    except Exception:
        if old!=raw:manifest.write_bytes(old)
        raise
    print('Verified',len(paths),'source entries')
if __name__=='__main__':rebuild()
