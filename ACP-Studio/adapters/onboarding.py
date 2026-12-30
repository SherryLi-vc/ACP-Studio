"""Project-scoped, read-only acceptance. No worker permissions, no dispatch calls."""
import json
import os
from pathlib import Path
import secrets
import tempfile
import threading
from collections import OrderedDict
from itertools import islice
from office.office import now_ms, sentence
from src.build import need

KINDS=('dispatch','handoff','report')
EVENT_FIELDS=('id','type','src','dst','ref','at')


def route(event):
    return tuple(event.get(k) for k in EVENT_FIELDS)


def chain(events,lead,workers):
    """One unambiguous delivery round. A staged relay may report from the final receiver."""
    groups={}
    for _,kind,src,dst,ref,at in events:
        if ref:groups.setdefault(ref,[]).append((kind,src,dst,at))
    for group in groups.values():
        starts=[e for e in group if e[0]=='dispatch' and e[1]==lead and e[2] in workers]
        if len(starts)!=1:continue
        _,_,recipient,start=starts[0]
        for kind,worker,dst,end in group:
            if kind!='report' or dst!=lead or worker not in workers or end<start:continue
            if len(workers)==1 and worker==recipient:return True
            if any(k=='handoff' and a in workers and b==worker and a!=b and
                   recipient in (a,b) and start<=time<=end for k,a,b,time in group):
                return True
    return False


def atomic(path,report):
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        f.write((json.dumps(report,ensure_ascii=False,indent=2)+'\n').encode())
    os.replace(f.name,path)


