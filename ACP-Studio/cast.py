"""Project owner's offline roster tool. Only presentation fields can be written."""
import argparse
import json
import os
import tempfile
from pathlib import Path
from adapters.project import Profile, outside
from adapters import studio
from office.office import validate, parse
from src.build import need
from src.engine import plan


def prepare(path, apply=False):
    path=Path(path).absolute()
    need(not path.is_symlink(),'请直接选择包外的配置文件')
    path=outside(path)
    need(path.is_file() and path.stat().st_size<=1048576,'需要不超过 1 MiB 的项目或办公室配置')
    original=path.read_bytes()
    data=parse(original)
    if 'agents' in data:
        cfg=validate(data)
        rows={r['id']:r for r in data['agents']}
    else:
        profile=Profile(path)
        cfg=studio.config(plan(profile.spec),profile.office)
        rows=data.setdefault('office',{}).setdefault('seats',{})
    changes=[]
    for m in cfg['agents']:
        seat=rows.setdefault(m['id'],{})
        if seat.get('avatar')!=m['avatar']:
            changes.append(m['id'])
            seat['avatar']=m['avatar']
    if apply and changes:
        encoded=(json.dumps(data,ensure_ascii=False,indent=2,allow_nan=False)+'\n').encode()
        need(len(encoded)<=1048576,'保存后超过配置大小上限')
        with tempfile.TemporaryDirectory(dir=path.parent) as folder:
            copy=Path(folder)/path.name
            copy.write_bytes(encoded)
            if 'agents' in data:validate(parse(encoded))
            else:need(Profile(copy).identity==profile.identity,'项目定义发生变化')
            need(not path.is_symlink() and path.read_bytes()==original,'配置刚刚有更新，请重新预览')
            os.replace(copy,path)
    return dict(seats={m['id']:m['avatar'] for m in cfg['agents']},changes=changes,saved=bool(apply and changes))


if __name__=='__main__':
    cli=argparse.ArgumentParser(description='预览主控的形象分配。指定 --apply 才会保存。')
    cli.add_argument('config',type=Path)
    cli.add_argument('--apply',action='store_true')
    args=cli.parse_args()
    try:print(json.dumps(prepare(args.config,args.apply),ensure_ascii=False,indent=2))
    except (OSError,ValueError,KeyError,TypeError) as exc:cli.error(str(exc))
