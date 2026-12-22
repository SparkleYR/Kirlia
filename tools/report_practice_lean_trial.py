"""Report sealed matched offline game comparisons; never silently drop censored games."""
import argparse
from pathlib import Path
import json
import gzip
from statistics import median,mean
from itertools import product
from math import ceil


def percentile(xs,q):
    return sorted(xs)[ceil(q*len(xs))-1] if xs else None


def summarize(contract,rows):
    expected=set(product(contract['rosters'],contract['seeds'],contract['seats'],contract['arms']))
    found={}
    for r in rows:
        key=tuple(json.loads(r['cell']))
        if key not in expected or key in found:
            raise ValueError('Unexpected or duplicate game cell')
        if r['status'] not in ('complete','censored'):
            raise ValueError('Invalid game status')
        if (r['opponent'],r['seed'],r['seat'],r['arm'])!=key or (r['deadline_ms'],r['budget'])!=(contract['deadline_ms'],contract['budget']):
            raise ValueError('Result differs from paired contract')
        found[key]=r
    if set(found)!=expected or any(r['status']!='complete' for r in rows):
        raise ValueError(f'No paired win-rate comparison: {len(found)}/{len(expected)} rows; censored cells disallowed')
    outcome={'win':1,'loss':0,'draw':.5}
    out={}
    for arm in contract['arms']:
        games=[r for r in rows if r['arm']==arm]
        ds=[x for r in games for x in r['decisions']]
        first=[d['first_valid_ms'] for d in ds if d['first_valid_ms'] is not None]
        total=[d['total_ms'] for d in ds]
        out[arm]=dict(games=len(games),wins=sum(r['outcome']=='win' for r in games),losses=sum(r['outcome']=='loss' for r in games),draws=sum(r['outcome']=='draw' for r in games),
                      decisions=len(ds),fallbacks=sum(d['fallback'] for d in ds),expired=sum(d['clock_expired'] for d in ds),
                      first_valid_count=len(first),first_valid_p50_ms=median(first) if first else None,first_valid_p95_ms=percentile(first,.95),
                      total_p50_ms=median(total),total_p95_ms=percentile(total,.95),
                      nodes=sum(d['nodes'] for d in ds),lower_bound_node_counts=sum(d['lower_bound_nodes'] for d in ds),
                      stages={s:sum(d['stage']==s for d in ds) for s in (None,'actor','screened','refined')})
    rs=contract['rosters']
    n=len(contract['seeds'])*len(contract['seats'])
    per={r:{a:sum(outcome[found[r,s,t,a]['outcome']] for s in contract['seeds'] for t in contract['seats'])/n for a in contract['arms']} for r in rs}
    contrasts={}
    for arm in contract['arms'][1:]:
        effect=[per[r][arm]-per[r]['baseline'] for r in rs]
        boots=[mean(x) for x in product(effect,repeat=len(rs))]
        contrasts[arm]=dict(paired_score_delta=mean(effect),descriptive_roster_bootstrap=[percentile(boots,.025),percentile(boots,.975)])
    return dict(complete=len(rows),by_arm=out,score_by_roster=per,contrast_vs_baseline=contrasts,independent_rosters=len(rs))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('out',type=Path)
    a=p.parse_args()
    if a.out.is_file():
        with gzip.open(a.out,'rt',encoding='utf8') as f: bundle=json.load(f)
        strata=bundle['strata']
        summaries={s['label']:summarize(s['contract'],s['rows']) for s in strata}
        combined={**strata[0]['contract'],'seeds':[seed for s in strata for seed in s['contract']['seeds']]}
        allrows=[r for s in strata for r in s['rows']]
        # Latencies from different affinity strata are NOT pooled.
        joined=summarize(combined,allrows)
        print(json.dumps({'strata':summaries,'combined_score_by_roster':joined['score_by_roster'],
             'combined_contrast_vs_baseline':joined['contrast_vs_baseline'],
             'combined_wins':{a:v['wins'] for a,v in joined['by_arm'].items()}},indent=2))
    else:
        contract=json.loads((a.out/'contract.json').read_text())
        rows=[json.loads(q.read_text()) for q in a.out.glob('*.json') if q.name!='contract.json']
        print(json.dumps(summarize(contract,rows),indent=2))


if __name__=='__main__':
    main()
