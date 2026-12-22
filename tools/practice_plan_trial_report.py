"""Paired offline preview replication summary; refuses incomplete campaigns."""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
from statistics import median, mean
from math import ceil


def summarize(rows, contract, contract_hash):
    expected=set(itertools.product(contract['rosters'],contract['seeds'],contract['seats'],contract['arms']))
    found={}
    for r in rows:
        k=tuple(r[x] for x in ('roster','seed','seat','arm'))
        if k not in expected or k in found or r['contract_sha256']!=contract_hash or r['protocol']!=contract['protocol']:
            raise ValueError('Unexpected or duplicate cell')
        if any(r.get(x)!=contract[x] for x in ('deadline_ms','preview_deadline_ms','action_deadline_ms','budget','model_id','engine_hash','panel_sha256','manifest_sha256','simulator_revision')):
            raise ValueError('Changed experiment identity')
        if r['status']!='complete' or r['score'] not in (0,.5,1):
            raise ValueError('Censored or incomplete cell')
        found[k]=r
    if set(found)!=expected:
        raise ValueError('Missing cells; no complete paired estimate')
    def lat(x):
        x=sorted(v for v in x if v is not None)
        return {'n':len(x),'p50':median(x) if x else None,'p95':x[ceil(.95*len(x))-1] if x else None}
    byarm={}
    for arm in contract['arms']:
        group=[r for r in rows if r['arm']==arm];d=[x for r in group for x in r['decisions']]
        byarm[arm]=dict(wins=sum(r['score']==1 for r in group),draws=sum(r['score']==.5 for r in group),games=len(group),decisions=len(d),
                        preview_latency_ms=lat(r['preview']['latency_ms'] for r in group),
                        preview_fallback=sum(bool(r['preview']['fallback']) for r in group),
                        reported_preview_changed=sum(bool(r['preview'].get('changed')) for r in group),
                        fallback=sum(bool(x['fallback']) for x in d),
                        expired=sum(bool(x['clock_expired']) for x in d),
                        first_valid_ms=lat(x['first_valid_ms'] for x in d),
                        decision_ms=lat(x['total_ms'] for x in d),
                        total_wall_ms=sum(r['wall_ms'] for r in group),
                        nodes_lower_bound=sum(x['nodes'] or 0 for x in d),
                        nodes_censored=sum(bool(x['nodes_lower_bound']) for x in d))
    clusters={}
    same_preview=0;same_preview_outcome_changes=0
    for roster,seed,seat in itertools.product(contract['rosters'],contract['seeds'],contract['seats']):
        a,b=(found[roster,seed,seat,arm] for arm in contract['arms'])
        aorder=a['preview'].get('order');border=b['preview'].get('order')
        if aorder is not None and aorder==border:
            same_preview+=1
            same_preview_outcome_changes+=int(a['score']!=b['score'])
    for roster in contract['rosters']:
        clusters[roster]={arm:sum(found[roster,seed,seat,arm]['score'] for seed in contract['seeds'] for seat in contract['seats']) for arm in contract['arms']}
    paired=[(x['preview-only']-x['reference'])/(len(contract['seeds'])*len(contract['seats'])) for x in clusters.values()]
    boots=sorted(mean(p) for p in itertools.product(paired,repeat=len(paired)))
    return dict(by_arm=byarm,scores_by_roster=clusters,paired_score_delta=mean(paired),
                same_order_pairs=same_preview,same_order_pairs_with_different_outcomes=same_preview_outcome_changes,
                descriptive_cluster_interval=[boots[max(0,ceil(.025*len(boots))-1)],boots[ceil(.975*len(boots))-1]],
                caveat='Two synthetic roster clusters, no valid generalization claim. Seed and seat are paired, not independent roster samples.')


def public(r):
    keys=('roster','seed','seat','arm','contract_sha256','protocol','status','score','deadline_ms','preview_deadline_ms','action_deadline_ms','budget','model_id','engine_hash','panel_sha256','manifest_sha256','simulator_revision','wall_ms')
    out={k:r[k] for k in keys}
    out['preview']={k:r['preview'].get(k) for k in ('latency_ms','fallback','changed','order')}
    out['decisions']=[{k:d[k] for k in ('fallback','clock_expired','first_valid_ms','total_ms','nodes','nodes_lower_bound')} for d in r['decisions']]
    return out


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('input',type=Path)
    p.add_argument('--export',type=Path)
    a=p.parse_args();raw=(Path(__file__).resolve().parents[1]/'tests/fixtures/competitive/md-practice-preview-v1.json').read_bytes()
    c=json.loads(raw)
    rows=[json.loads(f.read_text()) for f in sorted(a.input.glob('*.json'))] if a.input.is_dir() else json.loads(a.input.read_text())
    h=hashlib.sha256(raw).hexdigest()
    result=summarize(rows,c,h)
    if a.export:
        with a.export.open('x') as f:json.dump([public(r) for r in rows],f,separators=(',',':'))
    print(json.dumps(result,indent=2))


if __name__=='__main__':main()
