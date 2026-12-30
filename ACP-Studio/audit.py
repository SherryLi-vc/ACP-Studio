"""Offline reference checker. No imports from the producer. Never executes the uploaded files."""
import argparse,hashlib,io,json,zipfile,re
from pathlib import Path

def require(check):
    if not check:raise ValueError('候选校验失败')
def h(b):return hashlib.sha256(b).hexdigest()
def canonical(value):return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
def obj(data):
    def unique(pairs):
        require(len(dict(pairs))==len(pairs))
        return dict(pairs)
    return json.loads(data,object_pairs_hook=unique)
def fingerprint(obj):
    return h(canonical(obj))

def check_issues(plan):
    originals={x['id']:x for x in plan['openings']}
    entries={x['id']:x for x in plan['issues']}
    require(len(entries)==len(plan['issues'])==len(originals)==len(plan['openings']) and entries.keys()==originals.keys())
    for k,f in entries.items():
        o=originals[k]
        require(o['state']=='OPEN' and all(f[n]==o[n] for n in o if n!='state'))
        require(f['reason'].strip() and f['evidence'].strip() and f['atClosed']>=o['at'])
        if f['state']=='CLOSED':
            require(f['turn']>f['fromTurn'] and f['new']!=f['previous'])
        else:require(f['state']=='SUPERSEDED' and f['closedVersion']>f['version'])
    return entries

def context_of(plan,t,tasks):
    # Traverse ancestors instead of trusting the producer's descendant index.
    parents={t['id']}
    for _ in tasks:
        parents=parents.union(*(set(tasks[k]['deps']) for k in parents))
    deps={k:v for k,v in plan['decisions'].items() if parents.intersection(v['readers'])}
    require(all(not row.get('dispute') and row['version']>0 for row in deps.values()))
    return fingerprint([plan['id'],plan['version'],t['id'],deps]),deps

