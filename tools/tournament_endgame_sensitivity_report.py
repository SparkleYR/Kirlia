"""Conditional sensitivity experiment; discovery denominator is always reported."""
import argparse,json,statistics,hashlib,math
from pathlib import Path
from collections import defaultdict
from itertools import product

ARMS=('baseline','terminal','terminal_tiebreak')
def report(rows,ids,c):
    groups=defaultdict(list);keys=set()
    for r in rows:
        key=r['roster'],r['seat'],r['discovery']
        if key in keys or key[0] not in ids or key[1] not in c['seats'] or key[2] not in c['discovery']:
            raise ValueError('Unexpected discovery row')
        keys.add(key);groups[key[:2]].append(r)
    if set(groups)!=set(product(ids,c['seats'])):raise ValueError('Missing seat')
    selected=[]
    for rs in groups.values():
        if [r['discovery'] for r in rs]!=c['discovery'][:len(rs)]:raise ValueError('Missing discovery prefix')
        found=[r for r in rs if r['status']=='reached']
        if not found and len(rs)!=len(c['discovery']):raise ValueError('Missing exhausted rows')
        if found and (len(found)!=1 or found[0] is not rs[-1]):raise ValueError('Selection stop rule')
        selected.extend(found)
        for r in rs:
            if len(r['checked'])>c['maxBoardsPerSeed']:raise ValueError('Too many boards')
            passed=[i for i,p in enumerate(r['checked']) if p['separated']]
            if passed!=([len(r['checked'])-1] if r['status']=='reached' else []):raise ValueError('Invalid first separating board')
    metrics={}
    for r in selected:
        if [x['seed'] for x in r['outcomes']]!=c['evaluate']:raise ValueError('Incomplete held seeds')
        for a in ARMS:
            if r['selection'][a]['nodes']>c['cap']:raise ValueError('Node cap exceeded')
            if any(x[a] not in (-1,0,1,None) for x in r['outcomes']):raise ValueError('Invalid outcomes')
        a,b=(r['selection'][k] for k in ['terminal','terminal_tiebreak'])
        if any(a[k]!=b[k] for k in a if k!='command'):raise ValueError('Tie-break must use same computation')
        if a['tied']<=1 and a['command']!=b['command']:raise ValueError('Tie-break escaped terminal optimum')
    all_b=[b for r in rows for b in r['checked']]
    for arm in ARMS:
        ds=[r['selection'][arm] for r in selected];o=[x[arm] for r in selected for x in r['outcomes']]
        metrics[arm]={'wins':o.count(1),'losses':o.count(-1),'draws':o.count(0),'censored':o.count(None),
                      'ties':sum(d['tied']>1 for d in ds),'fallbacks':sum(not d['valid'] for d in ds),'cutoffs':sum(d['cutoff'] for d in ds),
                      'nodes':sum(d['nodes'] for d in ds),'median_ms':statistics.median(d['elapsed_ms'] for d in ds) if ds else None,
                      'p95_ms':sorted(d['elapsed_ms'] for d in ds)[max(0,math.ceil(.95*len(ds))-1)] if ds else None}
    comparisons={}
    for arm in ARMS[1:]:
        clusters=defaultdict(list)
        for r in selected:
            for x in r['outcomes']:
                if x[arm] is not None and x['baseline'] is not None:clusters[r['roster']].append(x[arm]-x['baseline'])
        comparisons[arm]={'baseline_same_command':sum(r['selection'][arm]['command']==r['selection']['baseline']['command'] for r in selected),
                          'paired_better':sum(d>0 for ds in clusters.values() for d in ds),'paired_worse':sum(d<0 for ds in clusters.values() for d in ds),
                          'paired_equal':sum(d==0 for ds in clusters.values() for d in ds),'roster_means':{k:statistics.mean(v) for k,v in clusters.items() if v}}
    return {'seat_yield':[len(selected),len(groups)],'rosters_reached':len(set(r['roster'] for r in selected)),
            'discovery_attempts':len(rows),'boards_probed':len(all_b),'separating_boards':sum(b['separated'] for b in all_b),
            'probe_rollouts':sum(b['samples'] for b in all_b),'probe_censored':sum(b['censored'] for b in all_b),
            'with_guard_candidate':sum(r['guard_candidates']>0 for r in selected),
            'tie_break_changed_command':sum(r['selection']['terminal']['command']!=r['selection']['terminal_tiebreak']['command'] for r in selected),
            'metrics':metrics,'comparisons':comparisons,
            'interpretation':'Conditional on a neutral probe finding decision sensitivity on the first qualifying board. Does not estimate prevalence or unconditional competitive strength. Tiebreak arm shares terminal computation; do not sum it as separate cost.'}
def main():
 p=argparse.ArgumentParser();p.add_argument('rows',type=Path);p.add_argument('panel',type=Path);a=p.parse_args()
 records=[json.loads(l) for l in a.rows.read_text().splitlines()];h=records.pop(0)
 if h['panel_sha256']!=hashlib.sha256(a.panel.read_bytes()).hexdigest():raise ValueError('Panel mismatch')
 if h['source_sha256']!=hashlib.sha256(Path(__file__).with_name('tournament_endgame_sensitivity.cjs').read_bytes()).hexdigest():raise ValueError('Runner mismatch')
 ids={x['id'] for x in json.loads(a.panel.read_text())['rosters']}
 print(json.dumps(report(records,ids,h['contract']),indent=2))
if __name__=='__main__':main()
