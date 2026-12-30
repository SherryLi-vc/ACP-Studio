"""Operator-defined obligations. No text inference and no execution of submitted data."""
import json
from .build import need,digest,encode

def definition(p,d,old,row):
    from .engine import line
    kind=d.get('kind',old.get('kind','value'))
    need(kind in ('value','forbidKey','manual') and old.get('kind',kind)==kind,
         '约定类型不可降级，新增要求请另设编号')
    priority=d.get('priority',old.get('priority',1))
    need(type(priority) is int and 1<=priority<=9,'优先级须为 1 至 9')
    row.update(kind=kind,priority=priority,source=line(d.get('source',old.get('source',p['origin'])),600))
    intent=d.get('intent',old.get('intent'))
    if intent is not None:
        allowed={'objective','modality','object','exception','scope','idle'}
        need(type(intent) is dict and set(intent)==allowed and intent['modality'] in ('require','forbid','allow'),
             '规范化意图须包含目标、极性、对象、例外、范围和闲置规则')
        row['intent']={k:line(s,120) for k,s in intent.items()}
        # An annotated exception is context only. It never relaxes any program check.
    if kind=='manual':
        row.update(reviewer=line(d.get('reviewer',old.get('reviewer')),48),
                   rationale=line(d.get('rationale',old.get('rationale')),200))
    else:need(not {'reviewer','rationale'} & d.keys(),'可机验项不允许人工豁免')
    if kind=='forbidKey':
        row.update(scopeReason=line(d.get('scopeReason'),200))
    else:need('scopeReason' not in d,'请核实约定类型')
    if old:
        row['history']=old.get('history',[])+[{k:v for k,v in old.items() if k not in ('history','dispute')}]
        need(len(row['history'])<=32 and len(encode(row))<12000,'约定变更过多，请另建阶段')

def mapping(p,t):
    from .policy import decisions
    rows={}
    for k,d in decisions(p,t).items():
        rules=[i for i,r in enumerate(t['checks'],1) if r.get('decision')==k]
        kind=d.get('kind','value')
        rows[k]=dict(method=kind,version=d['version'],owner=d['owner'],rules=rules,
                     covered=kind!='value' or bool(rules))
    return rows

def outputs(t):
    """A closed set of mandatory paths. Additional files remain subject to all negative rules."""
    from .build import clean_path
    declared=t.get('requiredFiles',[])
    need(type(declared) is list and len(declared)<=48,'每项最多声明 48 个必要文件')
    need(all(type(name) is str for name in declared) and len(set(declared))==len(declared),'必要文件名重复或无效')
    required=sorted(set(declared)|{r['file'] for r in t['checks']})
    need(len(required)<=48 and len(encode(required))<=8192,'必要文件清单过长')
    seen=set()
    for name in required:
        k=clean_path(name).casefold()
        need(name.startswith(t['scope']+'/') and all(k!=v and not k.startswith(v+'/') and
             not v.startswith(k+'/') for v in seen),'必要文件超出工位或路径冲突')
        seen.add(k)
    reason=t.get('inspectionReason','')
    need(type(reason) is str and ('inspectionReason' not in t or
        0<len(reason.strip())<=200 and reason.isprintable()),'纯检查任务必须声明用途')
    return dict(required=required,inspectionReason=reason)

def freeze(p,t):
    rows=mapping(p,t)
    for k,r in rows.items():
        need(r['covered'],t['name']+' · '+k+' 缺少直接关联的值检查，请先添加检查')
    if p.get('protocol')==4:
        out=outputs(t)
        negative_only=bool(rows) and all(r['method']=='forbidKey' for r in rows.values())
        if out['inspectionReason']:
            need(negative_only and out['required'],'纯检查任务须指定检查对象、范围和禁令')
        if negative_only:
            need(out['inspectionReason'] or any({'source','equals'} & r.keys() for r in t['checks']),
                 t['name']+' 禁令不能证明成果已实现，请补充正向比对或明确纯检查范围')
    if p['assurance']=='strict':
        need(rows or any({'source','equals'}&r.keys() for r in t['checks']),
             t['name']+' 缺少逐项比对依据，入口程序和格式检查不能单独放行')
    return rows

