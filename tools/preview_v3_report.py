"""Report complete paired closed-sheet tests with descriptive roster-level uncertainty."""
import argparse,itertools,json,math
from statistics import median
from pathlib import Path
PANEL_SHA='d4bb326a80b2ac36c8a38fe3e7267436e86c1a050a741b2793aa4a642b3b4147'
ARMS=('stock','robust','v3')
SEEDS=(61729,61751)


def pct(xs,p):
    return sorted(xs)[max(0,math.ceil(len(xs)*p)-1)] if xs else None


def summary(d):
    if d['panel_sha256']!=PANEL_SHA or d['schema']!=3 or d['deadline_ms']!=5000 or list(SEEDS)!=d['seeds'] or list(ARMS)!=d['arms']:
        raise ValueError('Changed experiment')
    if len(d['rows'])!=4 or {r['id'] for r in d['rows']}!={'rated-1','rated-2','rated-3','rated-4'}:raise ValueError('Incomplete panel')
    cells=set(itertools.product(range(6),ARMS,SEEDS,(False,True)))
    import hashlib
    for r in d['rows']:
        slots=sorted('123456',key=lambda i:hashlib.sha256(f"61001:{r['id']}:{i}".encode()).digest())
        if r['orders']!=[''.join((slots[k:]+slots[:k])[:4]) for k in (0,2,4)]:
            raise ValueError('Wrong scheduled brings')
        gs=r['games'];picks=r['selection']
        if len(gs)!=len(cells) or {(g['world'],g['arm'],g['seed'],g['swap']) for g in gs}!=cells or any(g['score'] not in (0,.5,1) for g in gs):raise ValueError('Censored, duplicate or missing games')
        if set(picks)!=set(ARMS) or any(len(v['order'])!=4 or len(set(v['order']))!=4 or not set(v['order'])<=set('123456') for v in picks.values()):raise ValueError('Invalid choice')
    out={}
    for arm in ARMS:
        allrows=d['rows']
        ss=[r['selection'][arm] for r in allrows];gs=[g for r in allrows for g in r['games'] if g['arm']==arm]
        first=[v['first_valid_ms'] for v in ss if v['first_valid_ms'] is not None]
        by={r['id']:sum(g['score']==1 for g in r['games'] if g['arm']==arm) for r in allrows}
        out[arm]=dict(wins=sum(by.values()),draws=sum(g['score']==.5 for g in gs),games=len(gs),by_roster=by,
            wins_by_spread=[sum(g['score']==1 for g in gs if g['world']//3==i) for i in range(2)],
            wins_by_bring=[sum(g['score']==1 for g in gs if g['world']%3==i) for i in range(3)],
            lead_changes=sum(set(s['order'][:2])!=set(r['selection']['stock']['order'][:2]) for r,s in zip(allrows,ss)),
            four_changes=sum(set(s['order'])!=set(r['selection']['stock']['order']) for r,s in zip(allrows,ss)),
            order_changes=sum(s['order']!=r['selection']['stock']['order'] for r,s in zip(allrows,ss)),
            fallback=sum(s['fallback'] for s in ss),expired=sum(s['clock_expired'] for s in ss),
            unsupported=sum(s['unsupported'] for s in ss),total_median_ms=median(v['elapsed_ms'] for v in ss),
            total_p95_ms=pct([v['elapsed_ms'] for v in ss],.95),first_p95_ms=pct(first,.95),
            warm_p95_ms=pct([v['warmup_ms'] for v in ss],.95),scored_cells=sum(v['scored_cells'] or 0 for v in ss))
        if arm!='stock':
            diffs=[(n-out['stock']['by_roster'][k])/24 for k,n in by.items()]
            bs=[sum(z)/4 for z in itertools.product(diffs,repeat=4)]
            out[arm]['delta_ci_vs_stock']=[sum(diffs)/4,pct(bs,.025),pct(bs,.975)]
    return out


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('input',type=Path)
    print(json.dumps(summary(json.loads(p.parse_args().input.read_text())),indent=2))
