"""Agent Office — local, read-only, Python 3.9+. Optional Node bridge. No model calls."""
import argparse
import http.client
import importlib.util
import json
import re
import shutil
import subprocess
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

BASE = Path(__file__).resolve().parent
PUBLIC = BASE / 'public'
ASSETS = ('i18n.js', 'index.html', 'style.css', 'app.js', 'identity.js','marks.js', 'fixtures.js', 'floorplan.js', 'placement.js', 'scene.js', 'skin.js', 'import-skin.js', 'skin-model.js', 'motion.js', 'layout.js', 'models.js','collab.js',
          'visit.js', 'art.js', 'human.js', 'rigs.js', 'spaces.js', 'vendor/face-template.js', 'icon.svg', 'demo.js', 'vendor/three.module.min.js',
          'vendor/three.core.min.js', 'vendor/BufferGeometryUtils.js',
          'vendor/RoundedBoxGeometry.js', 'vendor/LICENSE',
          'library.js', 'atmosphere.js', 'vendor/GLTFLoader.js', 'vendor/SkeletonUtils.js',
          'art/candles.glb', 'art/column.glb',
          'art/daniel.glb', 'art/knight.glb',
          'art/lamp.glb', 'art/lantern.glb', 'art/mage.glb', 'art/marcus.glb',
          'art/mei.glb', 'art/palm.glb', 'art/pennant.glb',
          'art/pot.glb', 'art/rogue.glb', 'art/shelf.glb', 'art/shibu.glb',
          'art/shino.glb', 'art/sofa.glb', 'art/sophia.glb', 'art/toadstools.glb',
          'weather.js', 'outlook.js', 'outlook.css', 'landscape.js', 'paper.js', 'illustrator.js', 'art/sideboard.png', 'art/forest.png', 'art/desk.png',
          'court.js', 'stick.js', 'village.js', 'art/imperial.png', 'art/field.png',
          'art/topiary.glb', 'art/city.png', 'art/academy.png', 'art/lagoon.png',)
MIME = {'.png':'image/png', '.js':'text/javascript', '.html':'text/html', '.css':'text/css', '.svg':'image/svg+xml', '.glb':'model/gltf-binary'}
AVATARS = ('cat','bear','bunny','penguin','koala','panda','horse','fox','dog','owl','mouse','deer','raccoon','tiger','lamb')
MAX_BYTES = 1048576
ID = re.compile(r'[a-zA-Z0-9_-]{1,48}')
PRIVATE = re.compile(r'(?i)bearer\s+\S+|sk-[\w-]{10,}|private key|(?:password|token|api[_ -]?key|密钥|密码)\s*[:=：]|/(?:Users|home|private|Volumes)/|[a-z]:\\Users\\|https?://[^\s/]+@')


def now_ms():
    return time.time_ns()//1000000


def printable(value, limit):
    if not isinstance(value,str) or PRIVATE.search(value):
        return ''
    return ' '.join(value.split())[:limit]


def require(yes, message):
    if not yes:
        raise ValueError(message)


def parse(raw):
    def unique(pairs):
        if len(dict(pairs)) != len(pairs):
            raise ValueError('JSON 存在重复字段')
        return dict(pairs)
    require(len(raw)<=MAX_BYTES,'数据超过 1 MiB')
    return json.loads(raw.decode('utf-8-sig'),object_pairs_hook=unique)


def read_file(path):
    require(path.is_file(),'指定文件不存在')
    with path.open('rb') as f:
        return parse(f.read(MAX_BYTES+1))


GENERIC = re.compile(r'(?i)^(?:我在|正在)?(?:工作中?|忙碌中?|运行中?|执行中|处理中|有?\s*\d+\s*[项个]?\s*(?:活跃|正在执行的)?任务|running|busy|active|working|\d+\s+tasks?)\s*[。.!！]?$')


def sentence(value):
    """Approved short copy only. Never turn an opaque identifier or a count into work."""
    line=printable(value,221)
    if not line or len(line)>220 or GENERIC.fullmatch(line) or re.fullmatch(r'[\w.:-]+',line,re.ASCII):
        return ''
    return line


