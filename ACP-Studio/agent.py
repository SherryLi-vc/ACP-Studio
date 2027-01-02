"""Development seat client. Only the operator supplies an executable, never the project or task."""
import argparse,base64,secrets,http.client,json,os,sys,subprocess,time,re
from pathlib import Path
from src.build import clean_path,need,check_files,encode,sha,manifest,digest

def call(card,op,**fields):
    need(type(card.get('port')) is int and 1<=card['port']<=65535,'接入卡缺少本机端口')
    c=http.client.HTTPConnection('127.0.0.1',card['port'],timeout=8)
    try:
        body={k:card[k] for k in ('project','seat','version','grant')}
        body.update(action=op,**fields)
        c.request('POST','/worker',encode(body),{'Content-Type':'application/json'})
        r=c.getresponse();result=json.loads(r.read())
        if r.status!=200:raise ValueError(result.get('error','请求未完成'))
        return result
    finally:c.close()
def collect(dest,scope):
    files={}
    for f in dest.rglob('*'):
        need(not f.is_symlink() and f.resolve()==f,'不可交付链接')
        if f.is_dir():continue
        need(f.is_file() and f.stat().st_nlink==1 and f.stat().st_size<=220000,'只能提交独立的普通文本文件')
        n=clean_path(scope+'/'+f.relative_to(dest).as_posix())
        files[n]=f.read_bytes().decode('utf-8')
        check_files(files)
    check_files(files)
    return files
def save_asset(job,m,packet):
    data=base64.b64decode(packet['data'],validate=True)
    name=clean_path(m['name'])
    need('/' not in name and len(data)==m['bytes'] and sha(data)==m['sha256'],'素材文件核对失败')
    folder=job/'assets'
    folder.mkdir(mode=0o700,exist_ok=True)
    need(not folder.is_symlink(),'素材目录不可重定向')
    with (folder/name).open('xb') as f:f.write(data)

def reported_model(job):
    # A trusted adapter can replace model.txt next to task.json on a model switch.
    import stat
    from office.office import model_name
    file=job/'model.txt'
    try:
        info=file.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink!=1 or info.st_size>256:return ''
        fd=os.open(file,os.O_RDONLY|getattr(os,'O_NOFOLLOW',0)|getattr(os,'O_NONBLOCK',0))
        with os.fdopen(fd,'rb') as f:
            status=os.fstat(f.fileno())
            if not os.path.samestat(status,info):return ''
            return model_name(f.read(257).decode('utf8').rstrip('\r\n'))
    except (OSError,UnicodeError):return ''

