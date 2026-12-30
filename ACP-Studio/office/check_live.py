"""Independent field check against observations taken OUTSIDE the dashboard."""
import argparse
import http.client
import json
import time
from pathlib import Path


def expect(ok,code):
    if not ok:
        raise ValueError(code)


def probe(port,path):
    c=http.client.HTTPConnection('127.0.0.1',port,timeout=4)
    try:
        c.request('GET',path)
        r=c.getresponse()
        expect(r.status==200,'unreachable')
        return json.loads(r.read(1048576))
    finally:
        c.close()


def verify(port,evidence):
    cfg=probe(port,'/api/config')
    expect(cfg['mode'] in ('file','http','adapter','collaboration') and not cfg.get('example'),'demo_or_sample')
    actual=probe(port,'/api/snapshot')
    now=time.time_ns()//1000000
    expect(not actual.get('issues'),'snapshot_issues')
    expect(0<cfg['staleMs']<=300000,'invalid_ttl')
    expected=evidence['agents']
    rows={r['id']:r for r in actual['agents']}
    roster={a['id'] for a in cfg['agents']}
    expect(set(expected)==set(rows)==roster and len(rows)==len(actual['agents']),'roster_mismatch')
    matched=task_checks=0
    for key,e in expected.items():
        row=rows[key]
        expect(row['state']==e['state'] and row['state'] in ('running','idle','waiting','unknown'),'state_mismatch')
        expect(type(row['at']) is int and type(e['at']) is int and
               all(-1500<=now-x<=cfg['staleMs'] for x in (row['at'],e['at'])),'expired')
        if 'count' in e:
            expect(type(e['count']) is int and e['count']==row['count'],'count_mismatch')
        if 'tasks' in e:
            expect(isinstance(e['tasks'],list) and e['tasks']==row['tasks'],'task_mismatch')
            task_checks+=len(e['tasks'])
        if row['state']!='unknown':
            expect(bool(row['source']),'missing_source')
            matched+=1
    expect(matched>0,'all_unknown')
    phase=evidence.get('project')
    if phase is not None:
        p=actual.get('project')
        expect(p and phase.get('stage') and phase.get('summary') and all(
            k in ('name','stage','step','total','summary','done','next','at','source') and
            (k=='at' or type(p.get(k))==type(v) and p.get(k)==v) for k,v in phase.items()),'project_mismatch')
        expect(all(type(t) is int and -1500<=now-t<=cfg['staleMs'] for t in (p['at'],phase['at'])),'project_expired')
    events={e['id']:e for e in actual['events']}
    for check in evidence.get('events',[]):
        item=events.get(check['id'])
        expect(item and (item['src'],item['dst'],item['type'])==
               (check['from'],check['to'],check['type']),'event_mismatch')
    return dict(checkedAt=now,verified=matched,unknown=len(rows)-matched,taskChecks=task_checks,
                projectChecks=int(phase is not None),
                eventChecks=len(evidence.get('events',[])))


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('port',type=int)
    parser.add_argument('observations',type=Path)
    args=parser.parse_args()
    try:
        obs=json.loads(args.observations.read_text(encoding='utf-8-sig'))
        print(json.dumps(verify(args.port,obs)))
    except (OSError,ValueError,TypeError,KeyError,AttributeError,http.client.HTTPException) as e:
        print('FAIL',str(e) if type(e) is ValueError else type(e).__name__)
        raise SystemExit(2)