def external(plan,t,r,read):
    proof=t['proof']
    if plan.get('protocol'):require(proof.get('missingArtifact')=='REJECTED')
    require(bool(plan['verifier']) and proof['status']=='PASS' and proof['verifier']==plan['verifier'])
    require(proof['seal']==t['seal'] and proof['binding']==fingerprint([plan['id'],t['id'],t['seal'],plan['verifier']]))
    if plan.get('protocol') in (2,3,4):
        files={n:read(n) for n in r['paths']}
        expected=[]
        def mutate(raw,field,omit=False):
            # Independent reference encoding. Never run the verifier or the submitted files.
            from decimal import Decimal
            def encode(value):
                if isinstance(value,dict):
                    return '{'+','.join(canonical(key).decode()+':'+encode(val) for key,val in sorted(value.items()))+'}'
                if isinstance(value,list):return '['+','.join(encode(val) for val in value)+']'
                if isinstance(value,Decimal):return str(value)
                return canonical(value).decode()
            text=field.get('type')=='text'
            wrapper=[raw if text else json.loads(raw,parse_float=Decimal,object_pairs_hook=distinct_fields)]
            node,key=wrapper,0
            for component in field.get('keys',[]):node,key=node[key],component
            old=node[key]
            if omit:del node[key]
            elif plan['protocol'] in (3,4) and 'type' in field and not any(k in field for k in ('decision','equals','source')):
                node[key]=' ' if text or field.get('nonblank') else None
            elif isinstance(old,str):node[key]='changed' if old=='other' else 'other'
            elif isinstance(old,bool):node[key]=not old
            elif isinstance(old,(Decimal,int)):node[key]=int(old==0)
            else:node[key]=False if old is None else None
            return wrapper[0] if text else encode(wrapper[0])
        def contrast(raw,rule):
            # Locate the token independently using a stream of JSON lexemes.
            from decimal import Decimal,localcontext
            tokens=list(re.finditer(r'"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+',raw))
            path=rule.get('keys',[])
            def walk(n,depth):
                if depth==len(path):return tokens[n]
                require(tokens[n][0]=='{')
                n+=1
                while tokens[n][0]!='}':
                    if json.loads(tokens[n][0])==path[depth]:return walk(n+2,depth+1)
                    n+=2
                    level=0
                    while True:
                        symbol=tokens[n][0]
                        if level==0 and symbol in (',','}'):break
                        level+=int(symbol in ('{','['))-int(symbol in ('}',']'))
                        n+=1
                    if tokens[n][0]==',':n+=1
                raise ValueError('缺少字段')
            token=walk(0,0)
            def replace(s):return raw[:token.start()]+s+raw[token.end():]
            original=json.loads(token[0],parse_float=Decimal)
            if any(k in rule for k in ('source','decision','equals')):
                if type(original) in (Decimal,int):
                    with localcontext() as ctx:
                        ctx.prec=132
                        d=Decimal(original)
                        step=Decimal(1).scaleb(d.as_tuple().exponent)
                        for case,offset in [('lower',-step),('upper',step)]:
                            yield case,replace(str(d+offset))
                else:
                    new=not original if type(original) is bool else ('unexpected2' if original=='unexpected' else 'unexpected')
                    yield 'sameLayout',replace(json.dumps(new))
            if rule['type']=='string':
                for case,value in [('asNumber',7),('asBoolean',False),('asList',[])]:
                    yield case,replace(json.dumps(value))
            elif rule['type'] in ('number','integer','boolean'):
                yield 'asString',replace(json.dumps(token[0]))
        def record(kind,path,index,values,reason):
            sample=fingerprint([proof['binding'],kind,path,index,fingerprint(values)])
            expected.append(dict(case=kind,path=path,index=index,binding=sample,reject=reason))
        record('empty','',0,{},'MISSING_ARTIFACT')
        for name in sorted(t['criteria']['outputs']['required'] or (files if plan['protocol']==2 else [])):
            rest=files.copy()
            old=rest.pop(name)
            if rest:record('missing',name,0,rest,'MISSING_ARTIFACT')
            seen=False
            for i,rule in enumerate(t['checks'],1):
                if rule['file']!=name:continue
                seen=True
                rest[name]=mutate(old,rule)
                record('changed',name,i,rest,'INVALID_ARTIFACT')
                if plan['protocol'] in (3,4) and rule['type']!='text' and not any(
                        k in rule for k in ('decision','source','equals')):
                    if rule.get('nonblank'):
                        rest[name]=mutate(old,dict(rule,nonblank=False))
                        record('wrongType',name,i,rest,'INVALID_ARTIFACT')
                    if rule.get('keys'):
                        rest[name]=mutate(old,rule,True)
                        record('missingKey',name,i,rest,'INVALID_ARTIFACT')
            if plan['protocol']==4 and seen:
                json_only=True
                for i,rule in enumerate(t['checks'],1):
                    if rule['file']!=name:continue
                    if rule['type']=='text':
                        json_only=False
                        continue
                    for label,new in contrast(old,rule):
                        record(label,name,i,{**files,name:new},'INVALID_ARTIFACT')
                if json_only:
                    compact=''.join(re.findall(r'"(?:\\.|[^"\\])*"|[^\s"]+',old))
                    record('equivalent',name,0,{**files,name:compact if old!=compact else ' '+old},'')
            if not seen:
                rest[name]=' ' if plan['protocol'] in (3,4) else ('false' if old=='null' else 'null')
                record('changed',name,0,rest,'INVALID_ARTIFACT')
        for i,rule in enumerate(t['checks'],1):
            field=rule.get('source')
            if field:
                name=field['file']
                record('stale',name,i,{name:mutate(read(name),field)},'STALE_INPUT')
        require(fingerprint(proof.get('controls'))==fingerprint(expected))
    cases=proof['cases']
    require(set(cases)=={'positive','negative','changed'} and len({v['expected'] for v in cases.values()})==3)
    require(all(isinstance(v['expected'],str) and v['expected'].strip() and v['actual']==v['expected'] for v in cases.values()))

