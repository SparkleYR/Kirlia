"""Complete-case sealed paired preview report, roster-level aggregation."""
import argparse
import itertools
import json
from pathlib import Path
from statistics import mean,median
from math import ceil

ARMS=['baseline','coherent','robust']
SEEDS=[64811,64823]
ORDERS=['1234','3456','5612']
ROSTERS={'chateau','school','chad','sunday'}
SHA='1eb5dcc34ba5e11038aea7aea6a0ae6c1fb5e15e9d773d62e91368921b3169fb'


def summary(d):
    if d['panel_sha256']!=SHA or d['seeds']!=SEEDS or d['arms']!=ARMS or d['opposing_orders']!=ORDERS or d['deadline_ms']!=5000:raise ValueError('Changed contract')
    if len(d['rows'])!=4 or {r['id'] for r in d['rows']}!=ROSTERS:raise ValueError('Incomplete roster clusters')
    for r in d['rows']:
        expected=set(itertools.product(range(3),range(3),SEEDS,[False,True]))
        found={(g['world'],g['plan'],g['seed'],g['swap']) for g in r['games']}
        if len(r['games'])!=36 or found!=expected or any(g['score'] not in (0,.5,1) for g in r['games']):raise ValueError('Incomplete/censored/duplicate')
        if set(r['selection'])!=set(ARMS):raise ValueError('Missing arm')
    def lat(xs):
        xs=sorted(x for x in xs if x is not None)
        return dict(n=len(xs),p50=median(xs) if xs else None,p95=xs[ceil(.95*len(xs))-1] if xs else None)
    def metrics(v):
        return {'games':len(v),'wins':sum(g['score']==1 for g in v),'draws':sum(g['score']==.5 for g in v),'score':sum(g['score'] for g in v)}
    by_arm={}
    for idx,arm in enumerate(ARMS):
        selections=[r['selection'][arm] for r in d['rows']]
        games=[g for r in d['rows'] for g in r['games'] if g['plan']==idx]
        by_arm[arm]={**metrics(games),'selection_ms':lat(s['elapsed_ms'] for s in selections),
          'first_valid_ms':lat(s['first_valid_ms'] for s in selections),
          'warmup_ms':lat(s['warmup_ms'] for s in selections),'generic_fallbacks':sum(bool(s['fallback']) for s in selections),
          'clock_expiries':sum(bool(s['clock_expired']) for s in selections),'unsupported_profile':sum(bool(s['unsupported']) for s in selections),
          'refined':sum(s['stage']==arm for s in selections) if arm!='baseline' else sum(s['stage']=='stock' for s in selections),
          'changed_order':sum(r['selection'][arm]['order']!=r['selection']['baseline']['order'] for r in d['rows']),
          'scored_cells':sum(s.get('scored_cells') or 0 for s in selections)}
    by_roster={r['id']:{arm:{**metrics([g for g in r['games'] if g['plan']==i]),
                                  'order':r['selection'][arm]['order'],'stage':r['selection'][arm]['stage']} for i,arm in enumerate(ARMS)} for r in d['rows']}
    by_order={o:{arm:metrics([g for r in d['rows'] for g in r['games'] if g['world']==w and g['plan']==i]) for i,arm in enumerate(ARMS)} for w,o in enumerate(ORDERS)}
    contrasts={}
    for arm in ARMS[1:]:
        ds=[(v[arm]['score']-v['baseline']['score'])/12 for v in by_roster.values()]
        boot=sorted(mean(z) for z in itertools.product(ds,repeat=len(ds)))
        contrasts[arm]={'roster_delta':ds,'mean':mean(ds),'descriptive_roster_bootstrap':[boot[max(0,ceil(.025*len(boot))-1)],boot[ceil(.975*len(boot))-1]]}
    return {'by_arm':by_arm,'by_roster':by_roster,'by_order':by_order,'contrasts':contrasts,'scope':'4 independent roster clusters; 3 artificial unweighted opposing fours; actor-only shared continuation; descriptive, not deployment precision.'}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('result',type=Path);a=p.parse_args()
    print(json.dumps(summary(json.loads(a.result.read_text())),indent=2))