def invoke(card,base,argv,*,skills=None,mcp=None):
    command=argv[0];extra=argv[1:]
    labels={}
    if skills or mcp:
        from src.engine import public_labels
        need(command in ('pulse','run'),'能力短名仅供 pulse 或 run 使用')
        for field,values in (('skills',skills),('mcp',mcp)):
            if values:
                need(public_labels(values)==values,'请使用不重复的公开能力短名，每类最多 8 个')
                labels[field]=values
    need(re.fullmatch(r'p[0-9a-f]{12}',card['project']) and re.fullmatch('[a-z][a-z0-9_-]{0,23}',card['seat']),'接入卡格式有误')
    path=base/(card['project']+'-'+card['seat']+'-v'+str(int(card['version'])))
    path.mkdir(mode=0o700,exist_ok=True)
    need(path.resolve()==path,'工作区不是独立目录')
    state=path/'claim.json'
    if command=='sync':
        print(json.dumps(call(card,'sync',cursor=int(extra[0]) if extra else 0),ensure_ascii=False,indent=2))
        return
    if command in ('pull','run'):
        need(command=='pull' or len(extra)>0,'run 需要显式提供已批准的程序及参数')
        task=call(card,'claim',compact=True)
        with state.open('wb') as f:f.write(encode(task))
        if os.name!='nt':state.chmod(0o600)
        job=path/('turn-'+str(task['turn']))
        job.mkdir(mode=0o700)
        (job/'output').mkdir()
        brief={k:v for k,v in task.items() if k!='token' and k!='inputs'}
        (job/'task.json').write_bytes(encode(brief))
        proof=dict(turn=task['turn'],token=task['token'])
        for m in task.get('assets',[]):
            save_asset(job,m,call(card,'asset',hash=m['sha256'],**proof))
        for upstream,h in task['digests'].items():
            files=call(card,'input',upstream=upstream,**proof)['files']
            need(digest(manifest(files))==h,'上游文件摘要不一致')
            for name,value in files.items():
                f=job/'inputs'/clean_path(name)
                f.parent.mkdir(parents=True,exist_ok=True)
                f.write_bytes(value.encode())
        print('任务卡',job/'task.json','\n只在此目录交付',job/'output',flush=True)
        if command=='pull':return
    else:
        task=json.loads(state.read_bytes())
        job=path/('turn-'+str(int(task['turn'])))
    proof=dict(turn=task['turn'],token=task['token'])
    if command=='pulse':
        need(len(extra)<=1,'只接受一个模型短名')
        from office.office import model_name
        need(not extra or model_name(extra[0]),'请使用可公开的模型短名')
        call(card,'pulse',model=extra[0] if extra else '',**labels,**proof)
        return
    if command in ('rooms','window','updates','viewed','post','bindThread','packet'):
        args=dict(proof)
        if command in ('window','post','updates','viewed'):args['sid']=extra[0] if extra else task['thread']
        if command=='window' and len(extra)>1:args['before']=int(extra[1])
        if command=='updates':
            command='window'
            args['after']=int(extra[1]) if len(extra)>1 else 0
        if command=='viewed':
            need(len(extra)==2,'请提供会话编号及已读位置')
            args['seq']=int(extra[1])
        if command=='bindThread':
            need(len(extra)==2,'请填机器人名称与外部会话编号')
            args.update(sid=task['thread'],bot=extra[0],ref=extra[1])
        if command=='post':
            need(len(extra)>=3,'请填写会话编号、收件席位和内容。群发用 -')
            args.update(to='' if extra[1]=='-' else extra[1],text=' '.join(extra[2:]),nonce=secrets.token_hex(16))
        print(json.dumps(call(card,command,**args),ensure_ascii=False,indent=2))
        return
    if command in ('adopt','propose','dispute'):
        values=dict(proof,context=task['context'])
        if command=='dispute':
            need(len(extra)>1,'请提供约定编号和异议')
            values['decision']=extra[0]
            extra=extra[1:]
        if command!='adopt':values['reason']=' '.join(extra)
        print(json.dumps(call(card,command,**values),ensure_ascii=False))
        return
    if command=='run':
        child=None
        try:
            with (job/'task.json').open('rb') as brief:
                child=subprocess.Popen(extra,cwd=job/'output',stdin=brief,shell=False)
                start=time.monotonic()
                while child.poll() is None:
                    need(time.monotonic()-start<900,'已到 15 分钟执行上限')
                    call(card,'pulse',model=reported_model(job),**labels,**proof)
                    try:child.wait(timeout=4)
                    except subprocess.TimeoutExpired:pass
            need(child.returncode==0,'开发程序返回非零状态')
            if task.get('decisions'):
                ack=job/'output'/'acp-adopt.txt'
                need(not ack.is_symlink() and ack.is_file() and ack.stat().st_size<=128,'请显式确认本轮任务约定')
                call(card,'adopt',context=ack.read_text(encoding='utf8').strip(),**proof)
                ack.unlink()
        except BaseException:
            if child and child.poll() is None:
                child.terminate()
                try:child.wait(timeout=3)
                except subprocess.TimeoutExpired:child.kill();child.wait()
            try:call(card,'fail',reason='本机程序未正常结束，请核对后再开放领取。',**proof)
            except Exception:pass
            raise
        extra=['本机命令退出码为 0，功能测试待独立核实。']
    if command=='fail':
        call(card,'fail',reason=' '.join(extra) or '开发席请求停止。',**proof)
    elif command in ('submit','run'):
        need(extra,'请给出执行过的测试及未验证项')
        call(card,'submit',model=reported_model(job),files=collect(job/'output',task['scope']),test=' '.join(extra),**proof)
        print('提交已收件，等主控核对。')
    else:raise ValueError('支持 pulse、rooms、window、updates、viewed、post、bindThread、packet、pull、sync、adopt、propose、dispute、submit、fail、run')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--workspace',type=Path,default=Path.home()/'.acp-studio-2.8.3'/'work')
    parser.add_argument('--skill',action='append',help='public skill alias for pulse/run')
    parser.add_argument('--mcp',action='append',help='public MCP alias for pulse/run')
    parser.add_argument('card',type=Path)
    parser.add_argument('command',choices=('pull','pulse','submit','run','fail','sync','adopt','propose','dispute','packet','rooms','window','updates','viewed','post','bindThread'))
    parser.add_argument('args',nargs=argparse.REMAINDER)
    opts=parser.parse_args()
    if os.name!='nt':os.umask(0o077)
    try:
        folder=opts.workspace.resolve()
        need(not folder.is_relative_to(Path(__file__).resolve().parent),'工作目录须位于软件包外')
        folder.mkdir(exist_ok=True,mode=0o700,parents=True)
        invoke(json.loads(opts.card.read_bytes()),folder,[opts.command]+opts.args,skills=opts.skill,mcp=opts.mcp)
    except (ValueError,KeyError,OSError,http.client.HTTPException) as exc:sys.exit('未完成。'+str(exc))