def check_rules(t,r,decisions,read,tasks,version=0):
    import decimal
    def distinct(pairs):
        d=dict(pairs)
        require(len(d)==len(pairs))
        return d
    def lookup(x):
        content=read(x['file'])
        if x.get('type')=='text':return content
        v=json.loads(content,object_pairs_hook=distinct,parse_float=decimal.Decimal,
                     parse_constant=lambda v:require(False))
        for k in x.get('keys',[]):v=v[k]
        return v
    def number(x):
        require(type(x) in (int,float,decimal.Decimal))
        d=decimal.Decimal(str(x))
        require(d.is_finite() and len(d.as_tuple().digits)<=128 and abs(d.as_tuple().exponent)<=128)
        return d
    require(len(t['checks'])==len(r['checks']))
    for index,x in enumerate(t['checks'],1):
        require(x['file'] in r['paths'] and r['checks'][index-1]==dict(index=index,status='PASS',file=x['file']))
        v=lookup(x)
        typ=x['type']
        if typ=='integer':require(type(v) is int)
        elif typ=='number':number(v)
        elif typ=='boolean':require(type(v) is bool)
        else:require(typ in ('text','string') and type(v) is str)
        if 'nonblank' in x:require(version in (3,4) and x['nonblank'] is True and typ in ('string','text') and v.strip())
        if 'variants' in x:
            require(version in (2,3,4) and typ=='text' and 'decision' in x and type(x['variants']) is dict
                    and 1<=len(x['variants'])<=32 and all(isinstance(v,str) and v.strip() for v in x['variants'].values()))
        if 'decision' in x:
            target=decisions[x['decision']]['value']
            if 'variants' in x:
                require(target in x['variants'])
                target=x['variants'][target]
        elif 'source' in x:
            require(any(x['source']['file'].startswith(tasks[d]['scope']+'/') for d in t['deps']))
            target=lookup(x['source'])
        elif 'equals' in x:target=x['equals']
        else:continue
        if typ in ('integer','number'):
            if version in (2,3,4) and 'equals' in x:
                require(type(target) in (int,str))
                if isinstance(target,str):
                    require(len(target)<=280 and re.fullmatch(r'-?(0|[1-9][0-9]*)(\.[0-9]+)?([Ee][+-]?[0-9]+)?',target))
                    if typ=='integer':require(re.fullmatch(r'-?(0|[1-9][0-9]*)',target))
                    target=decimal.Decimal(target)
            num,den=x.get('ratio',[1,1])
            with decimal.localcontext() as c:
                c.prec=300
                require(type(num) is int and type(den) is int and num!=0 and den>0 and number(v)*den==number(target)*num)
        else:require(type(v)==type(target) and v==target)

