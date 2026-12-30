"""SQLite online backup and read-only recovery rehearsal, never overwriting any file."""
import argparse,json,os,sqlite3
from pathlib import Path
import supervise

def inspect(path):
    with_reader=sqlite3.connect(Path(path).resolve().as_uri()+'?mode=ro',uri=True)
    try:
        if with_reader.execute('PRAGMA integrity_check').fetchall()!=[('ok',)]:raise ValueError('SQLite 完整性检查失败')
        projects=[row[0] for row in with_reader.execute('SELECT id FROM projects')]
        if set(projects)!={r[0] for r in with_reader.execute('SELECT DISTINCT id FROM ledger')}:
            raise ValueError('项目与历史索引不符')
    finally:with_reader.close()
    stats=dict(projects=len(projects),revisions=0,artifacts=0,bytes=Path(path).stat().st_size)
    for pid in projects:
        report=supervise.check(path,pid)
        if report['storageIssues']:raise ValueError('存档核对失败 '+pid)
        for k in ('revisions','artifacts'):stats[k]+=report[k]
    return stats

def backup(source,dest):
    source=Path(source).resolve()
    dest=Path(dest)
    if dest.resolve().is_relative_to(Path(__file__).resolve().parent):
        raise ValueError('备份请放在软件包外')
    src=sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)
    try:
        with dest.open('xb'):pass
        target=sqlite3.connect(dest)
        try:src.backup(target)
        finally:target.close()
    finally:src.close()
    return inspect(dest)

if __name__=='__main__':
    if os.name!='nt':os.umask(0o077)
    cli=argparse.ArgumentParser(description='校验数据库或生成一份已核查的备份')
    cli.add_argument('database',type=Path)
    cli.add_argument('--backup',type=Path)
    args=cli.parse_args()
    print(json.dumps(backup(args.database,args.backup) if args.backup else inspect(args.database)))
