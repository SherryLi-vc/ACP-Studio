"""Data-only constraints and graph effects. No project discovery or code execution."""
import json, re
from decimal import Decimal
from fractions import Fraction
from . import contract as C
from .build import digest, need, clean_path, encode

def descendants(p, seeds):
    found=set(seeds)
    for _ in p['tasks']:
        extra={t['id'] for t in p['tasks'] if found.intersection(t['deps'])}-found
        if not extra:break
        found.update(extra)
    return found

def decisions(p,t):
    return {k:v for k,v in p.get('decisions',{}).items()
            if t['id'] in descendants(p,v['readers'])}

def context(p,t):
    return digest([p['id'],p['version'],t['id'],decisions(p,t)])

def valid_id(k):
    return type(k) is str and re.fullmatch('[a-zA-Z][a-zA-Z0-9_.-]{0,47}',k)

def decision(p,d,at):
    ids={t['id'] for t in p['tasks']}
    need(type(d) is dict and {'id','value','readers'}<=d.keys()<={'id','value','readers','owner','kind','priority','source','scopeReason','reviewer','rationale','intent'},'请填写约定、内容和涉及的工位')
    k=d['id']
    need(valid_id(k) and k not in ('prototype','constructor'),'约定编号须为英文字母开头')
    v=d['value']
    need(type(v) is str and 0<len(v.strip())<=240 and v.isprintable(),'约定内容不能为空或超过 240 字')
    readers=d['readers']
    need(type(readers) is list and readers and len(set(readers))==len(readers) and set(readers)<=ids,'约定关联的工位无效')
    owner=d.get('owner','lead')
    need(owner=='lead' or owner in readers,'责任人须是主控或受影响席')
    old=p['decisions'].get(k,{})
    row=dict(value=v.strip(),readers=sorted(readers),owner=owner)
    if p.get('protocol'):
        from .requirements import definition
        definition(p,d,old,row)
    need(any(old.get(f)!=x for f,x in row.items() if f!='history') or old.get('dispute'),'约定没有变化')
    row.update(version=old.get('version',0)+1,at=at)
    p['decisions'][k]=row
    need(len(p['decisions'])<=24,'约定数量超过上限')
    return set(readers)|set(old.get('readers',[]))

def resource(t):
    return t.get('resource',t['id'])

def gate(p,t,ready):
    if p.get('preparing') or not C.confirmed(p,t):return '等主控确认需求、素材和验收标准'
    if p['phase']!='active':return '项目当前不可领取'
    if t['state']=='BLOCKED':return t['reason'] or '等待确认'
    if t['state']!='READY' or t['lease']:return '已领取或已交付'
    if t['attempts']>=3 or p['total']>=p['cap']:return '已达执行上限，请主控复盘或拆分任务'
    if any(d.get('dispute') for d in decisions(p,t).values()):return '约定有异议，等主控裁决'
    if t['id'] not in ready:return '等待前置成果通过核对'
    for other in p['tasks']:
        if (t['owner']==other['owner'] and (other['lease'] or other.get('remote'))) or (other.get('stop') or {}).get('owner')==t['owner']:
            return '正在等执行人 '+t['owner']+' 结束上一项工作'
        if ((resource(other)==resource(t) and (other['lease'] or other.get('remote'))) or
            (other.get('stop') or {}).get('resource')==resource(t)):
            return '正在等'+other['name']+'释放资源'
    if sum(bool(i['lease'] or i.get('remote')) for i in p['tasks'])>=p.get('parallel',8):return '正在等可用的并发名额'
    return ''

def check_selector(r,scopes):
    name=clean_path(r['file'])
    need('/' in name and name.split('/')[0] in scopes,'验收文件超出本席或直接依赖范围')
    keys=r.get('keys',[])
    need(type(keys) is list and len(keys)<=8 and all(type(k) is str and 0<len(k)<=80 for k in keys),'JSON 字段路径无效')

