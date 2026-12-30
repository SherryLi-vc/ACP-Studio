"""Decode an explicitly selected, external, data-only profile. No discovery or code loading."""
import re
from pathlib import Path
from src.build import need,digest
from src import engine
from office.office import AVATARS
from . import studio

ROOT=Path(__file__).resolve().parents[1]
IDENTIFIER=re.compile('[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}')

def outside(path):
    path=Path(path).resolve()
    need(not path.is_relative_to(ROOT),'项目配置请保存在 ACP 软件包之外')
    return path

def initialize(path):
    file=outside(path)
    file.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    with file.open('xb') as f:
        f.write((ROOT/'examples/project.json').read_bytes())

def fields(obj,required,optional=()):
    need(type(obj) is dict and set(required)<=set(obj)<=set(required)|set(optional),
         '项目字段缺失或未获支持，请对照 examples/project.json')

def identifier(x):
    need(type(x) is str and IDENTIFIER.fullmatch(x),'项目键或资源名格式错误')
    return x

def check_text(text,n):
    need(type(text) is str and text==text.strip() and 0<len(text)<=n and text.isprintable(),
         '工位文字为空、包含控制字符或太长')

def read_profile(file):
    need(file.is_file(),'请选择普通项目配置文件')
    with file.open('rb') as f:raw=f.read(1048577)
    need(len(raw)<=1048576,'项目配置超过 1 MiB')
    return engine.P.parse_configuration(raw.decode('utf-8-sig'))

class Profile:
    def __init__(self,path,verifier=''):
        file=outside(path)
        data=read_profile(file)
        fields(data,('schema','key','project'),('office','resources','maxParallel'))
        need(type(data['schema']) is int and data['schema']==1,'只支持项目格式 1')
        self.key=identifier(data['key'])
        self.namespace=digest([str(file),self.key])[:32]
        self.identity=digest({k:v for k,v in data.items() if k!='office'})
        self.limit=data.get('maxParallel',2)
        need(type(self.limit) is int and 1<=self.limit<=2,'并发上限为 1 或 2')
        spec=data['project']
        fields(spec,('name','goal','accept','avoid','tasks'),('decisions','prepare','origin','assurance'))
        need(type(spec['tasks']) is list,'分工必须为列表')
        for task in spec['tasks']:
            fields(task,('id','name','task'),('deps','scope','checks','probe','assignee','requiredFiles','inspectionReason','targets'))
            for key in ('id','name','task'):
                need(type(task[key]) is str and task[key]==task[key].strip(),'分工格式不正确')
            need(type(task.get('deps',[])) is list and all(type(k) is str for k in task.get('deps',[])),'前置项须为标识列表')
        self.resources=data.get('resources',{})
        need(type(self.resources) is dict,'资源清单须为对象')
        self.spec=dict(spec,mode='custom',parallel=self.limit,verifier=verifier,
                       tasks=[dict(t,resource=self.resources.get(t['id'],t['id'])) for t in spec['tasks']])
        p=engine.plan(self.spec)
        ids={t['id'] for t in p['tasks']}
        self.resources=data.get('resources',{})
        fields(self.resources,(),ids)
        for value in self.resources.values():identifier(value)
        self.office=data.get('office',{})
        fields(self.office,(),('seats','sign','title'))
        seats=self.office.get('seats',{})
        fields(seats,(),ids|{'lead','audit'})
        for key,n in (('title',36),('sign',10)):
            if key in self.office:check_text(self.office[key],n)
        for k,seat in seats.items():
            fields(seat,(),{'zone','role','avatar','color','model','post'}|({'program','script','agent'} if k in ids else {'agent'} if k=='lead' else set())|({'name'} if k in ('lead','audit') else set()))
            for field,size in (('name',16),('zone',10),('role',60)):
                if field in seat:check_text(seat[field],size)
            if 'program' in seat:
                need(type(seat['program']) is bool and not (seat['program'] and 'model' in seat),'程序工位不能同时配置模型')
            if 'color' in seat:
                need(type(seat['color']) is str and re.fullmatch('#[0-9a-fA-F]{6}',seat['color']),'服装颜色无效')
            if 'avatar' in seat:need(seat['avatar'] in AVATARS,'工位形象无效')
        team=studio.config(p,self.office)['agents']
        need(len({r['name'] for r in team})==len(team),'成员名称必须唯一')

    def directory(self,base):
        root=outside(base)
        expected=root/'profiles'/self.namespace
        need(expected.resolve()==expected,'项目数据目录不能通过链接复用')
        return expected

    def register(self,store):
        # Stable idempotency key. Refuse edited definitions for an existing namespace.
        body=dict(self.spec,profileDigest=self.identity)
        try:return store.create(body,request=self.namespace,initialize=lambda p:studio.seat_plan(p,self.office))
        except ValueError as err:
            if '同号请求' in str(err):
                raise ValueError('项目定义已变更。请恢复原配置再在页面变更目标，或另用一个 key 建独立项目。') from None
            raise