def explanations(row,labels,issues):
    # New-style lists are authoritative. Don't fall back to an old job if a list is empty.
    items=row.get('tasks',[row['task']] if 'task' in row else [])
    if not isinstance(items,list) or len(items)>100 or ('count' in row and len(items)>row['count']):
        issues.append('task')
        return []
    result=[]
    for item in items:
        if isinstance(item,dict):
            code=item.get('code')
            line=labels.get(code,'') if isinstance(code,str) else ''
        else:
            line=sentence(item)
        if line:
            result.append(line)
        else:
            issues.append('task')
    return result


def project_record(raw,now=None,ttl=None):
    require(isinstance(raw,dict),'project 需要独立的阶段记录')
    result={}
    for key,limit in (('name',40),('stage',24),('summary',120),('done',160),('next',160)):
        if key in raw or key in ('stage','summary'):
            value=printable(raw.get(key),limit+1)
            require(0<len(value)<=limit and not GENERIC.fullmatch(value),'project 的 '+key+' 缺失或无效')
            result[key]=value
    if 'step' in raw or 'total' in raw:
        step,total=raw.get('step'),raw.get('total')
        require(type(step) is int and type(total) is int and 1<=step<=total<=1000,'阶段序号超出范围')
        result.update(step=step,total=total)
    if now is not None:
        at=raw.get('at')
        src=printable(raw.get('source'),80)
        require(src and type(at) is int and at>0 and -1500<=now-at<=ttl,'项目记录缺少来源或采样已过期')
        result.update(source=src,at=at)
    return result


def model_name(value):
    """A display identifier, never an endpoint, account, command line or raw provider record."""
    if not isinstance(value,str) or PRIVATE.search(value) or '..' in value or '//' in value:
        return ''
    return value if re.fullmatch(r'[\w][\w./+: -]{0,62}[\w+.-]|[\w]',value) else ''


# Resolve a whole team at once. Reserve explicit choices before matching jobs.
# A repeated legacy preference is a request, never permission to clone a colleague.
SPECIALTIES = (
    ('cat','design|illustrat|设计|美术|界面'), ('panda','check|test|review|验收|测试|审核|质检'),
    ('penguin','research|data|研究|分析|数据'), ('koala','copy|writ|edit|内容|文案|编辑'),
    ('horse','deploy|release|ops|运维|发布|部署'), ('fox','前端|frontend|web'),
    ('dog','后端|backend|接口'), ('owl','安全|审计|security'), ('mouse','文档|docs'),
    ('deer','产品|规划|plan'), ('raccoon','集成|integration'), ('tiger','性能|perf'),
    ('lamb','客服|support'), ('bunny','build|dev|engineer|开发|工程')
)


def assign_cast(staff,lead):
    pending=sorted(staff,key=lambda a:(a['id']!=lead,a['id']))
    free=list(AVATARS)
    def take(a,avatar):
        if avatar in free:
            a['avatar']=avatar
            pending.remove(a)
            free.remove(avatar)
    for a in pending[:]:
        take(a,a.get('avatar'))
    for a in pending[:]:
        if a['id']==lead:take(a,'bear')
        else:
            role=' '.join(a.get(k,'') for k in ('name','role','zone'))
            for avatar,pattern in SPECIALTIES:
                if avatar in free and re.search(pattern,role,re.I):
                    take(a,avatar)
                    break
    for a in pending[:]:
        take(a,free[0])