def negative(files,key):
    def visit(pairs):
        need(len(dict(pairs))==len(pairs),'重复字段')
        if any(k==key for k,v in pairs):found.append(True)
        return dict(pairs)
    found=[]
    try:
        for name,data in files.items():
            if not name.lower().endswith('.json'):return 'UNKNOWN'
            root=json.loads(data,object_pairs_hook=visit,parse_constant=lambda x:need(False,'无效数字'))
            if type(root) not in (dict,list):return 'UNKNOWN'
    except (ValueError,RecursionError):return 'UNKNOWN'
    return 'FAIL' if found else 'PASS'

def proofs(p,t,r):
    rows=mapping(p,t)
    for key,row in rows.items():
        d=p['decisions'][key]
        method=row['method']
        if method=='forbidKey':status=negative(r['files'],d['value'])
        elif method=='manual':status='REVIEW'
        else:
            marks={r['checks'][i-1]['status'] for i in row['rules']}
            status='PASS' if marks=={'PASS'} else 'FAIL' if 'FAIL' in marks else 'UNKNOWN'
        row.update(status=status,artifact=r['hash'],basis=digest(d))
    return rows

def validate(p,t,r):
    if p.get('protocol')==4:
        from .targets import evidence
        need(digest(evidence(t,r))==digest(r.get('targetProofs')),'本轮要求的制品证据缺失或变化')
        out=outputs(t)
        need(t['criteria'].get('outputs')==out and all(r['files'].get(n,'').strip()
             for n in out['required']),'必要交付文件缺失、为空或清单变化')
    rows=proofs(p,t,r)
    need(t['criteria']['requirements']==freeze(p,t) and rows==r.get('requirements'),'逐项证据与本轮任务书不一致')
    for k,row in rows.items():
        need(row['status'] in ('PASS','REVIEW'),k+' 缺证或检查失败')
        if t['state']=='ACCEPTED' and row['method']=='manual':
            from .contract import pair
            note=t['reviews'][k]
            pair(note['observed'])
            need(note['seal']==t['seal'] and note['reviewer']==p['decisions'][k]['reviewer']
                 and note['basis']==row['basis'] and note['at']>=r['at'],'缺少本轮指定人员复核记录')

def record(p,t,notes,at):
    from .contract import pair
    keys={k for k,v in t['result']['requirements'].items() if v['method']=='manual'}
    need(type(notes) is dict and set(notes)==keys,'请按要求编号提供指定人核对记录')
    records={}
    for k in keys:
        d=p['decisions'][k]
        need(notes[k].get('reviewer')==d['reviewer'],'核对人不匹配')
        records[k]=dict(seal=t['seal'],at=at,reviewer=d['reviewer'],basis=digest(d),
                        observed=pair(notes[k].get('observed')))
    t['reviews']=records

def references(p):
    """Flag exact cross-scope paths for review only. Never mutate the DAG."""
    import re
    rows=[]
    for t in p['tasks']:
        for path,body in (t.get('result') or {}).get('files',{}).items():
            for parent in p['tasks']:
                k=parent['id']
                if k==t['id'] or k in t['deps']:continue
                if re.search(r'(?<![\w.-])'+re.escape(parent['scope'])+r'/[\w.-]+',body):
                    rows.append(dict(task=t['id'],file=path,possibleInput=k))
    return rows


def alternate(text,selector,*,drop=False):
    """Violate the selected predicate, preserving unrelated JSON values."""
    from decimal import Decimal
    from .policy import unique
    shape='type' in selector and not {'source','decision','equals'} & selector.keys()
    if selector.get('type')=='text' and shape:return ' '
    if selector.get('type')=='text':return 'other' if text!='other' else 'changed'
    data=json.loads(text,parse_float=Decimal,object_pairs_hook=unique)
    def substitute(value):
        if shape:return ' ' if selector.get('nonblank') else None
        if type(value) is str:return 'other' if value!='other' else 'changed'
        if type(value) is bool:return not value
        if type(value) in (int,Decimal):return 0 if value else 1
        return None if value is not None else False
    def render(v):
        if isinstance(v,Decimal):return str(v)
        if isinstance(v,list):return '['+','.join(map(render,v))+']'
        if isinstance(v,dict):return '{'+','.join(render(k)+':'+render(v[k]) for k in sorted(v))+'}'
        return json.dumps(v,ensure_ascii=False,allow_nan=False)
    path=selector.get('keys',[])
    if not path:return render(substitute(data))
    node=data
    for k in path[:-1]:node=node[k]
    if drop:del node[path[-1]]
    else:node[path[-1]]=substitute(node[path[-1]])
    return render(data)

