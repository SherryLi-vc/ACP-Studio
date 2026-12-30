"""Offline setup for two previously provisioned process agents in an isolated Paperclip project."""
from pathlib import Path
import argparse,json,os,uuid

def generate(folder,url,company,project,channel,first,second,trusted=False):
    ids=[str(uuid.UUID(x)) for x in (company,project,first,second)]
    if len(set(ids))!=4:raise ValueError('需要不同的项目、组织和执行端 ID')
    if os.name!='nt':os.umask(0o077)
    folder.mkdir(parents=True,exist_ok=False)
    def write(name,data):
        (folder/name).write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf-8')
    pool=dict(schema=1,key='sample',routes=[
        dict(id='schema',model='program:contract',lane='one',skills={'schema':5},source='test:contract'),
        dict(id='presentation',model='program:display',lane='two',skills={'interface':5,'help':5},source='test:view')],
        tasks={})
    tasks=[]
    for k,name,skill,route,rule in [
        ('contract','定义运行信号字段','schema','schema',
         dict(type='string',file='contract/schema.json',keys=['sampledAt'],decision='sampleTime')),
        ('notes','编写信号说明','help','presentation',
         dict(type='text',file='notes/help.txt',equals='核对运行来源与最后采样时间。信号过期时显示未知。')),
        ('view','显示运行来源和采样时间','interface','presentation',
         dict(type='text',file='view/unit.txt',decision='sampleTime'))]:
        tasks.append(dict(id=k,name=name,task=name,deps=['contract'] if k=='view' else [],checks=[rule]))
        if k=='contract':
            tasks[-1]['checks'].append(dict(file='contract/schema.json',keys=['source'],type='string',equals='string'))
        if k=='view':
            tasks[-1]['requiredFiles']=['view/label.mjs','view/unit.txt']
            tasks[-1]['checks'].append(dict(file='view/label.mjs',type='text',decision='sampleTime',
                variants={'local_string':"export const label = row => row.source+' · '+row.sampledAt;\n",
                          'unix_ms':"export const label = row => row.source+' · '+new Date(row.sampledAt).toISOString();\n"}))
        # Owner inventory is a separate input. Do not derive it from the checks.
        facts={
          'contract':[('采样时间单位',dict(type='string',file='contract/schema.json',keys=['sampledAt'],decision='sampleTime')),
                      ('来源必须为字符串',dict(type='string',file='contract/schema.json',keys=['source'],equals='string'))],
          'notes':[('信号说明',dict(type='text',file='notes/help.txt',equals='核对运行来源与最后采样时间。信号过期时显示未知。'))],
          'view':[('显示单位',dict(type='text',file='view/unit.txt',decision='sampleTime')),
                  ('可调用的显示函数',dict(type='text',file='view/label.mjs',decision='sampleTime',
                    variants={'local_string':"export const label = row => row.source+' · '+row.sampledAt;\n",
                              'unix_ms':"export const label = row => row.source+' · '+new Date(row.sampledAt).toISOString();\n"}))]}
        tasks[-1]['targets']=[dict(id=k+str(i),basis=label,rule=fact)
                             for i,(label,fact) in enumerate(facts[k],1)]
        pool['tasks'][k]=dict(skills=[skill],allow=[route])
    spec=dict(name='运行来源与最后采样',origin='在一个独立组件中显示来源和最后采样时间。',
              goal='让读者知道何时取得运行信号。',accept='时间格式符合当前约定，帮助文字完整。',
              avoid='不得让过期的时间格式流入展示组件。',assurance='strict',tasks=tasks,
              decisions=[dict(id='sampleTime',value='local_string',readers=['contract','view'])])
    write('profile.json',dict(schema=1,key='sample',project=spec,
        office=dict(sign='@version',seats={k:dict(program=True,script='sample_worker.py') for k in pool['tasks']})))
    write('connection.json',dict(schema=1,url=url,localTrusted=trusted,company=company,project=project,channel=channel,
        pool=pool,actors=dict(schema=first,presentation=second)))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    for field in ('url','company','project','channel','first','second'):
        parser.add_argument('--'+field,required=True)
    parser.add_argument('--trusted',action='store_true',help='Only for an isolated, trusted loopback service')
    generate(**vars(parser.parse_args()))