def obligations(plan,t,r,ds,read):
    # Reconstruct the coverage matrix from the frozen contract and ZIP contents.
    base=plan['baseline']
    require(type(plan['protocol']) is int and plan['protocol']==base['protocol'] in (1,2,3,4) and base['decisions']==fingerprint(plan['decisions']))
    require(base['confirmedBy']=='local-operator' and set(base['scope'])==set(plan['decisions']))
    for k,d in plan['decisions'].items():
        require(base['scope'][k][t['id']]==('direct' if t['id'] in d['readers'] else 'inherited' if k in ds else 'excluded'))
    record=t['release']
    require(record['seal']==t['seal'] and record['at']>=r['at'] and record['scope']=='downstream' and
            record['verifier']=='local-operator' and record['online'] is bool(plan.get('backend')) and
            record['basis']==fingerprint([t['seal'],t.get('proof'),t.get('reviews'),t.get('observation')]))
    require(t['criteria']['source']==plan['originSource']==base['originSource'] in ('original','goal'))
    require(set(ds)==set(t['criteria']['requirements'])==set(r['requirements']))
    if plan['assurance']=='strict':
        require(ds or any('equals' in q or 'source' in q for q in t['checks']))
    if plan['protocol'] in (2,3,4):
        paths=t['requiredFiles']
        require(type(paths) is list and len(set(paths))==len(paths))
        must=set(paths).union(q['file'] for q in t['checks'])
        reason=t['inspectionReason']
        require(type(reason) is str and len(must)<=48 and all(
            n.startswith(t['scope']+'/') and n in r['paths'] and read(n).strip() for n in must))
        require(t['criteria']['outputs']==dict(required=sorted(must),inspectionReason=reason))
        only_bans=bool(ds) and all(row['kind']=='forbidKey' for row in ds.values())
        if reason:require(only_bans and must and reason.isprintable() and 0<len(reason.strip())<=200)
        if only_bans:require(reason or any({'source','equals'} & q.keys() for q in t['checks']))
    if plan['protocol'] in (3,4):
        covered=set()
        approved=t['criteria']['coverage']
        goals=approved['targets']
        require(type(t['targets']) is list and type(goals) is list and len(goals)<=16
                and fingerprint(t['targets'])==fingerprint(goals) and len(canonical(goals))<=24576)
        index=[]
        receipts=[]
        seen=set()
        independent=set()
        for item in goals:
            optional={'unit','consumer'} if plan['protocol']==4 else set()
            require({'id','basis','rule'}<=item.keys()<={'id','basis','rule'}|optional)
            require(all(type(item[k]) is str and item[k].isprintable() and item[k].strip() and len(item[k])<=80
                        for k in optional if k in item))
            require(item['id'] not in seen and
                    re.fullmatch('[a-zA-Z][a-zA-Z0-9_.-]{0,47}',item['id']) and item['basis'].isprintable()
                    and item['basis'].strip() and len(item['basis'])<=240)
            seen.add(item['id'])
            matches=[n for n,r in enumerate(t['checks'],1) if canonical(r)==canonical(item['rule'])]
            require(matches)
            if plan['protocol']==4:
                from fractions import Fraction
                check=item['rule'].copy()
                check.setdefault('keys',[])
                if 'source' in check:
                    check['source']={'keys':[],**check['source']}
                    check['ratio']=str(Fraction(*check.get('ratio',[1,1])))
                if 'equals' in check and check['type'] in ('number','integer'):
                    check['equals']=str(Fraction(str(check['equals'])))
                key=canonical(check)
                require(key not in independent)
                independent.add(key)
            covered.update(matches)
            index.append(dict(id=item['id'],rules=matches))
            criterion=item['rule']
            category='value' if any(k in criterion for k in ('equals','source','decision')) else 'shape'
            receipts.append(dict(id=item['id'],task=t['id'],artifact=h(read(criterion['file']).encode()),
                                 target=fingerprint(item),kind=category,rules=matches,status='PASS'))
        require(fingerprint(receipts)==fingerprint(r.get('targetProofs')))
        if plan['assurance']=='strict' or goals:require(len(covered)==len(t['checks']))
        require(fingerprint(approved)==fingerprint(dict(targets=goals,index=index,origin=fingerprint(plan['origin']))))
    manual=set()
    for k,d in ds.items():
        kind=d['kind']
        history=d.get('history',[])
        require(d['source'].strip() and 1<=d['priority']<=9 and d['owner'] in ['lead']+d['readers'])
        require([v['version'] for v in history]==list(range(1,d['version'])) and all(v['kind']==kind for v in history))
        indices=[i+1 for i,q in enumerate(t['checks']) if q.get('decision')==k]
        rule=dict(method=kind,version=d['version'],owner=d['owner'],rules=indices,covered=True)
        require(rule==t['criteria']['requirements'][k] and bool(indices)==(kind=='value'))
        if kind=='forbidKey':
            require(d['scopeReason'].strip())
            for n in r['paths']:
                require(n.lower().endswith('.json'))
                value=json.loads(read(n),object_pairs_hook=lambda pairs:distinct_fields(pairs),
                                 parse_constant=lambda _:require(False))
                require(type(value) in (dict,list))
                queue=[value]
                while queue:
                    v=queue.pop()
                    if isinstance(v,dict):
                        require(d['value'] not in v)
                        queue.extend(v.values())
                    elif isinstance(v,list):queue.extend(v)
        elif kind=='manual':
            manual.add(k)
            note=t['reviews'][k]
            require(d['rationale'].strip() and d['reviewer'].strip() and note['reviewer']==d['reviewer']
                    and note['basis']==fingerprint(d) and note['seal']==t['seal'] and note['at']>=r['at'])
            pair=note['observed']
            require(pair['positive'].strip() and pair['negative'].strip() and pair['positive'].strip()!=pair['negative'].strip())
        else:require(kind=='value' and all(t['checks'][i-1]['type'] in ('text','string') for i in indices))
        require(r['requirements'][k]==dict(rule,basis=fingerprint(d),artifact=r['hash'],
                                           status='REVIEW' if kind=='manual' else 'PASS'))
    require(set(t['reviews'])==manual)

