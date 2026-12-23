"""Verify complete synthetic/public-roster offline endgame experiment rows."""
import argparse, hashlib, json, math, random, statistics
from pathlib import Path
ARMS=('baseline','adaptive')
CASES=('sun-expiry-jet','room-armor-last','wind-encore','rain-recoil','screen-recovery','single-poison-pp','two-v-one-recoil','repeated-guard-reserve','priority-block-switch','forced-switch-rain')
def p50(x):return statistics.median(x) if x else None
def p95(x):return sorted(x)[math.ceil(.95*len(x))-1] if x else None
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def pair(rows):
    a=[(x['baseline']['outcome'],x['adaptive']['outcome']) for r in rows for x in r['held']]; known=[(x,y) for x,y in a if x is not None and y is not None]
    return {'pairs':len(a),'better':sum(y>x for x,y in known),'worse':sum(y<x for x,y in known),'equal':sum(y==x for x,y in known),'censored_pairs':len(a)-len(known),
      'baseline_wins':sum(x==1 for x,y in a),'adaptive_wins':sum(y==1 for x,y in a),
      'win_delta_bounds':[sum((y==1)-((x==1) or x is None) for x,y in a)/len(a),sum(((y==1) or y is None)-(x==1) for x,y in a)/len(a)] if a else None}
def report(file):
    lines=[json.loads(x) for x in file.read_text().splitlines()];h,rows=lines[0],lines[1:];c=h['contract'];base=Path(__file__).parent
    if h['source_sha256']!=sha(base/'recovery_strategy_endgame.cjs'):raise ValueError('Source hash mismatch')
    if h['mode']=='public-roster-trajectories':
        fixture=json.loads((base.parent/'tests/fixtures/competitive/md-recovery-panel-v1.json').read_text());ids=[x['id'] for x in fixture['rosters']]
        if fixture['sha256']!=h['panel_sha256']:raise ValueError('Panel hash mismatch')
    elif h['mode']=='constructed':ids=CASES
    else:raise ValueError('Unknown mode')
    expected={(k,s) for k in ids for s in c['seats']};seen=set()
    for r in rows:
        k=r['case'],r['seat'];
        if k in seen or k not in expected:raise ValueError('Unexpected/duplicate case')
        seen.add(k)
        if h['mode']=='public-roster-trajectories':
            at=r['attempts'];n=len(at)
            if not n or [a['seed'] for a in at]!=c['discovery'][:n] or any(a['reached'] for a in at[:-1]) or at[-1]['reached']!=r['reached']:raise ValueError('Discovery prefix')
            if not r['reached'] and n!=len(c['discovery']):raise ValueError('Missing attempts')
        if not r['reached']:continue
        if [x['seed'] for x in r['held']]!=c['held']:raise ValueError('Missing held outcomes')
        for a in ARMS:
            s=r['selection'][a]
            if s['nodes']>c['cap'] or s['command'] not in s['roots'] or s['computed']!=(s['first_ms'] is not None) or s['computed'] and s['first_ms']>=c['deadline']:raise ValueError('Invalid cap/menu/deadline')
            if any(x[a]['outcome'] not in (-1,0,1,None) for x in r['held']):raise ValueError('Invalid held outcome')
        if r['selection']['baseline']['roots']!=r['selection']['adaptive']['roots'] or r['selection']['baseline']['replies']!=r['selection']['adaptive']['replies']:raise ValueError('Unequal portfolios')
        if r['selection']['baseline']['command']==r['selection']['adaptive']['command'] and any(x['baseline']!=x['adaptive'] for x in r['held']):raise ValueError('Same command mismatch')
    if seen!=expected:raise ValueError('Missing case-seat')
    reached=[r for r in rows if r['reached']];sensitive=[r for r in reached if r['diagnostic']['separated']]
    out={'mode':h['mode'],'planned':len(rows),'reached':len(reached),'discovery_attempts':sum(len(r['attempts']) for r in rows),'sensitive':len(sensitive),'forced_replacement':sum(r['request']=='switch' for r in reached),
         'probe_paths':sum(r['diagnostic']['tested'] for r in reached),'probe_censored':sum(r['diagnostic']['censored'] for r in reached),'changes':sum(r['selection']['baseline']['command']!=r['selection']['adaptive']['command'] for r in reached),
         'paired':pair(reached),'sensitive_paired':pair(sensitive),'arms':{},'cases':{k:pair([r for r in reached if r['case']==k]) for k in ids}}
    for arm in ARMS:
        ss=[r['selection'][arm] for r in reached];outcomes=[x[arm] for r in reached for x in r['held']];first=[s['first_ms'] for s in ss if s['computed']];final=[s['final_ms'] for s in ss]
        out['arms'][arm]={'wins':sum(x['outcome']==1 for x in outcomes),'losses':sum(x['outcome']==-1 for x in outcomes),'draws':sum(x['outcome']==0 for x in outcomes),'censored':sum(x['outcome'] is None for x in outcomes),
          'no_simulated_incumbent':sum(not s['computed'] for s in ss),'expired':sum(s['expired'] for s in ss),'first_p50_ms':p50(first),'first_p95_ms':p95(first),'final_p50_ms':p50(final),'final_p95_ms':p95(final),
          'transitions':sum(s['nodes'] for s in ss),'native_choose_calls':sum(s['calls'] for s in ss),'deep_sweeps':sum(s['deepSweeps'] for s in ss),'deep_positions':sum(s['deepSweeps']>0 for s in ss),
          'planning_defaults':sum(s['defaults'] for s in ss),'held_defaults':sum(x['defaults'] for x in outcomes)}
    ds=[x['win_delta_bounds'][0] for x in out['cases'].values() if x['pairs'] and not x['censored_pairs']]
    if ds and not out['paired']['censored_pairs']:
        rng=random.Random(92617);b=sorted(statistics.mean(rng.choices(ds,k=len(ds))) for _ in range(20000));out['equal_cluster_mean']=statistics.mean(ds);out['descriptive_cluster_bootstrap_95']=[b[499],b[19499]]
    if h['mode']=='public-roster-trajectories':
        events={}
        for x in fixture['rosters']:
            v=out['cases'][x['id']]
            if v['pairs'] and not v['censored_pairs']:events.setdefault(x['event'],[]).append(v['win_delta_bounds'][0])
        if events and not out['paired']['censored_pairs']:
            ev=[statistics.mean(v) for v in events.values()];rng=random.Random(62713);b=sorted(statistics.mean(rng.choices(ev,k=len(ev))) for _ in range(20000))
            out['equal_event_mean']=statistics.mean(ev);out['event_clusters']=len(ev);out['event_bootstrap_95']=[b[499],b[19499]]
        top={x['id'] for x in fixture['rosters'] if x['primary']=='top'}
        out['strata']={'top':pair([x for x in reached if x['case'] in top]),'core':pair([x for x in reached if x['case'] not in top]),'forced_replacement':pair([x for x in reached if x['request']=='switch'])}
    return out
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('evidence',type=Path);a=p.parse_args();print(json.dumps(report(a.evidence),indent=2))
