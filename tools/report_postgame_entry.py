"""Summarize complete paired postgame-entry trials; no selective complete-case wins."""
import argparse
import gzip
from itertools import product
import json
from math import ceil
from pathlib import Path
from statistics import mean, median
from hashlib import sha256


def percentile(xs,q):
    return sorted(xs)[max(0,ceil(q*len(xs))-1)] if xs else None


def summary(rows,c,contract_hash,source_hash):
    expected=set(product(c['rosters'],c['seats'],c['arms']))
    found={}
    for r in rows:
        k=r['roster'],r['seat'],r['arm']
        if (k not in expected or k in found or r['protocol']!=c['protocol'] or
             r['contract']!=contract_hash or r['source']!=source_hash):
            raise ValueError('Unexpected, duplicated or differently configured cell')
        if r['status']!='complete' or r['score'] not in (0,.5,1):
            raise ValueError('No paired estimate for a censored/missing outcome')
        found[k]=r
    if set(found)!=expected:raise ValueError('Incomplete pairing; no win-rate comparison')
    by_arm={}
    for arm in c['arms']:
        rs=[r for r in rows if r['arm']==arm]
        d=[x for r in rs for x in r['decisions']]
        win=sum(r['score']==1 for r in rs);draw=sum(r['score']==.5 for r in rs)
        t=[x['first_valid_ms'] for x in d if x.get('first_valid_ms') is not None]
        times=[x['total_ms'] for x in d if x.get('total_ms') is not None]
        nodes=[x['nodes'] for x in d if x.get('nodes') is not None]
        by_arm[arm]=dict(games=len(rs),wins=win,draws=draw,losses=len(rs)-win-draw,win_rate=win/len(rs),
             decisions=len(d),eligible_entry_opportunities=sum(r['opportunities'] for r in rs),
             fallbacks=sum(bool(x['fallback']) for x in d),expired=sum(bool(x['clock_expired']) for x in d),
             valid_incumbents=len(t),first_valid_conditional_ms={'p50':median(t) if t else None,'p95':percentile(t,.95)},
             total_decision_ms={'p50':median(times) if times else None,'p95':percentile(times,.95)},
             total_nodes=sum(nodes),median_nodes=median(nodes) if nodes else None,
             nodes_censored=sum(bool(x.get('nodes_lower_bound')) for x in d),wall_seconds=sum(r['wall_ms'] for r in rs)/1000)
    by_roster={roster:{arm:sum(found[roster,seat,arm]['score'] for seat in c['seats']) for arm in c['arms']}
               for roster in c['rosters']}
    effects=[(v['entry']-v['reference'])/len(c['seats']) for v in by_roster.values()]
    boots=[mean(cell) for cell in product(effects,repeat=len(effects))]
    return dict(complete=len(rows),by_arm=by_arm,score_by_roster=by_roster,paired_score_difference=mean(effects),
                descriptive_paired_roster_bootstrap=[percentile(boots,.025),percentile(boots,.975)],
                independent_rosters=len(effects),
                interpretation='One fixed seed, four synthetic opposing rosters, both seats; insufficient to establish general competitive gain.')


def public_rows(rows):
    # Positive allowlist: never package a private path, raw exception, team,
    # input, OCR, result message or process-local absolute clock.
    game=('protocol','contract','source','roster','seat','arm','status','score','turns','opportunities','wall_ms')
    decision=('side','turn','stage','nodes','nodes_lower_bound','expansions','total_ms','first_valid_ms',
              'last_valid_ms','clock_expired','returned_after_deadline','verified_model','joint','fallback')
    for row in sorted(rows,key=lambda r:(r['roster'],r['seat'],r['arm'])):
        result={k:row[k] for k in game}
        for side in ('decisions','reference'):
            result[side]=[{k:(bool(d[k]) if k=='fallback' else d[k]) for k in decision} for d in row[side]]
        yield result


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('input',type=Path)
    parser.add_argument('--export',type=Path,help='Write a new gzip JSONL of allowlisted synthetic metrics only')
    a=parser.parse_args()
    root=Path(__file__).resolve().parents[1]
    raw=(root/'tests/fixtures/competitive/md-postgame-entry-clock-v1.json').read_bytes()
    c=json.loads(raw)
    if a.input.is_dir():rows=[json.loads(p.read_text()) for p in sorted(a.input.glob('*.json'))]
    else:
        with gzip.open(a.input,'rt',encoding='utf8') as f:rows=[json.loads(l) for l in f]
    source=(root/'tools/bench_postgame_entry.cjs').read_text(encoding='utf8').encode()
    result=summary(rows,c,sha256(raw).hexdigest(),sha256(source).hexdigest())
    if a.export:
        encoded=b''.join((json.dumps(r,separators=(',',':'))+'\n').encode() for r in public_rows(rows))
        with a.export.open('xb') as dest:
            with gzip.GzipFile(filename='',mode='wb',fileobj=dest,mtime=0) as zipped:zipped.write(encoded)
    print(json.dumps(result,indent=2))
if __name__=='__main__':
    main()
