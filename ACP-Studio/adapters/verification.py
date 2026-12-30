"""Run only a host-pinned verifier. Candidate files are always input data."""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path
from src.build import need, sha, encode, digest
from src.policy import unique, decisions, match
from src.engine import task_of, now
from src.requirements import controls

def run(code, payload, deadline):
    with tempfile.TemporaryDirectory() as base, tempfile.TemporaryFile() as out:
        script=Path(base)/'verify.py'
        script.write_bytes(code)
        remaining=deadline-time.monotonic()
        need(remaining>0,'验证器超时')
        result=subprocess.run([sys.executable,'-IB',str(script)],cwd=base,input=encode(payload),
            stdout=out,stderr=subprocess.DEVNULL,timeout=min(30,remaining),
            env={k:os.environ[k] for k in ('PATH','LANG','SYSTEMROOT','TEMP','TMP','TMPDIR') if k in os.environ})
        need(result.returncode==0 and 0<out.tell()<=8192 and time.monotonic()<=deadline,'验证器异常')
        out.seek(0)
        reply=json.loads(out.read(),object_pairs_hook=unique)
        need(type(reply) is dict and reply.get('binding')==payload['binding'],'验证器回执与样本不匹配')
        return reply

def cases(reply):
    need(set(reply)=={'binding','cases'},'回执字段不符')
    rows=reply['cases']
    need(type(rows) is dict and set(rows)=={'positive','negative','changed'},'验收样例不完整')
    for row in rows.values():
        need(type(row) is dict and set(row)=={'expected','actual'} and
             all(type(x) is str and 0<len(x.strip())<=160 for x in row.values()),'验收结果格式不符')
    need(len({row['expected'] for row in rows.values()})==3,'样例缺少差异')
    return rows

def verify(p,t,code):
    need(t['probe'] and code and p['verifier']==sha(code),'缺少本项目原先批准的验收程序')
    need(t['state']=='SUBMITTED' and t['seal']==digest(t['result']),'该轮交付已失效')
    binding=digest([p['id'],t['id'],t['seal'],p['verifier']])
    payload=dict(binding=binding,task=t['id'],project=p['id'],turn=t['turn'],scope=t['scope'],
                 decisions=decisions(p,t),files=t['result']['files'],
                 inputs={k:task_of(p,k)['result']['files'] for k in t['deps']})
    proof=dict(binding=binding,verifier=p['verifier'],seal=t['seal'],at=now(),status='UNKNOWN',controls=[])
    deadline=time.monotonic()+60
    try:
        reply=run(code,payload,deadline)
        if set(reply)=={'binding','reject'} and reply['reject'] in ('MISSING_ARTIFACT','INVALID_ARTIFACT','STALE_INPUT'):
            proof.update(status='FAIL',reason=reply['reject'])
            return proof
        rows=cases(reply)
        proof['cases']=rows
        if any(v['actual']!=v['expected'] for v in rows.values()):
            proof.update(status='FAIL',reason='CASE_MISMATCH')
            return proof
        flat={n:v for fs in payload['inputs'].values() for n,v in fs.items()}
        for expected,files in controls(binding,t,flat):
            request=dict(payload,binding=expected['binding'])
            if expected['case']=='stale':
                request['inputs']={k:{n:files.get(n,v) for n,v in fs.items()} for k,fs in payload['inputs'].items()}
            else:request['files']=files
            if p.get('protocol')==4:
                kind,path,index=expected['case'],expected['path'],expected['index']
                if kind in ('missing','empty'):
                    need(path not in files and (kind!='empty' or not files),'缺件对照无效')
                elif kind=='equivalent':
                    combined={**flat,**files}
                    need(all(match(p,t,combined,q) for q in t['checks'] if q['file']==path),'等价对照不符合原规则')
                elif kind=='changed' and not files[path].strip():
                    need(path in t['criteria']['outputs']['required'],'未声明的文件不能用作空白对照')
                else:
                    combined={**flat,**payload['files'],**files}
                    need(index,'对照缺失检查编号')
                    rule=t['checks'][index-1]
                    if kind=='missingKey':
                        from src.policy import extract
                        obj=extract(combined,dict(file=path,keys=rule['keys'][:-1]))
                        need(type(obj) is dict and rule['keys'][-1] not in obj,'字段仍存在')
                    else:need(not match(p,t,combined,rule),'生成的对照未违反指定规则')
            sample=run(code,request,deadline)
            if expected['case']=='equivalent':
                if 'cases' not in sample or any(x['expected']!=x['actual'] for x in cases(sample).values()):
                    proof.update(status='FAIL',reason='EQUIVALENT_REJECTED')
                    return proof
                proof['controls'].append(expected)
                continue
            if 'cases' in sample:
                cases(sample)
                proof.update(status='FAIL',reason='CONTROL_NOT_REJECTED')
                if expected['case']=='empty':proof['missingArtifact']='ACCEPTED'
                return proof
            need(set(sample)=={'binding','reject'} and sample['reject']==expected['reject'],'对照失败原因不匹配')
            proof['controls'].append(expected)
        proof.update(status='PASS',missingArtifact='REJECTED')
    except (subprocess.SubprocessError,OSError,ValueError,KeyError,TypeError,AttributeError,RecursionError,ArithmeticError,IndexError):
        proof.update(status='UNKNOWN',reason='VERIFIER_ERROR')
    return proof