def distinct_fields(pairs):
    require(len(dict(pairs))==len(pairs))
    return dict(pairs)

def verify_v2(plan,t,r,tasks,read,issues):
    context,decisions=context_of(plan,t,tasks)
    require(r['context']==context and t['seal']==fingerprint(dict(r,files={n:read(n) for n in r['paths']})))
    if decisions:require(r['adoption']['turn']==r['turn'] and r['adoption']['context']==context)
    check_rules(t,r,decisions,read,tasks,plan.get('protocol',0))
    if 'protocol' in plan:obligations(plan,t,r,decisions,read)
    else:require('requirements' not in r and 'protocol' not in (plan.get('baseline') or {}))
    if t['probe']:external(plan,t,r,read)
    fixed={k for k,f in issues.items() if f['state']=='CLOSED' and f['task']==t['id'] and f['turn']==t['turn']}
    require(set(r['repairs'])==fixed and len(r['repairs'])==len(fixed) and all(issues[k]['new']==r['hash'] for k in fixed))
    if fixed:require(plan['fixes'][t['id']] in [issues[k] for k in fixed])
    x=r['process']
    require(bool(x)==bool(plan['runner']))
    if x:
        base={k:v for k,v in x.items() if k not in ('stop','exit')}
        require(plan['starts'].count(base)==1 and x['adapter']==plan['runner'] and x['exit']==0)
        require(0<x['start']<=x['stop']<=r['at'] and x['pid']>0)
        require(all(x[k]==r[k] for k in ('project','version','task','turn')))
    assets=t.get('assets',[])
    require(len(assets)<=8 and len({a['name'].casefold() for a in assets})==len(assets))
    for a in assets:
        require(re.fullmatch('[a-f0-9]{64}',a['sha256']) and 0<a['bytes']<=4194304 and '/' not in a['name'])
    extras=[]
    if 'assurance' in plan:
        require(plan['assurance'] in ('strict','review') and plan['origin'].strip())
        if plan['prior'] is not None:
            prior=plan['prior']
            require(prior['id']!=plan['id'] and prior['version']>=1 and re.fullmatch('[a-f0-9]{64}',prior['candidate']))
        require(plan['baseline']['specs'][t['id']]==r['spec'] and plan['baseline']['version']==plan['version'])
        criteria=t['criteria']
        require(0<criteria['at']<=r['at'] and criteria['positive'].strip() and criteria['negative'].strip()
                and criteria['positive'].strip()!=criteria['negative'].strip())
        if not (plan.get('protocol') and decisions) and not t['probe'] and not any(set(x).intersection(('source','decision','equals')) for x in t['checks']):
            note=t['observation']
            require(plan['assurance']=='review' and note and note['kind']=='local' and note['seal']==t['seal']
                    and note['at']>=r['at'] and note['positive'].strip() and note['negative'].strip()
                    and note['positive'].strip()!=note['negative'].strip())
        else:require(t['observation'] is None)
        extras=[plan['assurance'],fingerprint(plan['origin']),plan['prior'],criteria]
    if plan.get('protocol') in (2,3,4):extras.append(t['criteria']['outputs'])
    if plan.get('protocol') in (3,4):extras.append(t['targets'])
    return [context,t['checks'],t['probe'],plan['verifier'] if t['probe'] else '',t['resource']]+([assets] if assets else [])+extras