def validate(config):
    require(isinstance(config,dict),'office.json 须为对象')
    agents = config.get('agents')
    require(isinstance(agents,list) and 1<=len(agents)<=15,'请配置 1 至 15 个工位')
    seen, public = set(), []
    for i,a in enumerate(agents,1):
        require(isinstance(a,dict),f'工位 {i} 格式不正确')
        uid = a.get('id')
        require(isinstance(uid,str) and ID.fullmatch(uid) and uid not in seen,f'工位 {i} 的 id 无效或重复')
        seen.add(uid)
        clean = {k:printable(a.get(k),n) for k,n in [('name',32),('role',60),('zone',10),('task',80)]}
        require(clean['name'],f'工位 {i} 缺少可显示名称')
        # Short public captions only. No process arguments, executable paths or URLs.
        for k,n in (('post',16),('agent',32),('script',48)):
            if k not in a:continue
            v=printable(a[k],n)
            require(v and v==a[k] and '..' not in v and re.fullmatch(r'[\w][\w.+() ·-]*',v),
                    f'工位 {i} 的 {k} 请使用公开短名，不含路径、参数或账号')
            if k=='script':require(' ' not in v and a.get('program') is True,f'工位 {i} 请标明纯程序，脚本名不含参数')
            if k=='agent':require(not a.get('program'),f'工位 {i} 请区分 Agent 与纯程序')
            clean[k]=v
        if 'program' in a:
            require(type(a['program']) is bool and not (a['program'] and 'model' in a),f'工位 {i} 的程序标识与模型预设冲突')
            if a['program']:clean['program']=True
        if 'model' in a:
            require(model_name(a['model']),f'工位 {i} 需要可公开的模型短名')
            clean['model']=a['model']
        if 'avatar' in a:
            require(a['avatar'] in AVATARS,f'工位 {i} 形象无效')
            clean['avatar']=a['avatar']
        if 'color' in a:
            require(re.fullmatch(r'#[0-9a-fA-F]{6}',a['color']),f'工位 {i} 服装颜色无效')
            clean['color']=a['color']
        public.append(dict(clean,id=uid))
    lead=config.get('lead',agents[0]['id'])
    require(lead in seen,'lead 需要指向已有工位')
    for person in public:
        if not person.get('post'):
            person['post']='项目负责人' if person['id']==lead else (person['role'] or person['name'])[:16]
    assign_cast(public,lead)
    source=config.get('source')
    require(isinstance(source,dict) and source.get('type') in ('demo','file','http','adapter','collaboration','directory'),'请选择有效的 source.type')
    mode=source['type']
    poll,ttl=config.get('pollMs',1000),config.get('staleMs',8000)
    require(type(poll) is int and 300<=poll<=30000,'pollMs 范围 300–30000')
    require(type(ttl) is int and 2*poll<=ttl<=300000,'staleMs 须在两倍轮询间隔至 300000 毫秒之间')
    if mode!='demo':
        for person in public:
            person.pop('task',None)
    # Never return a file path, URL, adapter configuration or other private fields.
    result=dict(title=printable(config.get('title'),36) or 'Agent Office',
                sign=printable(config.get('sign'),10) or 'STUDIO', lead=lead,
                agents=public,pollMs=poll,staleMs=ttl,mode=mode,example=config.get('example') is True)
    if mode=='demo' and 'project' in config:
        result['project']=project_record(config['project'])
    return result


def task_labels(config):
    labels=config.get('taskLabels',{})
    require(isinstance(labels,dict) and all(ID.fullmatch(k) and sentence(v) for k,v in labels.items()),
            'taskLabels 需要有效的代码和通俗短句')
    return {k:sentence(v) for k,v in labels.items()}


def zone_readings(raw,cfg,now):
    """Optional project telemetry. Never discover hardware or infer seat states."""
    if not isinstance(raw,list) or len(raw)>32:return []
    zones={a.get('zone') for a in cfg['agents'] if a.get('zone')}
    readings={}
    for item in raw:
        if not isinstance(item,dict):continue
        zone,at=item.get('zone'),item.get('at')
        if not isinstance(zone,str) or zone not in zones:continue
        if zone in readings:
            readings[zone]=None
            continue
        readings[zone]=None
        if type(at) is not int or at<=0 or not -1500<=now-at<=cfg['staleMs']:continue
        src=printable(item.get('source'),48)
        if not src:continue
        row=dict(zone=zone,at=at,source=src)
        for key,lo,hi in (('cpu',0,100),('gpu',0,100),('temperature',-60,160)):
            v=item.get(key)
            if type(v) in (int,float) and lo<=v<=hi:row[key]=round(v,1)
        if len(row)>3:readings[zone]=row
    return [r for r in readings.values() if r]


