"""Report all outcomes and fallbacks in the fixed native endgame trial, not independent-seed confidence."""
import argparse
from itertools import product
import json
from math import ceil
from pathlib import Path
from statistics import mean,median

CASES=('fire-water','grass-water','dragon-fairy','paired-guard','water-steel')
SEEDS={65011,65027,65033,65053,65063,65071}
ARMS=('reference','terminal')


def summarize(rows):
    found={}
    for r in rows:
        key=r['id'],r['swap']
        if key in found or key not in set(product(CASES,(False,True))):raise ValueError('Unknown or duplicate case')
        if len(r['outcomes'])!=len(SEEDS) or {x['seed'] for x in r['outcomes']}!=SEEDS:raise ValueError('Incomplete seeds')
        for a in ARMS:
            if any(x[a] not in (1,0,-1,None) for x in r['outcomes']):raise ValueError('Unexpected outcome')
            if not r['selection'][a]['fallback'] and not r['selection'][a]['first_valid_ms']<5000:raise ValueError('Late result')
        found[key]=r
    if set(found)!=set(product(CASES,(False,True))):raise ValueError('Incomplete five-case mirrored design')
    out={};groups={}
    for a in ARMS:
        o=[x[a] for r in rows for x in r['outcomes']]
        t=[r['selection'][a]['first_valid_ms'] for r in rows if not r['selection'][a]['fallback']]
        out[a]=dict(wins=o.count(1),draws=o.count(0),losses=o.count(-1),censored=o.count(None),n=len(o),
                    fallbacks=len(rows)-len(t),choices=len(rows),first_valid_p50_ms=median(t) if t else None,
                    first_valid_p95_ms=sorted(t)[ceil(len(t)*.95)-1] if t else None)
    for case in CASES:
        groups[case]={a:sum(v[a]==1 for r in rows if r['id']==case for v in r['outcomes']) for a in ARMS}
    res=dict(arms=out,wins_by_case=groups,independent_fixed_cases=len(CASES))
    if not any(v['censored'] for v in out.values()):
        ds=[(v['terminal']-v['reference'])/(2*len(SEEDS)) for v in groups.values()]
        b=sorted(mean(p) for p in product(ds,repeat=len(ds)))
        res.update(paired_win_delta=mean(ds),descriptive_case_bootstrap=[b[ceil(.025*len(b))-1],b[ceil(.975*len(b))-1]])
    return res


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('jsonl',type=Path);args=p.parse_args()
    print(json.dumps(summarize([json.loads(l) for l in args.jsonl.read_text().splitlines() if l.strip()]),indent=2))
