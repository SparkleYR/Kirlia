"""Verify the complete 64-cell manifest and score every game including fallbacks."""
from collections import Counter
from itertools import product
from pathlib import Path
import argparse, gzip, json, math, statistics
ARMS=('actor','lean-search','lean-actor','independent')
SEEDS=(21313,21929)
def q(v,p):
    return sorted(v)[max(0,math.ceil(len(v)*p)-1)] if v else None
def counts(games):
    d=[x for g in games for x in g['decisions']]
    r=[x for g in games for x in g['reference']]
    first=[x['first'] for x in d if x['first'] is not None]
    times=[x['ms'] for x in d]
    return dict(games=len(games),wins=sum(g['score']==1 for g in games),draws=sum(g['score']==.5 for g in games),
                n=len(d),expiration=sum(x['expiry'] for x in d),fallback=sum(x['fallback'] for x in d),
                first_valid=len(first),first_median=statistics.median(first) if first else None,first_p95=q(first,.95),
                median=statistics.median(times),p95=q(times,.95),nodes=sum(x['nodes'] for x in d),
                lower=sum(x['lower'] for x in d),reference_fallback=sum(x['fallback'] for x in r),reference_n=len(r))
def summary(contract,gs):
    rosters=contract['rosters']
    if len(rosters)!=4 or len(set(rosters))!=4 or contract['arms']!=list(ARMS) or contract['seeds']!=list(SEEDS) or contract['deadline']!=3000 or contract['cap']!=480:
        raise ValueError('Changed contract')
    expected=set(product(rosters,ARMS,SEEDS,(1,2)))
    keys=[(g['roster'],g['arm'],g['seed'],g['seat']) for g in gs]
    if set(keys)!=expected or len(keys)!=len(expected):raise ValueError('Incomplete or duplicate match cells')
    for g in gs:
        if not g['complete'] or g['score'] not in [0,.5,1] or g['foeOrder']!=['3412','5634'][(SEEDS.index(g['seed'])+g['seat'])%2] or g['deadline']!=3000 or g['cap']!=480:
            raise ValueError('Censored or mismatched game')
        for d in g['decisions']:
            if not 0<=d['nodes']<=480 or d['ms']<0 or (d['first'] is None)!=bool(d['fallback']) or (d['first'] is not None and not 0<=d['first']<3000):
                raise ValueError('Incorrect deadline/cost measurement')
    clusters={r:{a:sum(g['score'] for g in gs if g['arm']==a and g['roster']==r) for a in ARMS} for r in rosters}
    diffs=[(row['lean-actor']-row['lean-search'])/4 for row in clusters.values()]
    boot=[statistics.mean(combination) for combination in product(diffs,repeat=4)]
    pairs={};opchanges=Counter()
    for g in gs:
        k=(g['roster'],g['seed'],g['seat'])
        pairs.setdefault(k,{})[g['arm']]=g['decisions'][0]['choice']
    for a in ARMS:
        opchanges[a]=sum(row[a]!=row['lean-actor'] for row in pairs.values())
    def bounds(values):
        estimates=[statistics.mean(x) for x in product(values,repeat=4)]
        return [q(estimates,.025),q(estimates,.975)]
    rates={a:bounds([v[a]/4 for v in clusters.values()]) for a in ARMS}
    return dict(roster_cluster_score_intervals=rates,by_arm={a:counts([g for g in gs if g['arm']==a]) for a in ARMS},roster_scores=clusters,
                matched_opening_changes_vs_lean_actor=opchanges,paired_actor_delta=statistics.mean(diffs),
                roster_cluster_descriptive_95=[q(boot,.025),q(boot,.975)])
def load(src):
    if src.is_file():
        obj=json.loads(gzip.decompress(src.read_bytes()));return obj['contract'],obj['games']
    contracts=[json.loads(p.read_bytes()) for p in src.glob('*/contract.json')]
    if len(contracts)!=4 or any(v!=contracts[0] for v in contracts):raise ValueError('Mismatched shards')
    return contracts[0],[json.loads(p.read_bytes()) for p in sorted(src.glob('*/*.json')) if p.name!='contract.json']
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('src',type=Path);p.add_argument('--save',type=Path);a=p.parse_args()
    c,g=load(a.src);result=summary(c,g)
    if a.save:a.save.write_bytes(gzip.compress(json.dumps(dict(contract=c,games=g),separators=(',',':')).encode(),mtime=0))
    print(json.dumps(result,indent=2))