def snapshot(raw,cfg,now=None,labels=None):
    now=now if now is not None else now_ms()
    require(isinstance(raw,dict) and type(raw.get('version')) is int and raw['version']==1,'需要 version 1')
    rows,events=raw.get('agents'),raw.get('events',[])
    require(isinstance(rows,list) and isinstance(events,list),'agents 和 events 需为数组')
    ids={a['id'] for a in cfg['agents']}
    mapped,issues={},[]
    for a in rows:
        if not isinstance(a,dict) or not isinstance(a.get('id'),str) or a['id'] not in ids:
            issues.append('unmapped');continue
        k=a['id']
        if k in mapped:
            mapped[k]=dict(id=k,state='unknown',reason='conflict',at=0)
            issues.append('conflict');continue
        at,state=a.get('at'),a.get('state')
        error=''
        # Counts can describe a queue, so require an explicit runtime state.
        if 'state' not in a:state='unknown'
        if type(at) is not int or not 0<at<=now+1500:
            at,error=0,'invalid'
        elif now-at>cfg['staleMs']:
            error='stale'
        elif state in ('running','idle','waiting') and not printable(a.get('source'),80):
            error='missing'
        elif state not in ('running','idle','waiting','unknown'):
            error='invalid'
        elif 'count' in a and (type(a['count']) is not int or not 0<=a['count']<=1000000
                 or state=='running' and not a['count'] or state in ('idle','waiting') and a['count']):
            error='conflict'
        if error:
            issues.append(error)
            mapped[k]=dict(id=k,state='unknown',reason=error,at=at)
            continue
        tasks=explanations(a,labels or {},issues) if state=='running' else []
        if state=='waiting':
            tasks=[sentence(a.get('waitingFor')) or ('我在等下一步处理' if a.get('waitKind')=='system' else '我在等人回复，才能继续')]
        mapped[k]=dict(id=k,state=state,at=at,source=printable(a.get('source'),80),
                       task=tasks[0] if tasks else '',tasks=tasks,
                       count=a.get('count') if state!='unknown' else None)
        if state!='unknown' and 'model' in a:
            model=model_name(a['model'])
            if model:mapped[k]['model']=model
            else:issues.append('model')
        if state=='waiting':
            mapped[k]['waitingFor']='system' if a.get('waitKind')=='system' else 'person'
    for k in ids-mapped.keys():
        mapped[k]=dict(id=k,state='unknown',at=0,reason='missing')
        issues.append('missing')
    accepted={}
    for e in events:
        if not isinstance(e,dict):
            issues.append('event');continue
        uid,a,b,t,kind=(e.get(k) for k in ('id','from','to','at','type'))
        if 'src' in e or 'dst' in e:
            if ('from' in e or 'to' in e) and (a,b)!=(e.get('src'),e.get('dst')):
                issues.append('conflict');continue
            a,b=e.get('src'),e.get('dst')
        text=printable(e.get('text'),450)
        if not (isinstance(uid,str) and re.fullmatch(r'[\w.:-]{1,96}',uid) and
                isinstance(a,str) and isinstance(b,str) and a in ids and b in ids and a!=b
                and type(t) is int and 0<t<=now+1500 and text and kind in ('dispatch','handoff','report','message')):
            issues.append('event');continue
        item=dict(id=uid,src=a,dst=b,at=t,type=kind,text=text)
        if e.get('play') is False:item['play']=False
        ref=printable(e.get('ref'),97)
        if ref and re.fullmatch(r'[\w.:-]{1,96}',ref):
            item['ref']=ref
        if uid in accepted and accepted[uid]!=item:
            issues.append('conflict');accepted[uid]=None
        else:
            accepted[uid]=item
    # For a same-millisecond commit, reverse insertion order too. Playback is oldest first.
    items=sorted((v for v in reversed(accepted.values()) if v),key=lambda x:x['at'],reverse=True)[:80]
    project=None
    if raw.get('project') is not None:
        try:
            project=project_record(raw['project'],now,cfg['staleMs'])
        except ValueError:
            issues.append('project')
    data=dict(now=now,agents=list(mapped.values()),events=items,project=project,issues=sorted(set(issues)))
    if 'metrics' in raw:data['metrics']=zone_readings(raw['metrics'],cfg,now)
    return data


def make_reader(source,folder,example=False,*,adapter=None):
    # Only adapters know a project's event vocabulary. The rest of the UI sees v1.
    aliases=source.get('eventTypes',{})
    # Older observer profiles had to translate a native dispatch to a handoff.
    if isinstance(aliases,dict) and aliases.get('dispatch')=='handoff':
        aliases={k:v for k,v in aliases.items() if k!='dispatch'}
    standard=('dispatch','handoff','report','message')
    require(type(aliases) is dict and len(aliases)<=64 and all(
        isinstance(k,str) and 0<len(k)<=60 and k==k.strip() and k not in standard and v in standard
        for k,v in aliases.items()),'事件映射表无效，不能覆盖标准类型')
    reader=_open_source(source,folder,example,adapter)
    def read():
        data=reader()
        require(isinstance(data,dict) and (example or not data.get('example')),'演示数据不能作为实况')
        if not aliases:return data
        translated=[]
        for event in data.get('events',[]):
            if type(event) is dict and isinstance(event.get('type'),str) and event['type'] in aliases:
                event=dict(event,type=aliases[event['type']])
            translated.append(event)
        return dict(data,events=translated)
    return read