class Acceptance:
    def __init__(self,app,cfg,path,url,scope,inventory,solo=False,clock=now_ms):
        need(not cfg.get('example') and cfg['mode']!='demo','演示或样例不能验收')
        self.app,self.cfg,self.path,self.url,self.scope=app,cfg,path,url,scope
        self.clock=clock
        self.start=clock()
        self.lead=cfg['lead']
        self.seats={a['id']:a for a in cfg['agents']}
        need(self.lead in app.sessions and self.seats[self.lead].get('codex'),'未绑定主控会话')
        self.workers=set(self.seats)-{self.lead}
        if app.profile_id:self.workers.discard('audit')
        self.inventory=inventory
        self.solo=solo
        self.lock=threading.Lock()
        self.tickets=OrderedDict()
        self.recent=OrderedDict()
        self.invalid=set()
        self.live=OrderedDict()
        self.replays=set()
        self.proved=set()
        self.last=0
        self.frames=0
        self.consecutive=0
        self.gaps=['等待浏览器渲染真实工位']
        self.report()

    def issue(self,packet):
        now=self.clock()
        ticket=secrets.token_hex(16)
        # Retain only a short in-memory window. The browser can attest only issued events.
        events={e['id']:route(e) for e in packet['events']
                if e['type'] in KINDS and e.get('play',True) and e.get('ref')}
        with self.lock:
            for key,e in events.items():
                if key in self.recent and self.recent[key]!=e:
                    self.invalid.add(key)
                    self.live.pop(key,None)
                self.recent[key]=e
            while len(self.recent)>512:self.recent.popitem(last=False)
            self.tickets[ticket]=(now,packet,events)
            if len(self.tickets)>4:
                key=next(islice(reversed(self.tickets),4,None))
                timestamp,_,routes=self.tickets[key]
                self.tickets[key]=(timestamp,None,routes)
            while len(self.tickets)>800 or now-next(iter(self.tickets.values()))[0]>240000:
                self.tickets.popitem(last=False)
        return dict(packet,observe=ticket)

    def receive(self,body):
        with self.lock:
            ticket=body.get('ticket')
            need(type(ticket) is str and ticket in self.tickets,'页面采样已失效')
            at,packet,events=self.tickets[ticket]
            now=self.clock()
            if 'visit' in body:
                e=route(body['visit'])
                need(0<=now-at<=240000 and body.get('contact')==7 and
                     events.get(e[0])==e and e[0] not in self.invalid,'未匹配当前项目的交接')
                if body.get('replay') is True:self.replays.add(e[1])
                elif (body.get('replay') is False and e[5]>=self.start and
                      -1500<=at-e[5]<=180000):
                    self.live[e[0]]=e
                    if len(self.live)>256:self.live.popitem(last=False)
            else:
                need(packet is not None and 0<=now-at<=self.cfg['staleMs'] and at>self.last,'忽略重复或迟到的页面采样')
                self.gaps=self.compare(packet,body,now)
                if at-self.last>self.cfg['staleMs']:self.consecutive=0
                self.consecutive=0 if self.gaps else self.consecutive+1
                self.last=at
                self.frames+=1
            self.report()
            return {'ok':True}

    def compare(self,packet,body,now):
        rows={r['id']:r for r in packet['agents']}
        rendered={a['id']:a for a in body['seats']}
        errors=[]
        ttl=self.cfg['staleMs']
        if (set(rows)!=set(self.seats) or set(rendered)!=set(self.seats) or
                len(body['seats'])!=len(self.seats) or len(packet['agents'])!=len(self.seats)):
            return ['页面工位与登记名册不符']
        if packet.get('issues'):errors.append('采样有缺失、冲突或无效字段')
        project=packet.get('project')
        if (not project or body.get('stage')!=project['stage'] or
                not -1500<=now-project['at']<=ttl):errors.append('缺少有效项目阶段或墙牌不匹配')
        if body.get('reduced') is not False and self.workers:errors.append('完整动画未启用')
        for key,person in self.seats.items():
            row,card=rows[key],rendered[key]
            state=row.get('state')
            expected='Codex' if person.get('codex') else person.get('script') or person.get('agent') or person['name']
            if (card.get('executor')!=expected or card.get('post')!=person['post'] or
                    card.get('kind')!=('program' if person.get('program') else 'agent') or
                    card.get('mark')!=state):
                errors.append(key+' 桌牌、执行端或状态图标不匹配')
                continue
            if person.get('program') and not person.get('script'):
                errors.append(key+' 请填写已核实的程序短名 script')
            if not person.get('program') and not person.get('codex') and not person.get('agent') and expected==person['post']:
                errors.append(key+' 请分开填写岗位 post 和执行端 agent')
            if person.get('program') and row.get('model'):
                errors.append(key+' 纯程序与运行端模型冲突')
                continue
            if (state!='running' or person.get('program')) and card.get('model'):
                errors.append(key+' 非调用状态不应显示当前模型')
                continue
            if state not in ('running','idle','waiting') or not row.get('source') or not -1500<=now-row['at']<=ttl:
                errors.append(key+' 缺少新鲜运行信号')
                continue
            if card.get('state')!=state or card.get('mode')!={'running':'typing','idle':'rest','waiting':'waiting'}[state]:
                errors.append(key+' 页面状态不一致')
                continue
            if state in ('running','waiting') and (not sentence(card.get('line')) or
                    card['line'] not in row.get('tasks',[])):
                errors.append(key+' 缺少可核对的工作或等待说明')
                continue
            if state=='running':
                if not person.get('program') and (not row.get('model') or
                        card.get('model')!=row['model']):
                    errors.append(key+' 模型标签缺失或与采样不符')
                    continue
                self.proved.add(key)
        if self.app.profile_id:
            # A fast local program can finish before first paint. Check its own process
            # record and matching result, not its position in a queue or its task title.
            with self.app.store.tx(False) as db:
                p=self.app.store.load(db,self.app.bound)
            for task in p['tasks']:
                proc=task.get('process') or {}
                result=task.get('result') or {}
                if (self.seats.get(task['id'],{}).get('program') and proc.get('exit')==0 and
                        proc.get('start',0)>=self.start and proc.get('stop',0)>=proc['start'] and
                        proc.get('version')==result.get('version')==p['version'] and
                        proc.get('turn')==result.get('turn')==task['turn'] and
                        proc.get('project')==self.app.bound and proc.get('task')==task['id']):
                    self.proved.add(task['id'])
        return errors

    def report(self,closed=False):
        missing=list(self.gaps)
        if closed:missing.append('本次观察已停止')
        if self.inventory is None:
            missing.append('主控须核对项目名册，提供 --members 或确认单席 --solo')
        elif set(self.seats)!=self.inventory:
            missing.append('工位与项目名册不符')
        if self.invalid:missing.append('事件编号复用，请检查上游')
        if self.consecutive<2:missing.append('等待连续两次有效页面采样')
        unproved=sorted(({self.lead}|self.workers)-self.proved)
        if unproved:missing.append('尚未观察到真实执行 '+'、'.join(unproved))
        types={e[1] for e in self.live.values()}
        if self.workers:
            for k in KINDS:
                if k=='handoff' and len(self.workers)==1:continue
                if k not in types:missing.append('缺少实时完整动画 '+k)
            if not chain(self.live.values(),self.lead,self.workers):
                missing.append('同一任务轮次的派单、适用的交接及返回主控的汇报尚未闭合')
        elif not self.solo:missing.append('尚未确认实际团队')
        result=dict(status='PENDING' if missing else 'SOLO' if self.solo else 'PASS',
            purpose='office-rendering',businessAccepted=None,providerVerified=False,usageVerified=False,independentIdentity=False,
            url=self.url,scope=self.scope,startedAt=self.start,at=self.last,
            ttl=self.cfg['staleMs'],frames=self.frames,freshFrames=self.consecutive,seats=sorted(self.seats),
            activity=sorted(self.proved),live={k:sum(e[1]==k for e in self.live.values()) for k in KINDS},
            replayOnly=sorted(self.replays-types),pending=missing)
        if not missing and not getattr(self,'saved',False):
            atomic(self.path.with_name('last-pass.json'),result)
            self.saved=True
        atomic(self.path,result)
        return result
