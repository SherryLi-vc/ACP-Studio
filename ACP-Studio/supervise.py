"""Second implementation of read-only checks. Independent of the scheduler's Python modules."""
import argparse, hashlib, json, sqlite3, time, zlib
from pathlib import Path

def fingerprint(x):
    return hashlib.sha256(json.dumps(x,ensure_ascii=False,allow_nan=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def validate(p,approved=''):
    issues=[];observed=0
    if approved and approved!=p['goal']:issues.append('当前目标与独立原文不符')
    rows={t['id']:t for t in p['tasks']}
    if len(rows)!=len(p['tasks']) or not rows:issues.append('任务编号异常')
    if len({t['scope'].casefold() for t in rows.values()})!=len(rows):issues.append('工作范围重叠')
    if p['total']!=sum(t['attempts'] for t in rows.values()) or p['total']>p['cap']:issues.append('执行预算不符')
    complete=set()
    while True:
        nxt={k for k,t in rows.items() if set(t['deps'])<=complete}
        if nxt<=complete:break
        complete.update(nxt)
    if len(complete)!=len(rows):issues.append('依赖缺失或成环')
    openings={o['id']:o for o in p.get('openings',[])}
    problems={o['id']:o for o in p.get('issues',[])}
    if len(problems)!=len(p.get('issues',[])) or problems.keys()!=openings.keys():issues.append('返修清单不完整')
    for key,o in openings.items():
        issue=problems.get(key,{})
        if any(issue.get(n)!=v for n,v in o.items() if n!='state'):issues.append('返修原始记录不符')
        if issue.get('state')=='SUPERSEDED':
            if not issue.get('evidence') or issue.get('closedVersion',0)<=o['version']:issues.append('替代决定不完整')
        elif issue.get('state')!='CLOSED':issues.append('未结问题 '+key)
        elif not issue.get('evidence') or issue.get('new')==o['previous']:issues.append('复验证据不符')
    for k,t in rows.items():
        row=t.get('result');lease=t['lease'] or t.get('remote')
        def add(s):issues.append(t['name']+' · '+s)
        if p.get('dispatch') and (lease or row):
            d=(lease or row.get('process') or {}).get('dispatch') or {}
            a=p['dispatch']
            if (d.get('pool')!=a['pool'] or d.get('task')!=k or d.get('turn')!=t['turn'] or
                d.get('spec')!=a['pins'].get(k) or d.get('spec')!=(lease or row)['spec']):add('调度依据不符')
            if lease and any(other is not t and any((slot or {}).get('dispatch',{}).get('lane')==d.get('lane')
                for slot in (other['lease'],other.get('stop'))) for other in rows.values()):add('模型通道重复占用')
        if p.get('assurance'):
            if row or lease:
                if not t.get('criteria') or (p.get('baseline') or {}).get('specs',{}).get(k)!=(row or lease).get('spec'):add('任务书与执行依据不符')
                if row and row.get('owner')!=t['owner']:add('执行人记录不符')
            if lease and any(other is not t and (
                other.get('lease') and other['owner']==t['owner'] or (other.get('stop') or {}).get('owner')==t['owner']
            ) for other in rows.values()):add('执行人被重复调度')
            if not (t.get('criteria') or {}).get('requirements') and not t['probe'] and not any({'equals','source','decision'}.intersection(r) for r in t['checks']):
                if t.get('criteria') and p['assurance']!='review':add('缺少实质比对条件')
                if t['state']=='ACCEPTED':
                    note=t.get('observation') or {}
                    if note.get('seal')!=t['seal'] or not note.get('positive') or not note.get('negative') or note['negative']==note['positive']:add('缺少人工正反例核对')
        if t['attempts']>3 or t['attempts']!=t['turn']:add('执行代次异常')
        if bool(lease)!=(t['state'] in ('RUNNING','CLAIMED')):add('租约状态冲突')
        if lease and (p['phase']!='active' or (t['lease'] and lease['until']<=time.time()*1000)):add('存在无效租约')
        if t['state']=='BLOCKED':add('需核实旧进程及重试条件')
        if t['state']=='READY' and t['attempts']>=3:add('达到上限，停止重派')
        if t['state']=='SUBMITTED':add('待核对交付')
        if bool(row)!=(t['state'] in ('SUBMITTED','ACCEPTED')):add('缺交付或状态不一致')
        f=t.get('fix')
        if f:
            if f.get('state')!='CLOSED':add('返修尚未关闭')
            elif (not row or t['state']!='ACCEPTED' or f.get('turn')!=t['turn'] or
                  not (f.get('evidence') or '').strip() or f.get('previous')!=t['previous'] or
                  f.get('new')!=row.get('hash') or f.get('new')==f.get('previous')):
                add('返修关闭证据不一致')
        if t.get('stop') and t['state']!='BLOCKED':add('旧进程仍未解除')
        if p.get('backend'):
            if p.get('runner') or p.get('grants') or p.get('dispatch') or t['lease']:add('执行归属冲突')
            if row:
                proof=row.get('external') or {}
                if (not proof or proof.get('binding')!=fingerprint({n:v for n,v in proof.items() if n!='binding'})
                    or proof.get('output')!=fingerprint(row['files'])):add('外部回执不符')
        if not row and not lease:continue
        if p.get('schema')==2:
            ancestors={k}
            for _ in rows:ancestors.update(d for x in list(ancestors) if x in rows for d in rows[x]['deps'])
            ds={key:d for key,d in p['decisions'].items() if ancestors.intersection(d['readers'])}
            ctx=fingerprint([p['id'],p['version'],k,ds])
            if any(d.get('dispute') for d in ds.values()) or (row or lease).get('context')!=ctx:add('约定不符')
            if row:
                if p.get('protocol') and t['state']=='ACCEPTED':
                    try:
                        from audit import obligations,external,check_rules
                        item={'targets':[],'requiredFiles':[],'inspectionReason':'',**t}
                        read=row['files'].__getitem__
                        obligations(p,item,row,ds,read)
                        # Source comparisons can read only declared upstream inputs.
                        def read_input(path):
                            for parent in [k,*t['deps']]:
                                if path in rows[parent]['result']['files']:return rows[parent]['result']['files'][path]
                            raise ValueError('缺少前置输入')
                        check_rules(item,row,ds,read_input,rows,p['protocol'])
                        if t['probe']:external(p,item,row,read_input)
                    except Exception:add('逐项要求复核失败')
                if ds and (row.get('adoption') or {}).get('context')!=ctx:add('缺少采纳回执')
                if len(row['checks'])!=len(t['checks']) or any(x['status']!='PASS' for x in row['checks']):add('业务规则未通过')
                if t['probe']:
                    proof=t.get('proof') or {}
                    if proof.get('status')!='PASS' or proof.get('binding')!=fingerprint([p['id'],k,t['seal'],p['verifier']]):add('消费验证缺失')
                if bool(row.get('process'))!=bool(p['runner']):add('执行器来源不符')
                if t['state']=='ACCEPTED':
                    closed={i for i,f in problems.items() if f['task']==k and f.get('turn')==t['turn'] and f['state']=='CLOSED'}
                    if set(row['repairs'])!=closed or any(problems[i]['new']!=row['hash'] for i in closed):add('复验清单不一致')
        obj=row or lease
        if set(obj['inputs'])!=set(t['deps']):add('前置清单不符')
        for d,h in obj['inputs'].items():
            src=rows.get(d)
            if not src or src['state']!='ACCEPTED' or (src['result'] or {}).get('hash')!=h:add('依赖未通过或已换版')
        if not row:continue
        if (p['id'],p['version'],k,t['turn'])!=(row['project'],row['version'],row['task'],row['turn']):add('归属或版本不符')
        files={n:hashlib.sha256(v.encode()).hexdigest() for n,v in row['files'].items()}
        if files!=row['paths'] or fingerprint(files)!=row['hash'] or fingerprint(row)!=t['seal']:add('文件或回执被替换')
        if fingerprint({a:b for a,b in row.items() if a!='files'})!=t['receipt']:add('收件摘要不符')
        if p['mode']=='custom' and any(not n.startswith(t['scope']+'/') for n in files):add('越出写入范围')
        if row.get('process'):
            x=row['process']
            if x.get('exit')!=0 or x.get('adapter')!=p['runner'] or not 0<x['start']<=x['stop']<=row['at']:add('执行记录不符')
            elif p.get('schema')!=2 or any(x.get(field)!=row[field] for field in ('project','version','task','turn')) or (
                {a:b for a,b in x.items() if a not in ('stop','exit')} not in p['starts']):add('执行启动轮次不符')
            else:observed+=1
    if p['candidate'] and any(t['state']!='ACCEPTED' for t in rows.values()):issues.append('候选包含未核对成果')
    if (p['phase'] in ('accepted','review','recorded'))!=bool(p['candidate']):issues.append('候选资格不一致')
    if p['phase']=='recorded':
        note=p.get('review') or {}
        if not (p.get('backend') and note.get('scope')=='observed_only' and note.get('publicationAuthorized') is False
                and note.get('candidate')==p.get('candidate') and 0<note.get('asOf',0)<=note.get('at',0)
                and set(note.get('byTask',{}))==set(rows) and all(0<v<=note['asOf'] for v in note['byTask'].values())
                and 0<note.get('checkRevision',0)<p['rev'] and note.get('policy')==fingerprint(p['backend'])
                and note.get('bindings')=={t['id']:t['result']['external']['binding'] for t in p['tasks']}):
            issues.append('外部试用快照与候选或运行证据不一致')
    if p['phase']=='accepted' and p.get('protocol')==4 and p.get('backend'):issues.append('外部记录不应具有本地接收资格')
    if p['phase']=='accepted' and (p.get('review') or {}).get('candidate')!=p.get('candidate'):issues.append('试用记录与候选不一致')
    return dict(issues=issues,version=p['version'],rev=p['rev'],processes=observed,models='未取得受信供应商回执',
                independentIdentity=False,goalCompared=bool(approved),time=int(time.time()*1000))

def restore_record(c,pid,body,seen,hydrate=False):
    # Independent decoder. The producer is never imported here.
    state=json.loads(body)
    if state['id']!=pid or state.get('schema') not in (2,3):raise ValueError('项目归属或格式不符')
    if state['schema']==3:
        for task in state['tasks']:
            r=task.get('result')
            if not r:continue
            if 'files' in r or fingerprint(r['paths'])!=r['hash']:raise ValueError('制品索引异常')
            if hydrate:r['files']={}
            for filename,key in r['paths'].items():
                if hydrate or key not in seen:
                    row=c.execute('SELECT raw FROM artifacts WHERE pid=? AND hash=?',(pid,key)).fetchone()
                    if not row or hashlib.sha256(row[0]).hexdigest()!=key:raise ValueError('交付文件缺失或损坏')
                    seen.add(key)
                    if hydrate:r['files'][filename]=row[0].decode()
        state['schema']=2
    return state

def check(path,project,approved=''):
    c=sqlite3.connect(Path(path).resolve().as_uri()+'?mode=ro',uri=True)
    try:
        c.execute('BEGIN')
        current=c.execute('SELECT body,seal FROM projects WHERE id=?',(project,)).fetchone()
        if not current:raise ValueError('未找到项目')
        seen=set()
        snapshot=restore_record(c,project,current[0],seen,True)
        report=validate(snapshot,approved)
        faults=[]
        if snapshot['phase']=='recorded':
            rev=(snapshot.get('review') or {}).get('checkRevision',0)
            kinds=c.execute('SELECT kind FROM ledger WHERE id=? AND rev IN (?,?) ORDER BY rev',
                            (project,rev,rev+1)).fetchall()
            if kinds!=[('reviewCheck',),('accept',)]:faults.append('外部试用复核缺少相邻的检查点与记录')
        for t in snapshot['tasks']:
            for a in t.get('assets',[]):
                asset=c.execute('SELECT raw FROM assets WHERE pid=? AND hash=?',(project,a['sha256'])).fetchone()
                if not asset or len(asset[0])!=a['bytes'] or hashlib.sha256(asset[0]).hexdigest()!=a['sha256']:
                    faults.append('当前素材缺失或损坏')
        prev='';idx=0;opened=[];starts=[]
        for rev,h,parent,raw,kind in c.execute('SELECT rev,seal,parent,body,kind FROM ledger WHERE id=? ORDER BY rev',(project,)):
            idx+=1
            if raw.startswith(b'Z3'):
                dec=zlib.decompressobj()
                raw=dec.decompress(raw[2:],16*1024*1024)
                if not dec.eof or dec.unused_data:raise ValueError('历史压缩格式异常')
            if raw:
                record=restore_record(c,project,raw,seen)
                if record['rev']!=rev:faults.append('历史修订号不一致')
            if parent!=prev or rev!=idx or (hashlib.sha256(raw).hexdigest()!=h if raw else kind!='pulse'):
                faults.append('第 %d 版历史不连续'%rev)
            if raw and kind in ('return','started'):
                if kind=='return':
                    added=[t['fix'] for t in record['tasks'] if t.get('fix') and t['fix']['state']=='OPEN' and
                           t['fix']['fromTurn']==t['turn'] and not any(f['id']==t['fix']['id'] for f in opened)]
                    if len(added)!=1:faults.append('无法还原退回事件')
                    opened.extend(added)
                else:
                    new=[t['process'] for t in record['tasks'] if t.get('process') and 'exit' not in t['process']
                         and t['process'] not in starts]
                    if len(new)!=1:faults.append('无法还原启动事件')
                    starts.extend(new)
            prev=h
        if snapshot.get('schema')!=2:report['issues'].append('旧数据待复核')
        elif opened!=snapshot['openings'] or starts!=snapshot['starts']:faults.append('历史与返修或进程清单不符')
        if prev!=current[1] or hashlib.sha256(current[0]).hexdigest()!=prev or idx!=report['rev']:
            faults.append('现状与历史末项不一致')
        report.update(storageIssues=faults,artifacts=len(seen),revisions=idx)
        report['issues'].extend(faults)
        return report
    except (ValueError,KeyError,TypeError,sqlite3.DatabaseError,zlib.error,IndexError,AttributeError,RecursionError):
        return dict(issues=['存档损坏，需核对备份'],storageIssues=['存档完整性检查失败'],processes=0,independentIdentity=False)
    finally:c.close()
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('project');p.add_argument('--data',type=Path,default=Path.home()/'.acp-studio-2.8.3')
    p.add_argument('--profile',type=Path,help='启动时使用的包外项目配置路径')
    p.add_argument('--goal',type=Path,help='独立保存的目标原文，UTF-8 格式')
    a=p.parse_args()
    if a.profile:
        key=json.loads(a.profile.read_bytes())['key']
        a.data=a.data/'profiles'/fingerprint([str(a.profile.resolve()),key])[:32]
    report=check(a.data/'studio.sqlite',a.project,a.goal.read_text(encoding='utf-8').strip() if a.goal else '')
    print(json.dumps(report,ensure_ascii=False,indent=2))
    raise SystemExit(1 if report['issues'] else 0)
