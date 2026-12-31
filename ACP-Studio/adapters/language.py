"""English display fields for the local UI. Never rewrite stored records or user input."""
import re

LABELS = {
    '状态已变化，请刷新后重试':'This project changed. Refresh and try again.',
    '输入版本已变化':'Review the latest input files.',
    '任务验收依据已变化，请重新核对':'Review the updated requirements before approving this task.',
    '约定或验收输入已变化':'Check the updated agreement or review files.',
    '只读入口不接受操作':'This view is read-only.',
    '执行器退出异常':'The runner quit unexpectedly.',
    '检查配置无效':'Check your review settings.',
    '项目当前不允许执行，请刷新状态':'Refresh the project to check if it can run.',
    '本次启动已绑定另一个浏览器。可在启动窗口停止后重新打开。':'Another browser owns this session. Stop and restart Studio to reconnect.',
    '页面文件与当前服务不一致，请重新启动同一版本':'The files do not match the running service. Restart the same version.',
    '未连接，请用原来的后端配置重新打开':'Disconnected. Reopen with the original settings.',
    '该版已接收，请先变更目标':'This version is accepted. Change the goal first.',
    '已授权本机执行器，交回后需人工核对。':'Local runner authorized. Review the files when ready.',
    '请求字段无效，请检查格式':'Check the format of the request.',
    '服务未完成操作，请检查本机数据目录':'Operation failed. Check the local data folder.',
    '已暂停领取和提交。外部进程是否停止须单独确认。':'Claims and submissions paused. Check external processes separately.',
    '已恢复，失效的旧租约不会恢复。':'Resumed. Expired leases remain invalid.',
    '本机程序':'Local program', 'L2 · 已观察本机进程':'L2 · Local process observed',
    'L1 · 已领取':'L1 · Claimed', 'L0 · 已登记':'L0 · Registered',
    '入口已验证':'Entry verified','入口待验证':'Entry not verified','已配置规则':'Rules set',
    '人工核对':'Manual review','仅校验格式':'Format only','需人工核对':'Needs review',
    '验证实际入口':'Entry test','按值比对':'Value check','逐项核对':'Individual checks',
    '缺少关联检查':'Missing check','核查未通过':'Check failed','已记录人工核对':'Review recorded',
    '等待前置成果通过核对':'Waiting for input approval','等待核对文件与自测记录':'Check files and test results',
    '本机生成器':'Local generator','本机观察到程序执行，模型未核实':'Local process observed. Model unverified.',
    '开发席提交，模型来源未核实':'Worker submission. Model unverified.',
    '外部运行与交付回执，供应商身份未核实':'External receipt. Provider unverified.',
    '执行器退出码为 0，业务结果待人工核对。':'Exit code 0. Check the result manually.',
    '已对照本机清单模板。':'Checked against the local checklist template.',
    '目标已登记。由本机程序生成可离线打开的清单。':'Goal saved. Building an offline checklist.',
    '目标已登记。等待已登记的开发席领取。':'Goal saved. Waiting for workers.',
    '已复建并核对全部文件。请试用候选，再决定是否接收。':'Files rebuilt and checked. Try the build before accepting it.',
    '本机控制程序':'Local controller','主控尚未绑定运行会话':'No lead session connected',
    '本机执行线程':'Local worker','交付与验收记录':'Delivery record','调度条件':'Task requirements',
    '本机执行结束，交付已核对':'Local run complete. Files reviewed.',
    '已交回文件，等主控核对':'Files ready for review','没有新鲜的执行信号':'No recent activity',
    '协作开发':'In progress','已暂停':'Paused','等你试用':'Ready to try','试用快照':'Test snapshot',
    '已接收':'Accepted','已终止':'Archived','等你试用这一版':'Try this build','暂停了，等你恢复':'Waiting to resume',
    '等待可执行的工位领取。':'Waiting for an available worker.',
    '等待工位交回可核对的结果。':'Waiting for files to review.',
    '请下载候选，复查正常操作和反例。':'Download and test both valid and invalid input.',
    '请确认需求、素材范围和验收标准。':'Confirm the goal, materials and checks.',
    '已记录本机试用意见，未自动发布。':'Test recorded locally. Nothing published.',
    '确认在途工作和预算后再继续。':'Check active tasks and budget before resuming.',
    '原计划已终止，保留记录供复盘。':'Plan closed. History retained.',
    'ACP 项目台账':'ACP project log','等你确认开工任务书':'Confirm the brief',
    '项目负责人':'Project lead','主控':'Lead','质量监督':'Review','监督':'Reviewer',
    '项目调度程序':'Scheduler','规则与制品检查程序':'File checker','工作室':'Studio',
    '请从启动入口重新连接':'Reconnect from the launcher.',
    '请补全必填内容并检查长度':'Fill in the required fields and check their length.',
    '请输入 1 至 30 条初始事项':'Enter 1 to 30 items.',
    '任务标识请用小写英文开头':'Start the folder name with a lowercase letter.',
    '成员名称或目录重复':'Each worker and folder needs a distinct name.',
    '分工重复，请区分任务目标':'Give each task a distinct goal.',
    '请给开发席使用独立名称':'Choose a different name for this worker.',
    '任务不存在':'Task not found','当前提交已变化，请重新核对':'Files changed. Review them again.',
    '页面版本已变化，请刷新后重试':'Refresh this page and try again.',
    '项目已变化，请刷新后重试':'This project changed. Refresh and try again.',
}

