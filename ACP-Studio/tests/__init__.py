"""Common fixture setup through the public confirmation and approval paths."""
from src import contract

OBS=dict(positive='正常输入显示数据',negative='空输入已拒绝')

def confirmed_rules(t,p):
    goals=t.get('targets',[])
    extra=[dict(id='fixture'+str(i),rule=r) for i,r in enumerate(t['checks'])
           if not any(g['rule']==r for g in goals) and p['assurance']=='strict']
    return [dict(id=g['id'],rule=g['rule'],kind='value' if {'equals','decision','source'} & g['rule'].keys() else 'shape') for g in goals+extra]

def form(p):
    return dict(action='freeze',project=p['id'],rev=p['rev'],ticket=contract.ticket(p),approved=True,
        criteria={t['id']:dict(positive='能完成'+t['task'],negative='不接受空白数据',expectations=confirmed_rules(t,p),targets=[dict(id='fixture'+str(i),basis='测试规格 '+r['file'],rule=r) for i,r in enumerate(t['checks']) if not any(g['rule']==r for g in t.get('targets',[])) and p['assurance']=='strict']) for t in contract.pending(p)})

def confirm(app,pid):
    p=app.store.read(pid)
    if contract.pending(p):app.command(form(p))
