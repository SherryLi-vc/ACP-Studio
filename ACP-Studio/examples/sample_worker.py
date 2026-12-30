"""Trusted process broker for the opt-in source/last-sample migration test only."""
import json,sys

job=json.load(sys.stdin)
task=job['id']
if task=='notes':
    files={'notes/help.txt':'核对运行来源与最后采样时间。信号过期时显示未知。'}
elif task=='contract':
    unit=job['decisions']['sampleTime']['value']
    files={'contract/schema.json':json.dumps({'source':'string','sampledAt':unit})}
elif task=='view':
    unit=json.loads(job['inputs']['contract']['contract/schema.json'])['sampledAt']
    if unit=='unix_ms':
        render="new Date(row.sampledAt).toISOString()"
    elif unit=='local_string':
        render="row.sampledAt"
    else:
        raise ValueError('unsupported format')
    files={'view/unit.txt':unit,'view/label.mjs':"export const label = row => row.source+' · '+"+render+";\n"}
else:
    raise ValueError('unsupported task')
ack=dict(context=job['context'],turn=job['turn'],versions={k:v['version'] for k,v in job['decisions'].items()})
print(json.dumps(dict(ack=ack,files=files,context=job['context'],test='按当前约定生成文件，输出待独立验证。')) )