def routing(plan,t,r,pool):
    d=(r.get('process') or {}).get('dispatch')
    a=plan.get('dispatch')
    require(bool(d)==bool(a))
    if not d:
        require(pool is None)
        return
    require(a['pool']==d['pool'] and a['runner']==plan['runner'] and a['version']==plan['version']
            and a['project']==plan['id'] and a['pins'][t['id']]==r['spec']==d['spec'])
    require(d['task']==t['id'] and d['turn']==r['turn'] and d['route']!=a['reviewer'])
    require(0<=r['process']['start']-d['sampled']<900000)
    require(d['binding']==fingerprint([plan['id'],r['spec'],r['turn'],d['feedback'],r['inputs'],a['pool']]))
    req=dict(kind='acp.probe.v1',model=d['model'],route=d['route'],nonce=d['challenge'])
    require(d['probe']==fingerprint([req,True,d['sampled'],d['pool'],plan['runner']]))
    require(bool(d['direction'])==bool(a['reviewer']))
    if a['reviewer']:
        v=t['direction']
        for vote,kind,binding in [(d['direction'],'acp.direction.v1',d['binding']),(v,'acp.review.v1',v['binding'])]:
            require(vote['kind']==kind and vote['binding']==binding and vote['reviewer']==a['reviewer']
                    and vote['verdict']=='allow' and vote['reason'].strip()
                    and 0<=vote['at']-vote['sampled']<900000)
            require(fingerprint({k:v for k,v in vote.items() if k not in ('hash','seal')})==vote['hash'])
            probe=dict(kind='acp.probe.v1',route=a['reviewer'],model=vote['model'],nonce=vote['challenge'])
            require(vote['probe']==fingerprint([probe,True,vote['sampled'],a['pool'],plan['runner']]))
        require(d['direction']['at']<=r['process']['start'] and v['at']>=r['at'])
        require(v['model']==d['direction']['model'])
        require(v['verdict']=='allow' and v['reviewer']==a['reviewer'] and v['seal']==t['seal']
                and v['binding']==fingerprint([plan['id'],t['id'],t['seal'],a['pool'],a['reviewer']]))
    if pool is not None:
        require(fingerprint(pool)==d['pool'] and pool.get('reviewer')==a['reviewer'])
        rows=[item for item in pool['routes'] if item['id']==d['route']]
        if a['reviewer']:
            guards=[x for x in pool['routes'] if x['id']==a['reviewer']]
            require(len(guards)==1 and guards[0]['model']==v['model'] and guards[0]['lane']!=d['lane'] and guards[0]['skills']['review']>0)
        rule=pool['tasks'][t['id']]
        require(len(rows)==1 and d['route'] in rule['allow'])
        route=rows[0]
        require(route['lane']==d['lane'] and route['model']==d['model'])
        values=[route['skills'][skill] for skill in rule['skills']]
        require(values and min(values)>0 and d['fit']==100*sum(values)//len(values))

def check_external(plan,t,r,read,seen):
    policy=plan.get('backend')
    ev=r.get('external')
    require(bool(policy)==bool(ev))
    if not policy:return
    require(plan['assurance']=='strict' and not plan['runner'] and not plan.get('dispatch') and not r['process'])
    fields={'grant','key','actor','issue','run','receipt','output','jobHash','binding'}
    if plan.get('protocol'):
        fields.update(('ack','chain','picked'))
        chain=ev['chain']
        require(type(chain) is list and 0<len(chain)<=128 and len(set(chain))==len(chain)
                and chain[-1]==ev['run'] and type(ev['picked']) is bool)
        require(all(re.fullmatch('[A-Za-z0-9_-]{1,100}',k) for k in chain))
        for k in chain:
            require(('chain',k) not in seen)
            seen.add(('chain',k))
        versions={k:d['version'] for k,d in r['requirements'].items()}
        require(fingerprint(ev['ack'])==fingerprint(dict(versions=versions,context=r['context'],turn=r['turn'])))
        if versions:require(r['adoption']['versions']==versions)
    require(set(ev)==fields)
    require(fingerprint({k:v for k,v in ev.items() if k!='binding'})==ev['binding'])
    require(re.fullmatch('[0-9a-f]{64}',ev['jobHash']))
    for k in ('issue','run','receipt'):
        require(re.fullmatch('[A-Za-z0-9_-]{1,100}',ev[k]) and (k,ev[k]) not in seen)
        seen.add((k,ev[k]))
    g=ev['grant']
    require(0<g['issued']<=r['at'] and g==dict(schema=1,project=plan['id'],version=plan['version'],
            task=t['id'],turn=t['turn'],spec=r['spec'],context=r['context'],inputs=r['inputs'],
            backend=fingerprint(policy),route=g['route'],issued=g['issued']))
    require(ev['key']==fingerprint(g) and policy['actors'][g['route']]==ev['actor'])
    rule=policy['pool']['tasks'][t['id']]
    routes=[a for a in policy['pool']['routes'] if a['id']==g['route']]
    require(len(routes)==1 and g['route'] in rule['allow'] and rule['skills'] and
            all(routes[0]['skills'].get(k,0)>0 for k in rule['skills']))
    require(ev['output']==fingerprint({k:read(k).decode('utf8') for k in r['paths']}))

def verify_bytes(raw,expected,origin=None,machine=False,baseline=None,pool=None,backend=None):
    require(h(raw)==expected and len(raw)<9000000)
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names=z.namelist()
        require(len(set(n.casefold() for n in names))==len(names)<=400)
        for item in z.infolist():
            require(item.compress_type==zipfile.ZIP_STORED and item.file_size<=(2097152 if item.filename=='_acp/plan.json' else 262144) and item.external_attr>>16==0o100644)
            require(all(re.fullmatch(r'[\w-][\w. -]{0,62}',x) and not x.endswith(('.',' ')) for x in item.filename.split('/')))
        index=obj(z.read('_acp/manifest.json'))
        require(set(names)==set(index)|{'_acp/manifest.json'})
        for name,value in index.items():require(h(z.read(name))==value)
        plan=obj(z.read('_acp/plan.json'))
        seen_remote=set()
        if backend is not None:require(plan.get('backend') and fingerprint(plan['backend'])==backend)
        if baseline is not None:require('assurance' in plan and fingerprint(plan['baseline'])==baseline)
        if origin is not None:require(plan.get('origin')==origin.strip())
        if machine:
            if plan.get('protocol') in (3,4):
                # A review project may contain executable checks without a declared scope.
                # Only the independently bound subset qualifies for machine-only audit.
                for task in plan['tasks']:
                    require(not task['checks'] or task['targets'])
                    require(task['criteria']['requirements'] or any(
                        'equals' in rule or 'source' in rule for rule in task['checks']))
            require(not any(d.get('kind')=='manual' for d in plan['decisions'].values()))
            require(plan.get('assurance') in ('strict','review') and all(
                (plan.get('protocol') and t['criteria']['requirements']) or t['probe'] or any({'source','decision','equals'}.intersection(c) for c in t['checks']) for t in plan['tasks']))
        outputs={n for n in names if not n.startswith('_acp/')}
        proofs={n for n in index if n.startswith('_acp/') and n!='_acp/plan.json'}
        tasks={t['id']:t for t in plan['tasks']}
        require(1<=len(tasks)==len(plan['tasks'])<=8 and plan['mode'] in ('quick','custom'))
        if 'assurance' in plan:require(set(plan['baseline']['specs'])==set(tasks))
        require(set(proofs)=={'_acp/'+k+'.json' for k in tasks})
        require(set(plan['fixes'])<=set(tasks))
        require(plan.get('schema')==2)
        issues=check_issues(plan)
        require(all(f['task'] in tasks for f in issues.values()))
        done=set()
        for _ in range(len(tasks)):
            done.update(k for k,t in tasks.items() if set(t['deps'])<=done)
        require(done==set(tasks))
        got=set();ids={};edges=[]
        for n in proofs:
            r=obj(z.read(n))
            require(r['project']==plan['id'] and r['version']==plan['version'] and n=='_acp/'+r['task']+'.json')
            t=tasks[r['task']]
            require(t['owner']==r['owner'] and (re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}',t['owner']) if 'assurance' in plan else t['owner']==t['id']) and t['turn']==r['turn'] and 1<=r['turn']<=3)
            require(set(r['inputs'])==set(t['deps']) and len(r['inputs'])==len(t['deps']))
            check_external(plan,t,r,z.read,seen_remote)
            routing(plan,t,r,pool)
            expected_spec=[plan[k] for k in ('id','version','goal','accept','avoid','items')]
            expected_spec.extend(t[k] for k in ('id','owner','scope','task','deps'))
            expected_spec.extend(verify_v2(plan,t,r,tasks,lambda n:z.read(n).decode('utf8'),issues))
            require(h(canonical(expected_spec))==r['spec'])
            if plan['mode']=='custom':require(all(k.startswith(t['scope']+'/') for k in r['paths']))
            if t['id'] in plan['fixes']:
                f=plan['fixes'][t['id']]
                require(f['state']=='CLOSED' and f['turn']==t['turn'] and f['previous']!=f['new']==r['hash']
                        and f['evidence'].strip() and f['reason'].strip())
            require(r['paths'] and r['hash']==h(canonical(r['paths'])) and not got.intersection(r['paths']))
            for k,v in r['paths'].items():require(index[k]==v)
            got.update(r['paths']);ids[r['task']]=r['hash']
            edges+=list(r['inputs'].items())
        require(got==outputs and got and all(ids.get(k)==v for k,v in edges))
        if plan['mode']=='quick':
            require(got=={'index.html','app.js','style.css'})
            page=z.read('index.html').decode()
            require('src="app.js"' in page and 'href="style.css"' in page and 'id="add"' in page)
            require('localStorage.setItem' in z.read('app.js').decode())
        return {'historicalOnly':True,'protocol':plan.get('protocol','legacy'),'assurance':plan.get('assurance','template-or-legacy'),'independentIdentity':False,'project':plan['id'],'version':plan['version'],'files':len(got),'inputs':len(edges),'sha256':expected}

if __name__=='__main__':
    cli=argparse.ArgumentParser(description='校验下载的候选与独立保留的 SHA-256')
    cli.add_argument('zip',type=Path);cli.add_argument('sha256')
    cli.add_argument('--origin',type=Path,help='另存的原始需求文本')
    cli.add_argument('--require-machine',action='store_true',help='每项都必须有值比对或入口验证')
    cli.add_argument('--baseline',help='开工时独立保存的任务书摘要')
    cli.add_argument('--backend',help='外部执行策略独立留存的 SHA-256')
    cli.add_argument('--pool',type=Path,help='独立留存的模型池与能力要求')
    args=cli.parse_args()
    require(args.zip.stat().st_size<9000000)
    print(verify_bytes(args.zip.read_bytes(),args.sha256,args.origin.read_text(encoding='utf8') if args.origin else None,args.require_machine,args.baseline,obj(args.pool.read_bytes()) if args.pool else None,args.backend))