def _open_source(source,folder,example,adapter):
    mode=source['type']
    if mode=='collaboration':
        path=folder/source['path']
        node=shutil.which('node')
        require(node and (BASE/'bridge.mjs').is_file(),'协作快照模式需要 Node.js 和 bridge.mjs')
        bindings=source.get('bindings')
        require(isinstance(bindings,list) and 1<=len(bindings)<=15,'请配置协作来源的工位映射')
        cache={}
        def read_collaboration():
            # Parse and size-limit before crossing the boundary. Never execute supplied commands.
            packet=read_file(path)
            require(example or not packet.get('example'),'样例数据不能作为实况来源')
            raw=json.dumps(dict(config=dict(bindings=bindings),packet=packet),ensure_ascii=False).encode()
            if raw!=cache.get('raw'):
                r=subprocess.run([node,str(BASE/'bridge.mjs')],input=raw,stdout=subprocess.PIPE,
                                 stderr=subprocess.DEVNULL,cwd=BASE,timeout=2,check=True)
                cache.update(raw=raw,packet=parse(r.stdout))
            # snapshot() still checks the original timestamps on every read.
            return cache['packet']
        return read_collaboration
    if mode=='directory':
        directory=folder/source['path']
        scope=source.get('scope')
        seats=source.get('seats',[])
        require(isinstance(scope,str) and ID.fullmatch(scope) and type(seats) is list and
                len(seats)<=15 and all(isinstance(k,str) and ID.fullmatch(k) for k in seats)
                and len(set(seats))==len(seats),'请指定单个项目 scope 和唯一的运行席 seats')
        def read_part(name):
            path=directory/name
            require(path.resolve()==path.absolute() and path.is_file(),'请使用当前项目下的普通文件')
            row=read_file(path)
            require(type(row) is dict and row.get('scope')==scope and not row.get('example'),'来源或项目不匹配')
            return row
        def read_directory():
            try:
                schedule=read_part('schedule.json')
                require(type(schedule.get('events',[])) is list,'缺少事件列表')
            except (OSError,ValueError,TypeError,RuntimeError):
                schedule={}
            rows=[]
            for k in seats:
                try:
                    row=read_part('agent-'+k+'.json')
                    if row.get('id')==k:rows.append(row)
                except (OSError,ValueError,TypeError,RuntimeError):pass
            return dict(version=1,agents=rows,events=schedule.get('events',[]),project=schedule.get('project'),
                        metrics=schedule.get('metrics',[]))
        return read_directory
    if mode=='file':
        path=folder/source['path']
        return lambda:read_file(path)
    if mode=='http':
        url=urlsplit(source['url'])
        require(url.scheme=='http' and url.hostname in ('localhost','127.0.0.1','::1')
                and not url.username and not url.password and not url.query and not url.fragment,
                'HTTP 只允许本机只读地址，不允许内嵌认证、查询参数或重定向')
        def read_http():
            conn=http.client.HTTPConnection(url.hostname,url.port or 80,timeout=2)
            try:
                conn.request('GET',url.path or '/',headers={'Accept':'application/json'})
                r=conn.getresponse()
                if r.status!=200:
                    raise ValueError('上游返回非 200')
                return parse(r.read(MAX_BYTES+1))
            finally:
                conn.close()
        return read_http
    if mode=='adapter':
        require(adapter and adapter.is_file() and adapter.suffix=='.py' and
                not adapter.resolve().is_relative_to(BASE.parent),'独立办公室需用 --adapter 显式指定包外的可信程序')
        spec=importlib.util.spec_from_file_location('local_adapter',adapter.resolve())
        module=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.read_snapshot
    raise ValueError('演示模式无需数据源')