def label(value):
    return LABELS.get(value,value)

def progress(text):
    for pattern,fmt in (
        ('等你核对(.+)的交付','Review {} files'),('在等(.+)通过核对','Waiting for {} approval'),
        ('请先查看并核对(.+)的文件。','Check the files from {}.'),
        (r'已核对 (\d+) 项交付。','Reviewed tasks: {}'),
    ):
        match=re.fullmatch(pattern,text)
        if match:return fmt.format(match[1].replace('、',', '))
    return label(text)

def events(rows):
    for e in rows:
        s=e['text']
        if e['type']=='dispatch':continue
        text=label(s)
        if e['type']=='report':
            match=re.fullmatch(r'(.+)已交回 (\d+) 个文件。(.*)',s)
            if match:
                unit='file' if match[2]=='1' else 'files'
                text=f'{match[1]} submitted {match[2]} {unit}. {label(match[3])}'
        if e['type']=='handoff':
            match=re.fullmatch('把已核对的「(.+)」成果交给(.+)，用于「(.+)」。',s)
            if match:text=f'{match[2]} received approved files from “{match[1]}” for “{match[3]}”.'
        if e['type']=='message' and s.endswith('的文件可以交给下游使用。'):
            text=s[:-len('的文件可以交给下游使用。')]+' files approved for the next task.'
        yield dict(e,text=text)

def project(view,builtin):
    for task in view['tasks']:
        for key in ['business','level','gate']:
            task[key]=label(task[key])
        if task['state']=='SUBMITTED':task['reason']=label(task['reason'])
        result=task.get('result')
        if result:
            result['origin']=label(result['origin'])
            if builtin:result['test']=label(result['test'])
    view['events']=list(events(view['events']))
    return view

def config(cfg,office):
    if 'title' not in (office or {}):cfg['title']='Studio'
    for person in cfg['agents']:
        keys=(office or {}).get('seats',{}).get(person['id'],{})
        if person['id'] in ('lead','audit'):
            for k in ('name','role','post'):
                if k not in keys and k in person:person[k]=label(person[k])
        elif 'role' not in keys:
            person['role']=person['role'].replace('本机生成器 · ','Local generator · ').replace('开发席 · ','Worker · ')
    return cfg

def room(data):
    for row in data['agents']:
        if 'source' in row:row['source']=label(row['source'])
        if row['state']=='waiting':
            row['task']=progress(row['task'])
            row['tasks']=[progress(s) for s in row['tasks']]
    if data.get('project'):
        for key in ('stage','next','source','done'):
            if key in data['project']:data['project'][key]=progress(data['project'][key])
    data['events']=list(events(data['events']))
    return data
