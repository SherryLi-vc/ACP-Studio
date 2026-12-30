"""Bind owner-specified obligations to concrete checks. Never infer intent from prose."""
from .build import need, digest, encode
from copy import deepcopy
import re

def validate(rows):
    need(type(rows) is list and len(rows)<=16 and len(encode(rows))<=24576,'每席最多 16 个关键要求，清单上限 24 KiB')
    seen=set()
    for item in rows:
        need(type(item) is dict and {'id','basis','rule'}<=item.keys()<={'id','basis','rule','unit','consumer'},'要求须提供编号、依据及独立期望规则')
        k=item['id']
        need(type(k) is str and re.fullmatch('[a-zA-Z][a-zA-Z0-9_.-]{0,47}',k) and k not in seen,'要求编号无效或重复')
        seen.add(k)
        for label in ('unit','consumer'):
            if label in item:
                text=item[label]
                need(type(text) is str and text.isprintable() and text.strip() and len(text)<=80,'单位或消费方说明无效')
        basis=item['basis']
        need(type(basis) is str and basis.isprintable() and basis.strip() and len(basis)<=240,'请注明对应的业务要求')
        need(type(item['rule']) is dict and {'type','file'}<=item['rule'].keys(),'要求缺少制品路径或类型')
    return rows

def identity(rule):
    # Compare predicates, not display labels or JSON spellings.
    from fractions import Fraction
    r=dict(rule,keys=rule.get('keys',[]))
    if 'source' in r:
        r['source']=dict(r['source'],keys=r['source'].get('keys',[]))
        r['ratio']=str(Fraction(*r.get('ratio',[1,1])))
    if 'equals' in r and r['type'] in ('integer','number'):
        r['equals']=str(Fraction(str(r['equals'])))
    return digest(r)

def bind(p,t,extra,expectations=None):
    locked=validate(t.get('targets',[]))
    rows=deepcopy(locked+validate(extra))
    validate(rows)
    index=[]
    covered=set()
    if expectations is not None:
        need(type(expectations) is list and len(expectations)==len(rows),
             '未逐项确认独立业务预期，请填写每项的范围、字段与取值')
    predicates=set()
    for n,row in enumerate(rows):
        if expectations is not None:
            from .policy import parse_configuration
            item=expectations[n]
            if type(item) is dict and set(item)=={'id','spec'}:
                need(type(item['spec']) is str,'预期须为 JSON 文本')
                entry=parse_configuration(item['spec'])
                need(type(entry) is dict and {'kind','rule'}<=entry.keys()<={'kind','rule','unit','consumer'},'请独立填写预期范围和完整规则')
                item=dict(entry,id=item['id'])
            need(type(item) is dict and set(item)==(row.keys()-{'basis'})|{'kind'} and item['id']==row['id']
                 and type(item['rule']) is dict,'独立预期的编号或结构不符')
            need(all(item.get(k)==row.get(k) for k in ('unit','consumer')),'独立预期与登记的单位或消费方不符')
            scope='value' if {'equals','source','decision'} & item['rule'].keys() else 'shape'
            need(item['kind']==scope and digest(item['rule'])==digest(row['rule']),
                 row['id']+' 独立预期和登记规则不符，结构检查不能代替业务取值')
            row['rule']=deepcopy(item['rule'])
        hits=[i for i,rule in enumerate(t['checks'],1) if digest(rule)==digest(row['rule'])]
        need(hits,t['name']+' · '+row['id']+' 缺少匹配检查，请核对路径、字段、类型、预期及来源')
        pred=identity(row['rule'])
        need(pred not in predicates,'不同要求不能复用相同谓词，请合并同义要求或补齐独立比对')
        predicates.add(pred)
        covered.update(hits)
        index.append(dict(id=row['id'],rules=hits))
    if p['assurance']=='strict' or rows:
        need(covered==set(range(1,1+len(t['checks']))),t['name']+' 仍有未逐项确认的规则，请补齐关键要求与依据')
    return dict(targets=rows,index=index,origin=digest(p['origin']))

def check(p,t):
    saved=t['criteria']['coverage']
    need(digest(saved)==digest(bind(p,t,[])),'业务要求或它绑定的检查已变化')

def report(t):
    rows=[]
    for goal in t.get('targets',[]):
        hits=[n for n,r in enumerate(t['checks'],1) if digest(r)==digest(goal['rule'])]
        rows.append(dict(goal,rules=hits))
    return rows

def evidence(t,result):
    """Record exactly which predicate and artifact each measured claim refers to."""
    rows=[]
    for item,link in zip(t['targets'],t['criteria']['coverage']['index']):
        rule=item['rule']
        marks=[result['checks'][n-1]['status'] for n in link['rules']]
        status='PASS' if marks and set(marks)=={'PASS'} else 'FAIL' if 'FAIL' in marks else 'UNKNOWN'
        rows.append(dict(id=item['id'],task=t['id'],target=digest(item),rules=link['rules'][:],
                         kind='value' if {'source','decision','equals'} & rule.keys() else 'shape',
                         artifact=result['paths'].get(rule['file']),status=status))
    return rows
