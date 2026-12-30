"""Paperclip-specific REST mapping. Nothing here writes the upstream database."""
import hashlib,os,re,time
from copy import copy
from pathlib import Path
from urllib.parse import quote
from .client import Api,uuid,decode_job,encode,parse,require
from src.build import digest
from src.external import Superseded
from adapters.project import outside

class Driver:
    name='Paperclip'
    def __init__(self,path,*,transaction=None):
        # Installed by a trusted host, never loaded from project or connection data.
        self.transaction=transaction
        path=outside(path)
        require(0<path.stat().st_size<65536,'需要小于 64 KiB 的外部配置')
        cfg=parse(path.read_bytes())
        require(set(cfg)=={'schema','url','localTrusted','company','project','channel','pool','actors'} and
                cfg['schema']==1 and type(cfg['localTrusted']) is bool,'外部配置字段不匹配')
        token='' if cfg['localTrusted'] else os.environ.get('ACP_BRIDGE_TOKEN','')
        self.api=Api(cfg['url'],token,local=cfg['localTrusted'])
        self.company=uuid(cfg['company'])
        self.project=uuid(cfg['project'])
        self.channel=cfg['channel']
        require(re.fullmatch('[a-z0-9][a-z0-9/_-]{0,100}',self.channel),'请指定专用频道')
        self.target=self.api.url.split('/')[2]+' · '+self.channel
        self.base='/companies/'+self.company
        actors={k:uuid(v) for k,v in cfg['actors'].items()}
        require(set(actors)=={r['id'] for r in cfg['pool']['routes']} and
                len(set(actors.values()))==len(actors),'执行端须与路由一一对应')
        self.policy=dict(schema=1,endpoint=digest([self.api.url,self.company,self.project,self.channel]),
                         pool=cfg['pool'],actors=actors)
        self.summary=''
        self.runs=[]
        self.agents={}
    def explain(self,e):
        code=getattr(e,'code',None)
        if code:return '服务返回 HTTP '+str(code)+'，等待对账'
        if type(e)==ValueError and str(e).startswith(('外部','执行','需要','请','未','交付','任务','回执','上游','文件','本轮','不','已有','目标','超出','当前','路由','返修')):
            return str(e)[:100]
        return '连接或证据异常，已停止本次操作'
    @staticmethod
    def supported(row):
        # This bridge only speaks the audited process-worker protocol.
        return (row.get('adapterType')=='process' and
                (row.get('adapterConfig') or {}).get('provider')!='grok_bot')
    def permitted(self,actor):
        agents=self.api.call(self.base+'/agents')
        found=[a for a in agents if a['id']==actor and a['companyId']==self.company]
        require(len(found)==1 and self.supported(found[0]) and
                found[0].get('status') in ('active','idle','running'),'执行端类型或授权范围不符，暂停处理')
    def scope(self):
        a=self.api.call
        channels=a(self.base+'/channels')
        chosen=[c for c in channels['items'] if c['path']==self.channel]
        require(len(chosen)==1,'目标频道缺失或不唯一')
        ch=chosen[0]
        require(ch and ch['companyId']==self.company and not ch.get('archived') and
                not (ch.get('queueConfig') or {}).get('managedPool'),'需要独立可用的非托管频道，避免重复分配')
        project=a('/projects/'+self.project)
        require(project['companyId']==self.company and project['id']==self.project and
                not project.get('pausedAt') and project.get('status') not in ('cancelled','completed'),'目标项目不可用')
    def discover(self):
        self.scope()
        a=self.api.call
        actors=self.policy['actors']
        self.agents={r['id']:r for r in a(self.base+'/agents') if r['companyId']==self.company and r['id'] in actors.values()}
        self.runs=[r for r in a(self.base+'/heartbeat-runs') if r['companyId']==self.company and r['agentId'] in actors.values()]
        self.summary='已登记 %d 个执行端 · %d 条近期运行记录（组织内所选席位）'%(len(self.agents),len(self.runs))
        return {k for k,v in actors.items() if self.supported(self.agents.get(v,{})) and self.agents.get(v,{}).get('status') in ('active','idle','running')}
    def events(self,cursor):
        require(re.fullmatch(r'evt_\d+',cursor))
        for _ in range(12):
            ev=self.api.call(self.base+'/events/wait?timeoutMs=220&after='+cursor)
            if not ev:break
            require(ev['companyId']==self.company and re.fullmatch(r'evt_\d+',ev['cursor'])
                    and int(ev['cursor'][4:])>int(cursor[4:]))
            cursor=ev['cursor']
        return cursor
    @property
    def conditional(self):
        return callable(getattr(self,'transaction',None))

    def write(self,action,x,operation):
        inputs=x['job']['inputs']
        require(set(inputs)==set(x['grant']['inputs'])==set(x['job']['digests']))
        if not inputs:return operation(self,x)
        guard=x.get('guard') or {}
        require(self.conditional and guard.get('action')==action and guard.get('key')==x['key']
                and guard.get('policy')==digest(self.policy) and guard.get('job')==digest(x['job'])
                and set(inputs)<=guard['parents'].keys(),'缺少原子校验，已停止下游写入')
        require(time.monotonic()<=guard['until'],'本轮核对已超时')
        # The host must serialize ALL upstream changes with this operation, including
        # phantom retries. Never perform a fallback POST over the ordinary API.
        with self.transaction() as transport:
            require(transport is not self.api and transport is not None,'需要隔离的事务传输')
            tx=copy(self)
            tx.api=transport
            for k,result in guard['parents'].items():
                if k in inputs:
                    require(result['hash']==x['grant']['inputs'][k]==x['job']['digests'][k] and inputs[k]==result['files'])
                require(result['task']==k and result['project']==x['grant']['project'])
                Driver.confirm(tx,result['external'],result)
            require(time.monotonic()<=guard['until'],'条件写入超时')
            reply=operation(tx,x)
            require(time.monotonic()<=guard['until'],'条件写入超时，须回滚')
        return reply

    def create(self,x):return self.write('create',x,Driver._create)
    def _create(self,x):
        self.scope()
        job=x['job']
        title=job['name']+' · '+job['task'][:68]+' ['+x['key'][:10]+']'
        body=dict(projectId=self.project,channel=self.channel,idempotencyKey=x['key'],
            tasks=[dict(key=job['id'],title=title,description='ACP-WORK/1\n'+encode(job),labels={'acp.key':x['key']})])
        self.permitted(self.policy['actors'][x['route']])
        x['beforeSend']()
        res=self.api.call(self.base+'/issues/batch',body)
        require(len(res['tasks'])==1 and res['tasks'][0]['key']==job['id'])
        return uuid(res['tasks'][0]['id'])
    def read(self,x):
        i=self.api.issue(x['issue'])
        require(i['companyId']==self.company and i['projectId']==self.project and i['id']==x['issue']
                and i['channel']==self.channel and i['kvLabels']['acp.key']==x['key'] and
                digest(decode_job(i))==(x['jobHash'] if 'jobHash' in x else digest(x['job'])),'外部任务内容或归属已变化，暂停收件')
        return i
    def assign(self,x):return self.write('assign',x,Driver._assign)
    def _assign(self,x):
        i=self.read(x)
        require(i['status']=='todo' and not i.get('assigneeAgentId') and not i.get('assigneeUserId'),'已有持有者或工单状态变化')
        actor=self.policy['actors'][x['route']]
        self.scope()
        self.permitted(actor)
        require(not i.get('executionRunId') and not i.get('checkoutRunId'),'待分配工单存在执行记录')
        x['beforeSend']()
        self.api.call('/issues/'+x['issue']+'/assign',dict(assigneeAgentId=actor))
    def history(self,i,actor):
        # Company feeds are only activity indicators. Examine this issue in full.
        path='/issues/'+i['id']
        rows=self.api.call(path+'/runs')
        live=self.api.call(path+'/live-runs')
        execution=self.api.call(path+'/execution')
        require(type(rows) is list and type(live) is list and len(rows)<=128,'外部运行列表不完整或过长')
        seen=set()
        related={}
        views={}
        for row in rows:
            key=uuid(row.get('runId',row.get('id')))
            require(key not in seen,'外部运行标识重复')
            seen.add(key)
            info=self.api.call('/heartbeat-runs/'+key)
            require(info['id']==key and info['companyId']==self.company and
                    all(row.get(k,info.get(k))==info.get(k) for k in ('status','agentId','retryOfRunId')),
                    '外部运行投影与详情冲突')
            ctx=info.get('contextSnapshot')
            if ctx is None:ctx={}
            require(type(ctx) is dict and row.get('taskRetryRequestId',ctx.get('taskRetryRequestId'))==ctx.get('taskRetryRequestId')
                    and info.get('taskRetryRequestId',ctx.get('taskRetryRequestId'))==ctx.get('taskRetryRequestId')
                    and row.get('companyId',self.company)==self.company
                    and all(q.get('contextIssueId',info.get('issueId'))==info.get('issueId') for q in (row,info))
                    and row.get('id',key)==key
                    and row.get('issueId',info.get('issueId'))==info.get('issueId')
                    and row.get('invocationSource',info.get('invocationSource'))==info.get('invocationSource')
                    and ctx.get('issueId') in (None,info.get('issueId')),'外部运行来源、任务或重试标记冲突')
            parent=info.get('retryOfRunId')
            if info.get('issueId')!=i['id']:
                require(info.get('issueId') and not parent,'外部关联活动缺少来源')
                continue
            if not parent and info.get('invocationSource')=='timer' and not ctx.get('taskRetryRequestId'):
                continue
            require(info['agentId']==actor and not info.get('scheduledRetryAt') and
                    info.get('status') in ('queued','running','failed','cancelled','succeeded','timed_out') and
                    (parent or (info.get('invocationSource')=='assignment' and not ctx.get('taskRetryRequestId'))),
                    '外部执行来源或重试关系未确定')
            require(row.get('contextIssueId')==i['id'] and not row.get('scheduledRetryAt'),'运行上下文缺失或待重试')
            views[key]=row.get('execution')
            related[key]=info
        require(not live or all(u['id'] in related and related[u['id']]['status'] in ('queued','running') for u in live),
                '外部仍有未核实的在途运行')
        require((not related and not execution) or (execution and 'recoveryAction' in execution
                and execution['recoveryAction'] is None and execution.get('runId') in related
                and execution.get('agentId')==actor),
                '外部执行存在恢复动作或历史缺口')
        children={}
        for key,info in related.items():
            parent=info.get('retryOfRunId')
            require(parent not in children and (parent is None or parent in related),'外部重试链有缺口或分叉')
            children[parent]=key
        chain=[]
        current=None
        while current in children:
            current=children[current]
            chain.append(current)
        require(i.get('executionRunId') in (None,current) and
                (i.get('checkoutRunId') is None or i['checkoutRunId'] in chain),'工单运行指针与核实链不一致')
        require(len(chain)==len(related),'外部重试关系有环或根不明')
        require(all(related[k]['status'] not in ('queued','running') for k in chain[:-1]),'外部旧轮尚未结束')
        if current and related[current]['status']=='succeeded':
            require(execution['runId']==current and not live,'执行视图不对应末轮')
            for n,rid in enumerate(chain):
                prev=chain[n-1] if n else None
                following=chain[n+1] if rid!=current else None
                for view in ([views[rid],execution.get('execution')] if rid==current else [views[rid]]):
                    require(type(view) is dict and view.get('phase') in (
                        ('completed',) if rid==current else ('completed','failed','cancelled','timed_out','superseded'))
                        and 'successorRunId' in view and view['successorRunId']==following
                        and 'predecessorRunId' in view and view['predecessorRunId']==prev
                        and 'retryAt' in view and all(view.get(k) is None for k in
                            ('recoveryOwner','retryAt','recoveryAction','nextAction','scheduledRetryAt'))
                        and view.get('runId',rid)==rid and view.get('agentId',actor)==actor
                        and view.get('issueId',i['id'])==i['id'],'执行投影未完结、前后继不一致或仍有待办')
            require(execution.get('issueId',i['id'])==i['id'] and execution.get('contextIssueId',i['id'])==i['id']
                    and execution.get('companyId',self.company)==self.company,'执行投影归属不一致')
        return chain,related.get(current)
    def inspect(self,x):
        i=self.read(x)
        actor=self.policy['actors'][x['route']]
        self.scope()
        self.permitted(actor)
        require(not i.get('assigneeUserId') and i.get('assigneeAgentId') in (None,actor),'执行者发生变化')
        out=dict(issue=i['id'],assigned=i.get('assigneeAgentId')==actor,phase='等待执行端领取',
                 terminal=i['status'] in ('blocked','done','cancelled'))
        if not out['assigned'] and not out['terminal']:return out
        require(x.get('sent') and out['assigned'],'外部任务未经本次分配，已暂停')
        chain,latest=self.history(i,actor)
        out.update(chain=chain,picked=bool(i.get('checkoutRunId') and i['checkoutRunId'] in chain))
        if not latest:
            require(not out['terminal'],'外部运行历史缺失')
            out['phase']='已指派，待接单'
            return out
        out['failed']=latest['status'] in ('cancelled','failed','timed_out')
        if latest:
            out.update(run=uuid(latest['id']),running=latest['status']=='running',
                       phase={'queued':'已排队','running':'执行端正在运行','failed':'执行失败，等待后端处理',
                              'succeeded':'执行已结束，等待交付证据','cancelled':'执行已取消'}.get(latest['status'],'待核实运行状态'))
        if i['status']!='done':
            if out['terminal']:out['phase']='工单已阻塞或取消，需核实'
            return out
        out.update(phase='已关单，等待本轮有效回执',running=False)
        if latest['status']!='succeeded':
            out['phase']='本轮未成功，等待核实'
            return out
        records=self.api.call('/issues/'+i['id']+'/comments')
        replies=[c for c in records if (c.get('body') or '').startswith('ACP-RESULT/1\n')
                 and not c.get('deletedAt') and not c.get('undoneAt')]
        require(all(c.get('createdByRunId') in chain and c.get('authorAgentId')==actor and not c.get('authorUserId')
                    and c['companyId']==self.company and c['issueId']==i['id'] for c in replies),'外部回执来源不明')
        replies=[c for c in replies if c['createdByRunId']==latest['id']]
        if not replies:return out
        require(len(replies)==1,'交付记录冲突，请人工复核')
        c=replies[0]
        require(c['companyId']==self.company and c['issueId']==i['id'] and c['authorAgentId']==actor
                and not c.get('authorUserId'),'回执作者或工单不匹配')
        run=uuid(c['createdByRunId'])
        require(not any(c.get('updatedAt') and c.get('createdAt') and c['updatedAt']!=c['createdAt'] for c in replies),
                '回执已编辑，请重新提交')
        d=parse(c['body'].split('\n',1)[1])
        require(set(d)=={'issue','run','context','files','test','key','ack'} and len(encode(d).encode())<=48000)
        require(d['key']==x['key'] and d['issue']==i['id'] and d['run']==run,'回执轮次不一致')
        return dict(out,run=run,actor=actor,success=True,receipt=uuid(c['id']),delivery=d)
    def confirm(self,ev,result):
        # Read the original work order, live receipt and run again, outside the ACP transaction.
        ob=self.inspect(dict(issue=ev['issue'],route=ev['grant']['route'],key=ev['key'],sent=True,
                             jobHash=ev['jobHash']))
        if ob.get('failed') or (ob.get('chain') and ev['chain']!=ob['chain'] and ev['run'] in ob['chain']):
            raise Superseded('外部执行轮次已被替代或失败')
        d=ob.get('delivery') or {}
        require(ob.get('success') and ob['receipt']==ev['receipt'] and ob['actor']==ev['actor']
                and ob['chain']==ev['chain'] and digest(d['ack'])==digest(ev['ack']) and ob['run']==ev['run'] and d['issue']==ev['issue'] and d['key']==ev['key']
                and d['run']==ev['run'] and d['context']==result['context']
                and d['files']==result['files'] and d['test'].strip()==result['test'],
                '交付证据已变化或无法核对，暂不放行')
    def cancel(self,x):
        if not x['issue']:return not x.get('creating') and not x.get('sent')
        i=self.read(x)
        require(i['id']==x['issue'] and i['companyId']==self.company and i['projectId']==self.project
                and i['channel']==self.channel and i['kvLabels']['acp.key']==x['key']
                and i.get('assigneeAgentId') in (None,self.policy['actors'][x['route']]))
        if i['status'] not in ('done','cancelled'):
            self.api.call('/issues/'+i['id']+'/cancel',dict(reason='ACP withdrew the current grant',force=True))
        chain,latest=self.history(i,self.policy['actors'][x['route']])
        if latest and latest['status'] in ('queued','running'):
            self.api.call('/heartbeat-runs/'+uuid(latest['id'])+'/cancel',{})
            return False
        if x.get('chain') and chain[:len(x['chain'])]!=x['chain']:return False
        return (self.read(x)['status'] in ('done','cancelled') and
                self.api.call('/issues/'+i['id']+'/live-runs')==[])