def substitutions(raw,rule):
    """Replace only the selected scalar token. Retain all other bytes."""
    import re
    from decimal import Decimal,localcontext
    decoder=json.JSONDecoder(parse_float=Decimal)
    space=re.compile(r'\s*')
    def skip(i):return space.match(raw,i).end()
    start=skip(0)
    for part in rule.get('keys',[]):
        need(raw[start]=='{','字段容器不是对象')
        pos=skip(start+1)
        while True:
            key,end=decoder.raw_decode(raw,pos)
            start=skip(skip(end)+1)
            if key==part:break
            pos=skip(decoder.raw_decode(raw,start)[1])
            need(raw[pos]==',','字段不存在')
            pos=skip(pos+1)
    value,end=decoder.raw_decode(raw,start)
    def put(token):return raw[:start]+token+raw[end:]
    comparison=bool({'equals','source','decision'} & rule.keys())
    if comparison and type(value) in (int,Decimal):
        with localcontext() as ctx:
            ctx.prec=132
            number=Decimal(value)
            unit=Decimal((0,(1,),number.as_tuple().exponent))
            yield 'lower',put(str(number-unit))
            yield 'upper',put(str(number+unit))
    elif comparison:
        yield 'sameLayout',put('false' if value is True else 'true' if value is False else
                               '"unexpected"' if value!='unexpected' else '"unexpected2"')
    if rule['type']=='string':
        yield 'asNumber',put('7')
        yield 'asBoolean',put('false')
        yield 'asList',put('[]')
    elif rule['type'] in ('number','integer','boolean'):
        yield 'asString',put(json.dumps(raw[start:end]))

def equivalent(raw):
    import re
    compact=re.sub(r'"(?:[^"\\]|\\.)*"|\s+',lambda m:'' if m[0].isspace() else m[0],raw)
    return compact if compact!=raw else ' '+raw

def controls(binding,t,inputs):
    """The host sees the changed data and binding, never the expected reason."""
    original=t['result']['files']
    def sample(case,path,index,data,reason):
        key=digest([binding,case,path,index,digest(data)])
        return dict(case=case,path=path,index=index,binding=key,reject=reason),data
    yield sample('empty','',0,{},'MISSING_ARTIFACT')
    targets=t.get('criteria',{}).get('outputs',{}).get('required') or []
    for name in sorted(targets):
        if len(original)>1:
            yield sample('missing',name,0,{n:v for n,v in original.items() if n!=name},'MISSING_ARTIFACT')
        rules=[(i,c) for i,c in enumerate(t['checks'],1) if c['file']==name]
        for i,rule in rules or [(0,None)]:
            changed=dict(original)
            changed[name]=alternate(original[name],rule) if rule else ' '
            yield sample('changed',name,i,changed,'INVALID_ARTIFACT')
            if rule and rule['type']!='text' and not {'equals','source','decision'} & rule.keys():
                if rule.get('nonblank'):
                    wrong=alternate(original[name],dict(rule,nonblank=False))
                    yield sample('wrongType',name,i,{**original,name:wrong},'INVALID_ARTIFACT')
                if rule.get('keys'):
                    absent=alternate(original[name],rule,drop=True)
                    yield sample('missingKey',name,i,{**original,name:absent},'INVALID_ARTIFACT')
        for i,rule in rules:
            if rule['type']=='text':continue
            for label,value in substitutions(original[name],rule):
                yield sample(label,name,i,{**original,name:value},'INVALID_ARTIFACT')
        if rules and all(rule['type']!='text' for _,rule in rules):
            yield sample('equivalent',name,0,{**original,name:equivalent(original[name])},'')
    for i,rule in enumerate(t['checks'],1):
        if 'source' not in rule:continue
        source=rule['source']
        name=source['file']
        changed={name:alternate(inputs[name],source)}
        yield sample('stale',name,i,changed,'STALE_INPUT')
