"""Independent, GET-only verifier. Does not import ACP state, adapter or client modules."""
import argparse,hashlib,json,zipfile,urllib.request,urllib.parse,os,re,ipaddress
from pathlib import Path

def check(condition):
    if not condition:raise ValueError('独立核对失败，证据缺失、冲突或已变化')

def sha(data):return hashlib.sha256(data).hexdigest()
def fingerprint(data):return sha(json.dumps(data,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode())

def decode(data):
    def pairs(kv):
        check(len(dict(kv))==len(kv))
        return dict(kv)
    return json.loads(data,object_pairs_hook=pairs)

class BlockRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def lineage(get,issue,company,actor,ev):
    """Walk backward from the claimed delivery, consuming every related run."""
    prefix='/issues/'+issue
    projection=get(prefix+'/runs')
    live=get(prefix+'/live-runs')
    recovery=get(prefix+'/execution')
    check(type(projection) is list and 0<len(projection)<=128 and live==[])
    ids=set()
    nodes={}
    listed={}
    for row in projection:
        rid=row.get('runId',row.get('id'))
        check(re.fullmatch('[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',rid) and rid not in ids)
        ids.add(rid)
        rec=get('/heartbeat-runs/'+rid)
        check(rec['companyId']==company and rec['id']==rid)
        for k in ('status','agentId','retryOfRunId'):
            if k in row:check(row[k]==rec.get(k))
        snapshot=rec.get('contextSnapshot')
        if snapshot is None:snapshot={}
        if 'companyId' in row:check(row['companyId']==company)
        check(type(snapshot) is dict)
        if 'taskRetryRequestId' in rec:check(rec['taskRetryRequestId']==snapshot.get('taskRetryRequestId'))
        if 'taskRetryRequestId' in row:check(row['taskRetryRequestId']==snapshot.get('taskRetryRequestId'))
        for field in ('invocationSource','issueId'):
            if field in row:check(row[field]==rec.get(field))
        check(row.get('id',rid)==rid)
        for view in (row,rec):
            if 'contextIssueId' in view:check(view['contextIssueId']==rec.get('issueId'))
        if snapshot.get('issueId') is not None:check(snapshot['issueId']==rec.get('issueId'))
        parent=rec.get('retryOfRunId')
        if rec.get('issueId')!=issue:
            check(rec.get('issueId') and not parent)
            continue
        retry=(rec.get('contextSnapshot') or {}).get('taskRetryRequestId')
        if not parent and not retry and rec.get('invocationSource')=='timer':continue
        check(rec['agentId']==actor and not rec.get('scheduledRetryAt'))
        check(rec['status'] in ('succeeded','cancelled','failed','timed_out'))
        if not parent:check(not retry and rec.get('invocationSource')=='assignment')
        check(row.get('contextIssueId')==issue and not row.get('scheduledRetryAt'))
        listed[rid]=row.get('execution')
        nodes[rid]=rec
    check(recovery and recovery['runId'] in nodes and recovery.get('agentId')==actor
          and 'recoveryAction' in recovery and recovery['recoveryAction'] is None)
    cursor=ev['run']
    check(cursor in nodes and nodes[cursor]['status']=='succeeded')
    check(recovery['runId']==cursor and recovery.get('companyId',company)==company)
    check(all(recovery.get(k,issue)==issue for k in ('issueId','contextIssueId')))
    trail=[]
    while cursor is not None:
        check(cursor in nodes)
        parent=nodes[cursor].get('retryOfRunId')
        projections=[listed[cursor]]
        if not trail:projections.append(recovery.get('execution'))
        for state in projections:
            check(type(state) is dict and {'phase','predecessorRunId','successorRunId','retryAt'}<=set(state))
            check(state['phase']=='completed' or (trail and state['phase'] in ('failed','cancelled','timed_out','superseded')))
            check(state['predecessorRunId']==parent and state['successorRunId']==(trail[-1] if trail else None))
            check(state.get('issueId',issue)==issue and state.get('agentId',actor)==actor and state.get('runId',cursor)==cursor)
            for attr in ('retryAt','nextAction','recoveryOwner','scheduledRetryAt','recoveryAction'):
                check(state.get(attr) is None)
        trail.append(cursor)
        cursor=nodes.pop(cursor).get('retryOfRunId')
    check(not nodes and trail[::-1]==ev['chain'])

def verify(connection,candidate,expected,policy):
    cfg=decode(connection.read_bytes())
    base=cfg['url'].rstrip('/')
    parts=urllib.parse.urlsplit(base)
    check(not(parts.username or parts.password or parts.query or parts.fragment) and parts.path in ('','/api'))
    check(parts.scheme=='https' or parts.scheme=='http' and (parts.hostname=='localhost' or ipaddress.ip_address(parts.hostname).is_loopback))
    if not parts.path:base+='/api'
    http=urllib.request.build_opener(urllib.request.ProxyHandler({}),BlockRedirect())
    headers={'Accept':'application/json'}
    if not cfg['localTrusted']:headers['Authorization']='Bearer '+os.environ['ACP_BRIDGE_TOKEN']
    def get(path):
        req=urllib.request.Request(base+path,headers=headers)
        with http.open(req,timeout=8) as r:
            data=r.read(8388609)
            meta=getattr(r,'headers',{})
            check(len(data)<=8388608 and not meta.get('Content-Range') and getattr(r,'status',200)==200
                  and 'rel="next"' not in meta.get('Link',''))
            return decode(data)
    check(candidate.stat().st_size<9000000 and sha(candidate.read_bytes())==expected)
    runs=set();issues=set();count=0
    with zipfile.ZipFile(candidate) as z:
        check(len(set(z.namelist()))==len(z.namelist()) and all(i.compress_type==0 for i in z.infolist()))
        plan=decode(z.read('_acp/plan.json'))
        check(fingerprint(plan['backend'])==policy==fingerprint(dict(schema=1,actors=cfg['actors'],pool=cfg['pool'],
            endpoint=fingerprint([base,cfg['company'],cfg['project'],cfg['channel']]))))
        check(plan.get('protocol')==4)
        def scope():
            project=get('/projects/'+cfg['project'])
            check(project['companyId']==cfg['company'] and project['id']==cfg['project']
                  and not project.get('pausedAt') and project.get('status') not in ('cancelled','completed'))
            channels=get('/companies/'+cfg['company']+'/channels')['items']
            matches=[item for item in channels if item['path']==cfg['channel']]
            check(len(matches)==1 and matches[0]['companyId']==cfg['company'] and not matches[0].get('archived')
                  and not (matches[0].get('queueConfig') or {}).get('managedPool'))
        scope()
        def check_agent(actor):
            agents=get('/companies/'+cfg['company']+'/agents')
            eligible=[a for a in agents if a['id']==actor and a['companyId']==cfg['company']]
            check(len(eligible)==1 and eligible[0].get('status') in ('active','running','idle') and
                  eligible[0].get('adapterType')=='process' and
                  (eligible[0].get('adapterConfig') or {}).get('provider')!='grok_bot')
        hashes={}
        for t in plan['tasks']:
            rec=decode(z.read('_acp/'+t['id']+'.json'))
            ev=rec['external'];run=ev['run'];issue=ev['issue']
            check(all(re.fullmatch('[a-f0-9-]{36}',s) for s in (issue,run,ev['receipt'])))
            check(run not in runs and issue not in issues)
            runs.add(run);issues.add(issue)
            doc=get('/issues/'+issue+'?view=thread')
            row=doc.get('issue',doc)
            check(row['id']==issue and row['companyId']==cfg['company'] and row['projectId']==cfg['project'] and
                  row['channel']==cfg['channel'] and row['status']=='done' and row['kvLabels']['acp.key']==ev['key'])
            check(row['description'].startswith('ACP-WORK/1\n'))
            job=decode(row['description'].split('\n',1)[1])
            check(fingerprint(job)==ev['jobHash'] and job['grant']==ev['grant'] and fingerprint(job['grant'])==ev['key'])
            check(job['id']==t['id'] and job['spec']==rec['spec'] and job['context']==rec['context'] and job['digests']==rec['inputs'])
            check(set(job['inputs'])==set(t['deps']))
            for parent,files in job['inputs'].items():
                check(fingerprint({n:sha(s.encode()) for n,s in files.items()})==rec['inputs'][parent])
            actor=cfg['actors'][job['route']]
            check(actor==ev['actor']==row['assigneeAgentId'] and job['route']==ev['grant']['route'])
            check_agent(actor)
            lineage(get,issue,cfg['company'],actor,ev)
            check(row.get('executionRunId') in (None,run) and
                  (row.get('checkoutRunId') is None or row['checkoutRunId'] in ev['chain']))
            replies=[c for c in get('/issues/'+issue+'/comments') if not c.get('deletedAt') and not c.get('undoneAt')
                     and (c.get('body') or '').startswith('ACP-RESULT/1\n')]
            check(all(r['createdByRunId'] in ev['chain'] and r['issueId']==issue and r['companyId']==cfg['company']
                      and r['authorAgentId']==actor and not r.get('authorUserId') for r in replies))
            replies=[r for r in replies if r['createdByRunId']==run]
            check(len(replies)==1)
            c=replies[0]
            check(c['companyId']==cfg['company'] and not c.get('authorUserId') and not row.get('assigneeUserId'))
            check(c['id']==ev['receipt'] and c['issueId']==issue and c['authorAgentId']==actor and c['createdByRunId']==run)
            answer=decode(c['body'].split('\n',1)[1])
            files={n:z.read(n).decode('utf8') for n in rec['paths']}
            check(not c.get('updatedAt') or not c.get('createdAt') or c['updatedAt']==c['createdAt'])
            check(set(answer)=={'test','files','issue','run','context','key','ack'} and len(json.dumps(answer,sort_keys=True,
                  ensure_ascii=False,separators=(',',':')).encode())<=48000)
            check(fingerprint(answer['ack'])==fingerprint(ev['ack']) and ev['ack']==dict(context=rec['context'],turn=t['turn'],
                  versions={k:v['version'] for k,v in job['decisions'].items()}))
            check(answer['test'].strip()==rec['test'])
            lineage(get,issue,cfg['company'],actor,ev)
            again=get('/issues/'+issue+'?view=thread')
            check(again.get('issue',again)==row)
            check([x for x in get('/issues/'+issue+'/comments') if x.get('createdByRunId')==run and
                   not x.get('deletedAt') and not x.get('undoneAt') and (x.get('body') or '').startswith('ACP-RESULT/1\n')]==[c])
            check(answer['files']==files and fingerprint(files)==ev['output'] and answer['key']==ev['key']
                  and answer['issue']==issue and answer['run']==run and answer['context']==rec['context'])
            check_agent(actor)
            hashes[t['id']]=rec['hash']
            count+=len(t['deps'])
        scope()
        check(runs and all(hashes[k]==v for t in plan['tasks'] for k,v in decode(z.read('_acp/'+t['id']+'.json'))['inputs'].items()))
    return dict(scope='observed_only',publicationAuthorized=False,filesChecked=True,issues=len(issues),runs=len(runs),inputs=count,sha256=expected,providerIdentity=False)

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('connection',type=Path)
    cli.add_argument('candidate',type=Path)
    cli.add_argument('sha256')
    cli.add_argument('--backend',required=True)
    args=cli.parse_args()
    print(json.dumps(verify(args.connection,args.candidate,args.sha256,args.backend)))

