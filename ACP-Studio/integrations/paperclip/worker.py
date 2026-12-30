"""Paperclip process adapter entry point. Invoke only a host-installed, trusted broker."""
import hashlib,os,sys,subprocess,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from client import Api,uuid,encode,parse,decode_job,require

def main(program):
    env=os.environ
    run=uuid(env['PAPERCLIP_RUN_ID'])
    agent=uuid(env['PAPERCLIP_AGENT_ID'])
    company=uuid(env['PAPERCLIP_COMPANY_ID'])
    api=Api(env['PAPERCLIP_API_URL'],env['PAPERCLIP_API_KEY'],run)
    info=api.call('/heartbeat-runs/'+run)
    require(info['agentId']==agent and info['companyId']==company and info['status']=='running')
    issue=uuid(info['issueId'])
    path='/issues/'+issue
    row=api.issue(issue)
    require(row['assigneeAgentId']==agent and row['companyId']==company and row['status'] in ('todo','in_progress'))
    job=decode_job(row)
    key=hashlib.sha256(encode(job['grant']).encode()).hexdigest()
    require(row['kvLabels']['acp.key']==key)
    api.call(path+'/checkout',dict(agentId=agent,expectedStatuses=['todo','in_progress']))
    # Trusted executable path comes from the host. Never interpret a command from a job.
    safe={k:env[k] for k in ('LANG','PATH','SYSTEMROOT','TEMP','TMP','TMPDIR') if k in env}
    with tempfile.TemporaryDirectory() as cwd,tempfile.TemporaryFile() as out:
        subprocess.run([sys.executable,'-IB',str(program.resolve(strict=True))],cwd=cwd,env=safe,timeout=90,
                       input=encode(job).encode(),stdout=out,stderr=subprocess.DEVNULL,check=True)
        require(0<out.tell()<=48000,'交付体积超限')
        out.seek(0);result=parse(out.read())
    require(result['context']==job['context'] and isinstance(result['files'],dict) and isinstance(result['test'],str))
    ack=dict(context=job['context'],turn=job['turn'],versions={k:v['version'] for k,v in job['decisions'].items()})
    require(result.get('ack')==ack,'执行程序须明确确认本轮要求清单')
    current=api.issue(issue)
    require(current['assigneeAgentId']==agent and current['status']=='in_progress' and
            current['companyId']==company and current['kvLabels']['acp.key']==key and
            current['description']==row['description'] and api.call('/heartbeat-runs/'+run)['status']=='running')
    data=dict(ack=result['ack'],key=key,issue=issue,run=run,context=result['context'],files=result['files'],test=result['test'])
    require(len(encode(data).encode())<=48000,'交付回执超过 48 KB')
    api.call(path,dict(status='done',comment='ACP-RESULT/1\n'+encode(data)),'PATCH')

if __name__=='__main__':
    try:main(Path(sys.argv[1]))
    except Exception as exc:
        print('ACP handoff failed:',type(exc).__name__,getattr(exc,'code',''),file=sys.stderr)
        sys.exit(1)

