"""Explicit, read-only Codex turn observer. No session contents reach the office."""
from datetime import datetime
import os
from pathlib import Path
import re
import stat
import subprocess
import threading
from office.office import model_name, now_ms, sentence
from src.build import need

UUID = re.compile(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}')
HEADER = re.compile(rb'^\{"timestamp":"([0-9T:.Z+-]{15,40})",(?:"ordinal":\d+,)?"type":"(event_msg|turn_context)","payload":\{')
TYPE = re.compile(rb'"type":"([a-z_]+)"')
TURN = re.compile(rb'(?<!\\)"turn_id":"([\w.-]{1,96})"')
MODEL = re.compile(rb'(?<!\\)"model":"([\w./+: -]{1,64})"')
TERMINALS = {b'task_complete', b'turn_completed', b'turn_aborted', b'turn_failed', b'turn_cancelled'}
FAILURES = (OSError, ValueError, OverflowError, RuntimeError, subprocess.SubprocessError)
WINDOW = 64 * 1024 * 1024


def locate(thread):
    if thread == 'current':
        thread = os.environ.get('CODEX_THREAD_ID', '')
    need(UUID.fullmatch(thread), '需要当前 Codex 终端或明确的会话 UUID')
    base = Path(os.environ.get('CODEX_HOME') or Path.home()/'.codex').expanduser().absolute()/'sessions'
    need(base.resolve()==base, '请使用真实的本机会话目录')
    paths = list(base.glob('????/??/??/rollout-*-'+thread+'.jsonl'))
    need(len(paths)==1 and paths[0].resolve()==paths[0] and paths[0].is_file(),
         '未找到唯一的指定会话，未自动选择其他会话')
    return paths[0]


def writer(path):
    # A writer alone never means working. Use only for quiet, still open turns.
    binary = next((x for x in ('/usr/sbin/lsof','/usr/bin/lsof') if Path(x).is_file()), None)
    if not binary:
        return False
    out = subprocess.check_output([binary,'-nP','-Fpcfa','--',str(path)],
                                  stderr=subprocess.DEVNULL,timeout=.7)
    return any(re.search(rb'(?m)^ccodex$',p) and re.search(rb'(?m)^a[uw]$',p)
               for p in re.split(rb'(?m)^p[0-9]+\n',out)[1:])


class Session:
    def __init__(self,path,caption=''):
        self.path=path
        self.lock=threading.Lock()
        self.reset()
        self.caption=sentence(caption)
        need(not caption or self.caption, '请仅提供可公开的本轮任务短句')
        self.label_turn=None
        self.sample('lead')
        if self.state=='running':
            self.label_turn=self.turn

    def reset(self):
        self.key=self.turn=None
        self.model=''
        self.state='unknown'
        self.pos=self.latest=self.checked=0
        self.opened=False

    def consume(self,prefix):
        match=HEADER.match(prefix)
        if not match:return
        body=prefix[match.end():]
        tid=TURN.search(body[:768])
        turn=tid[1] if tid else None
        if match[2]==b'turn_context':
            if self.state=='running' and self.turn==turn:
                model=MODEL.search(body)
                self.model=model_name(model[1].decode('ascii')) if model else ''
            return
        event=TYPE.match(body)
        if not event:return
        kind=event[1]
        at=datetime.fromisoformat(match[1].decode().replace('Z','+00:00'))
        if not at.tzinfo:raise ValueError()
        ts=int(at.timestamp()*1000)
        if kind==b'task_started':
            self.turn,self.latest,self.state,self.model=turn,ts,'running' if turn else 'unknown',''
            self.checked=0
        elif kind in TERMINALS:
            if self.turn and turn and turn!=self.turn:return
            self.state='idle' if turn and kind in (b'task_complete',b'turn_completed') else 'unknown'
            self.turn,self.latest,self.model=turn,ts,''
        elif self.state=='running' and (turn==self.turn or
                not turn and kind in (b'token_count',b'raw_response_completed')):
            self.latest=max(self.latest,ts)

    def read(self):
        if self.path.resolve(strict=True)!=self.path:raise ValueError()
        flags=os.O_RDONLY|getattr(os,'O_NOFOLLOW',0)|getattr(os,'O_NONBLOCK',0)|getattr(os,'O_BINARY',0)
        with os.fdopen(os.open(self.path,flags),'rb') as f:
            info=os.fstat(f.fileno())
            if not stat.S_ISREG(info.st_mode):raise ValueError()
            key=(info.st_dev,info.st_ino)
            end=info.st_size
            if self.key!=key or end<self.pos or end-self.pos>WINDOW:
                self.reset()
                self.key=key
                self.pos=max(0,end-WINDOW)
                if self.pos:
                    f.seek(self.pos)
                    while f.tell()<end and not f.readline(min(end-f.tell(),65536)).endswith(b'\n'):pass
                    self.pos=f.tell()
            f.seek(self.pos)
            while f.tell()<end:
                # Parse only structural headers and the model field of turn_context.
                head=f.readline(min(256,end-f.tell()))
                m=HEADER.match(head)
                if m and not head.endswith(b'\n') and (m[2]==b'turn_context' or
                        head[m.end():].startswith(b'"type":"task_started"')):
                    head+=f.readline(min(16384 if m[2]==b'turn_context' else 768,end-f.tell()))
                chunk=head
                while not chunk.endswith(b'\n') and f.tell()<end:
                    chunk=f.readline(min(65536,end-f.tell()))
                if not chunk.endswith(b'\n'):return False
                self.consume(head)
                self.pos=f.tell()
        return True

    def sample(self,seat):
        with self.lock:
            now=now_ms()
            out=dict(id=seat,at=now,state='unknown',source='Codex 会话信号缺失或中断',reason='missing')
            try:
                if not self.read() or self.latest>now+1500 or self.state=='unknown':
                    return out
                if self.state=='idle':
                    return dict(id=seat,at=now,state='idle',count=0,eventAt=self.latest,source='Codex · 当前轮已完成')
                quiet=now-self.latest>90000
                if quiet:
                    if now-self.latest<=900000 and not 0<=now-self.checked<2500:
                        self.opened=writer(self.path)
                        self.checked=now
                    if now-self.latest>900000 or not self.opened:
                        return dict(out,reason='stale',source='Codex · 未收到近期活动',eventAt=self.latest)
                label=self.caption if self.turn==self.label_turn else ''
                task=label or ('本轮还在进行，正在等执行结果' if quiet else '正在处理本轮请求')
                row=dict(id=seat,at=now,eventAt=self.latest,state='running',count=1,task=task,tasks=[task],
                         source='Codex · 本轮未结束，写入进程仍在' if quiet else 'Codex · 本轮开始与活动记录')
                if self.model:row['model']=self.model
                return row
            except FAILURES:
                self.reset()
                return out
