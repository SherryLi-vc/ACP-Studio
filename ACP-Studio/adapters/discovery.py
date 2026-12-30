"""Local inventory. No credential values, endpoint addresses, free-form notes or prompts leave this reader."""
import json,re,sqlite3,time,http.client,os,shutil
from pathlib import Path

def label(v):
    return (v if type(v) is str and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_./:+@-]{0,82}(?:\[[0-9]+[km]\])?',v,re.I)
        and not re.search(r'(://|@|\.{2}|sk-|ghp_|bearer|password|token|[A-Za-z0-9]{28})',v,re.I) else '')

def switch(path):
    result=dict(status='absent',providers=0,routes=[],recent=[])
    if not path.is_file():return result
    result['status']='unknown'
    conn=None
    try:
        conn=sqlite3.connect(path.resolve().as_uri()+'?mode=ro',timeout=.4,uri=True)
        conn.execute('PRAGMA query_only=ON')
        conn.execute('PRAGMA trusted_schema=OFF')
        conn.execute('BEGIN')
        def columns(table):
            if not conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",(table,)).fetchone():return set()
            return {r[1] for r in conn.execute('PRAGMA table_info('+table+')')}
        fields=columns('providers')
        if not {'settings_config','app_type'}<=fields:return result
        current='is_current' if 'is_current' in fields else '0'
        rows=conn.execute('SELECT rowid,app_type,'+current+',json_valid(settings_config) FROM providers ORDER BY rowid LIMIT 513').fetchall()
        flags={}
        for idx,app,on,ok in rows[:512]:
            if not label(app) or not ok:continue
            names=set()
            for v, in conn.execute("SELECT json_extract(settings_config,'$.model') FROM providers WHERE rowid=?",(idx,)):
                if label(v):names.add(v)
            for k,v in conn.execute("""SELECT j.key,j.value FROM providers p,json_each(p.settings_config,'$.env') j
                WHERE p.rowid=? AND j.type='text' AND (j.key LIKE '%MODEL' OR j.key='ANTHROPIC_SMALL_FAST_MODEL')""",(idx,)):
                if re.fullmatch(r'(?:ANTHROPIC_(?:DEFAULT_[A-Z0-9_]+_|SMALL_FAST_)?|OPENAI_|GEMINI_|GOOGLE_|CODEX_)?MODEL',k) and label(v):names.add(v)
            for column,key in [('settings_config','$.modelCatalog.models'),('meta','$.stackModels')]:
                if column not in fields:continue
                sql="""SELECT CASE WHEN j.type='object' THEN json_extract(j.value,'$.model') WHEN j.type='text' THEN j.value END
                   FROM providers p,json_each(CASE WHEN json_valid(p.{0}) THEN p.{0} ELSE '{{}}' END,?) j
                   WHERE p.rowid=? LIMIT 128""".format(column)
                names.update(v for v, in conn.execute(sql,(key,idx)) if label(v))
            # Extract only a TOML model assignment with SQL. Avoid exporting the auth or config object.
            def model_line(cfg):
                if not isinstance(cfg,str):return ''
                match=re.search(r'''(?m)^\s*model\s*=\s*["']([^"'\n]{1,90})["']''',cfg.split('\n[')[0])
                return label(match[1]) if match else ''
            conn.create_function('model_line',1,model_line)
            for v, in conn.execute("SELECT model_line(json_extract(settings_config,'$.config')) FROM providers WHERE rowid=?",(idx,)):
                if v:names.add(v)
            flags[idx]=dict(app=app,selected=bool(on),models=sorted(names))
        result.update(status='ok' if len(rows)==len(flags) else 'partial',providers=len(rows),
                      routes=[dict(route='cc-'+str(i),**v) for i,v in flags.items()])
        cols=columns('proxy_request_logs')
        if {'model','app_type','created_at','status_code','output_tokens','data_source'}<=cols:
            now=int(time.time())
            for app,model,src,n,at in conn.execute("""SELECT app_type,model,data_source,COUNT(*),MAX(created_at)
              FROM proxy_request_logs WHERE status_code BETWEEN 200 AND 299 AND output_tokens>0
              AND created_at BETWEEN ? AND ? GROUP BY 1,2,3 ORDER BY 5 DESC LIMIT 64""",(now-86400,now)):
                if all(label(x) for x in (app,model,src)):
                    result['recent'].append(dict(app=app,model=model,source=src,count=n,last=at))
    except (OSError,sqlite3.Error,ValueError,TypeError):
        result['status']='partial' if result['routes'] else 'unknown'
    finally:
        if conn:conn.close()
    return result

def local(service,port,path):
    row=dict(service=service,status='unreachable',models=[])
    conn=http.client.HTTPConnection('127.0.0.1',port,timeout=1)
    try:
        conn.request('GET',path,headers={'Accept':'application/json'})
        r=conn.getresponse()
        if r.status!=200:return dict(row,status='not-listed')
        data=json.loads(r.read(1048577))
        rows=data['models' if service=='ollama' else 'data']
        if not isinstance(rows,list):raise ValueError()
        row['models']=sorted({v for x in rows[:512] if isinstance(x,dict) for v in [label(x.get('name') or x.get('id'))] if v})
        row['status']='listed'
    except (OSError,ValueError,LookupError,TypeError,http.client.HTTPException,RecursionError):pass
    finally:conn.close()
    return row

def discover(home=None,services=True):
    root=Path(home or Path.home())
    locations={'ollama':'.ollama/models/manifests','lmstudio':'.lmstudio/models',
        'huggingface':'.cache/huggingface/hub','modelscope':'.cache/modelscope/hub','jan':'Library/Application Support/Jan/models'}
    caches=[k for k,v in locations.items() if (root/v).is_dir()]
    tools=[k for k in ('ollama','lms','llama-server','mlx_lm.server','vllm','cc-switch') if shutil.which(k)]
    switchfile=root/'.cc-switch/cc-switch.db'
    db=switch(switchfile)
    db['installed']=switchfile.is_file() or 'cc-switch' in tools or Path('/Applications/CC Switch.app').is_dir()
    return dict(sampled=int(time.time()),ccSwitch=db,caches=caches,tools=tools,
                local=[local('ollama',11434,'/api/tags'),local('lmstudio',1234,'/v1/models')] if services else [],
                verified=[],notice='目录与配置仅供发现。近 24 小时的成功记录不能代替当前路由实测。')