class Stream:
    """One reader per server, shared across tabs. Slow calls expire independently."""
    def __init__(self,reader,cfg,labels):
        self.reader,self.cfg,self.labels=reader,cfg,labels
        self.lock=threading.Lock()
        self.last=-1e10
        self.result=None
        self.busy=False
        self.ready=threading.Event()

    def update(self):
        try:
            result=snapshot(self.reader(),self.cfg,labels=self.labels)
        except Exception:
            result=None
        with self.lock:
            self.result=result
            self.busy=False
            self.ready.set()

    def poll(self):
        with self.lock:
            if not self.busy and time.monotonic()-self.last>=self.cfg['pollMs']*.00085:
                self.last=time.monotonic()
                self.busy=True
                self.ready.clear()
                threading.Thread(target=self.update,daemon=True).start()
        self.ready.wait(.35)
        with self.lock:
            r=self.result
        return r if r and -1500<=now_ms()-r['now']<=self.cfg['staleMs'] else None


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        host='127.0.0.1:'+str(self.server.server_port)
        if self.headers.get('Host')!=host or self.headers.get('Origin','http://'+host)!='http://'+host or self.headers.get('Sec-Fetch-Site')=='cross-site':
            return self.send_error(403)
        name=self.path.split('?')[0]
        mime='application/json'
        if name=='/api/config':
            data=json.dumps(self.server.config,ensure_ascii=False).encode()
        elif name=='/api/snapshot' and self.server.stream:
            r=self.server.stream.poll()
            if r is None:
                return self.send_error(503,'No current reading')
            data=json.dumps(r,ensure_ascii=False).encode()
        else:
            key='index.html' if name=='/' else name[1:]
            if key in ASSETS:
                p=PUBLIC/key
                if p.resolve()!=p or not p.is_file():
                    return self.send_error(404)
            elif name=='/demo.html':
                p=BASE/'AgentOffice.html'
                if p.is_symlink() or not p.is_file():
                    return self.send_error(404)
            else:
                return self.send_error(404)
            data=p.read_bytes()
            mime=MIME.get(p.suffix,'text/plain')
        self.send_response(200)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Cross-Origin-Resource-Policy','same-origin')
        self.send_header('X-Content-Type-Options','nosniff')
        policy="default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; img-src 'self' data: blob:; connect-src 'self' blob: https://api.open-meteo.com https://geocoding-api.open-meteo.com; style-src 'self' 'unsafe-inline'"
        if name=='/demo.html':
            policy="default-src 'none'; script-src data: 'unsafe-inline'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'"
        self.send_header('Content-Security-Policy',policy)
        self.end_headers()
        try:
            self.wfile.write(data)
        except (ConnectionResetError,BrokenPipeError):
            pass


def main():
    args=argparse.ArgumentParser(description='Agent Office local dashboard')
    args.add_argument('--config',type=Path,default=BASE.parent/'examples/office.json')
    args.add_argument('--adapter',type=Path,help='仅在 adapter 模式加载明确指定的可信包外程序')
    args.add_argument('--port',type=int,default=0,help='0 = choose a free local port')
    args.add_argument('--open',action='store_true')
    args.add_argument('--check',action='store_true')
    opts=args.parse_args()
    source_is_custom=False
    try:
        raw=read_file(opts.config)
        config=validate(raw)
        labels=task_labels(raw)
        source_is_custom=config['mode']=='adapter'
        reader=None if config['mode']=='demo' else make_reader(raw['source'],opts.config.resolve().parent,config['example'],adapter=opts.adapter)
        if opts.check:
            print('mode',config['mode'],'seats',len(config['agents']))
            if reader:
                data=snapshot(reader(),config,labels=labels)
                print('valid counts',sum(a['state']!='unknown' for a in data['agents']),'events',len(data['events']),'issues',data['issues'])
                if data['issues'] or all(a['state']=='unknown' for a in data['agents']):
                    return 2
            return 0
    except Exception as err:
        print('请检查配置和数据源。',str(err) if type(err) is ValueError and not source_is_custom else type(err).__name__)
        return 2
    with ThreadingHTTPServer(('127.0.0.1',opts.port),Handler) as server:
        server.config=config
        server.stream=Stream(reader,config,labels) if reader else None
        address='http://127.0.0.1:'+str(server.server_port)+'/'
        print('Agent Office  '+address+'  ['+config['mode']+']',flush=True)
        if opts.open:
            threading.Timer(.35,webbrowser.open,args=(address,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


if __name__=='__main__':
    raise SystemExit(main())