def validate(p):
    scopes={t['id']:t['scope'] for t in p['tasks']}
    for t in p['tasks']:
        need(valid_id(resource(t)) or resource(t)==t['id'] or re.fullmatch('[a-zA-Z0-9_-]{1,48}',resource(t)),'资源名无效')
        rules=t['checks']
        need(type(t['probe']) is bool and type(rules) is list and len(rules)<=16 and len(encode(rules))<=8192,'检查配置无效')
        for r in rules:
            need(type(r) is dict and {'file','type'}<=r.keys()<={'file','keys','type','equals','decision','source','ratio','variants','nonblank'},'验收规则字段无效')
            check_selector(r,[t['scope']])
            need(r['type'] in ('integer','number','string','boolean','text'),'不支持的验收类型')
            need(r['type']!='text' or not r.get('keys'),'纯文本不支持字段路径')
            need(len({'equals','decision','source'}&r.keys())<=1,'每条规则只支持一个比较目标')
            if 'nonblank' in r:
                need(r['nonblank'] is True and r['type'] in ('string','text'),'仅字符串或文本可以要求非空白')
            if 'equals' in r:
                v=r['equals']
                if r['type'] in ('integer','number'):
                    need(exact(v,r['type']=='integer') is not None,'无效或不精确的预期数值，请传原始十进制文本')
                else:
                    need(type(v) is (bool if r['type']=='boolean' else str),'预期值与规则类型不符')
            if 'decision' in r:need(r['decision'] in decisions(p,t) and decisions(p,t)[r['decision']].get('kind','value')=='value' and r['type'] in ('string','text'),'须订阅本条文本约定')
            if 'variants' in r:
                table=r['variants']
                need(p.get('protocol')==4 and r['type']=='text' and 'decision' in r and type(table) is dict
                     and 1<=len(table)<=32 and all(type(k) is str and type(v) is str and v.strip() for k,v in table.items())
                     and decisions(p,t)[r['decision']]['value'] in table,'请为当前约定配置固定文本对照')
            if 'source' in r:
                s=r['source']
                need(type(s) is dict and {'file'}<=s.keys()<={'file','keys'},'来源字段无效')
                check_selector(s,[scopes[d] for d in t['deps']])
            if 'ratio' in r:
                q=r['ratio']
                need('source' in r and r['type'] in ('integer','number') and type(q) is list and len(q)==2
                     and all(type(x) is int and abs(x)<=10**9 for x in q) and q[1]>0 and q[0]!=0,'比例须为非零整数分子和正分母')

        if p.get('protocol')==4:
            from .requirements import outputs
            outputs(t)
            from .targets import validate as validate_targets
            validate_targets(t.get('targets',[]))

def unique(pairs):
    need(len(dict(pairs))==len(pairs),'重复 JSON 字段')
    return dict(pairs)

def parse_configuration(data):
    """Preserve JSON number lexemes for equality rules before float conversion."""
    class Literal(str):pass
    def object_record(items):
        row=unique(items)
        for k,v in row.items():
            if type(v) is Literal:
                if k=='equals' and row.get('type')=='number':
                    row[k]=str(v)
                else:
                    need(False,'配置中的小数仅用于数值比对，请核对字段')
            elif k=='equals' and type(v) is int and abs(v)>9007199254740991 and row.get('type') in ('integer','number'):
                row[k]=str(v)
        return row
    def reject(v):raise ValueError('不接受非有限数值')
    root=json.loads(data,parse_float=Literal,parse_constant=reject,object_pairs_hook=object_record)
    # Lists such as keys, ratio and task identifiers must not silently turn numbers into strings.
    def check(x):
        need(type(x) is not Literal,'列表不接受小数，请核对字段')
        if isinstance(x,list):
            for v in x:check(v)
        if isinstance(x,dict):
            for v in x.values():check(v)
    check(root)
    return root

def exact(v,integer=False):
    if type(v) is int:return v if numeric(v) else None
    if type(v) is not str or len(v)>280:return None
    pattern=r'-?(?:0|[1-9][0-9]*)'
    if not integer:pattern+=r'(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?'
    if not re.fullmatch(pattern,v):return None
    try:
        d=Decimal(v)
        return d if numeric(d) else None
    except ArithmeticError:return None

def numeric(x):
    if type(x) not in (int,Decimal,float):return False
    d=Decimal(str(x))
    return d.is_finite() and len(d.as_tuple().digits)<=128 and abs(d.as_tuple().exponent)<=128

def extract(files,r):
    text=files[r['file']]
    if r.get('type')=='text':return text
    obj=json.loads(text,object_pairs_hook=unique,parse_float=Decimal,
                   parse_constant=lambda v:need(False,'无效数字'))
    for k in r.get('keys',[]):obj=obj[k]
    return obj

def match(p,t,files,r):
    value=extract(files,r)
    kind=r['type']
    if kind in ('integer','number'):
        if not numeric(value) or kind=='integer' and type(value) is not int:return False
    elif type(value) is not (bool if kind=='boolean' else str):return False
    if r.get('nonblank') and not value.strip():return False
    if 'source' in r:
        expected=extract(files,r['source'])
    elif 'decision' in r:
        expected=decisions(p,t)[r['decision']]['value']
        if 'variants' in r:expected=r['variants'][expected]
    elif 'equals' in r:expected=r['equals']
    else:return True
    if kind in ('integer','number'):
        if 'equals' in r and p.get('protocol')==4:
            expected=exact(expected,kind=='integer')
        a,b=r.get('ratio',[1,1])
        return numeric(expected) and Fraction(str(value))*b==Fraction(str(expected))*a
    return type(value)==type(expected) and value==expected

def evaluate(p,t,files):
    combined={k:v for i in p['tasks'] if i['id'] in t['deps'] for k,v in i['result']['files'].items()}
    combined.update(files)
    checks=[]
    for n,r in enumerate(t['checks'],1):
        try:status='PASS' if match(p,t,combined,r) else 'FAIL'
        except (ValueError,TypeError,LookupError,ArithmeticError,RecursionError):status='UNKNOWN'
        checks.append(dict(index=n,file=r['file'],status=status))
    return checks

def validate_result(p,t,r):
    C.validate(p,t)
    if p.get('protocol'):
        from .requirements import validate as validate_items
        validate_items(p,t,r)
    need(r['context']==context(p,t) and r['checks']==evaluate(p,t,r['files']),'约定或验收输入已变化')
    for c in r['checks']:
        need(c['status']=='PASS','第 %d 条检查未通过，请查看文件并退回修正'%c['index'])
    if decisions(p,t):
        need(r['adoption'].get('context')==r['context'] and r['adoption'].get('turn')==t['turn'],'本轮未采纳最新约定')
    if t['probe']:
        proof=t.get('proof') or {}
        if p.get('protocol')==4:
            from .requirements import controls
            binding=digest([p['id'],t['id'],t['seal'],p['verifier']])
            inputs={n:v for dep in p['tasks'] if dep['id'] in t['deps'] for n,v in dep['result']['files'].items()}
            need(proof.get('binding')==binding and digest(proof.get('controls'))==digest([v for v,_ in controls(binding,t,inputs)]),
                 '缺少本轮缺件、错值或前置输入的明确反证')
        if p.get('protocol'):need(proof.get('missingArtifact')=='REJECTED','入口程序未拦下缺件对照')
        need(proof.get('seal')==t['seal'] and proof.get('verifier')==p['verifier'] and
             proof.get('status')=='PASS','真实入口验证缺失或失败，无法放行')

def open_issues(p,t):
    return [i for i in p.get('issues',[]) if i['task']==t['id'] and i['state'] not in ('CLOSED','SUPERSEDED')]

def snapshot(p,t):
    return dict(context=context(p,t),decisions=decisions(p,t),cursor=len(p['changes']),
                pending=[dict(id=f['id'],reason=f['reason']) for f in open_issues(p,t)])

def constraints(p,t):
    from .requirements import outputs
    extra=[outputs(t),t.get('targets',[])] if p.get('protocol')==4 else []
    return [context(p,t),t['checks'],t['probe'],p['verifier'] if t['probe'] else '',resource(t)]+([t['assets']] if t.get('assets') else [])+C.constraints(p,t)+extra

