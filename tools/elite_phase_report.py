"""Summarize only complete, matched four-roster synthetic experiments."""
import argparse, gzip, itertools, json, math, statistics
from pathlib import Path


IDS=['chateau','school','chad','sunday']
SEEDS=[64901,64933]
ARMS=['baseline','lean']
HASH='1eb5dcc34ba5e11038aea7aea6a0ae6c1fb5e15e9d773d62e91368921b3169fb'
KEYS=set(itertools.product(IDS,SEEDS,[1,2],ARMS))

def quant(ds,q):
    return sorted(ds)[max(0,math.ceil(q*len(ds))-1)] if ds else None

def metrics(gs):
    ds=[d for g in gs for d in g['decisions']]
    lat=[d['total_ms'] for d in ds]
    first=[d['first_valid_ms'] for d in ds if d['first_valid_ms'] is not None]
    return dict(games=len(gs),wins=sum(g['outcome']=='win' for g in gs),decisions=len(ds),fallback=sum(d['fallback'] for d in ds),
        expiries=sum(d['clock_expired'] for d in ds),first_valid_n=len(first),first_median_ms=statistics.median(first) if first else None,first_p95_ms=quant(first,.95),
        total_median_ms=statistics.median(lat),total_p95_ms=quant(lat,.95),nodes=sum(d['nodes'] for d in ds),
        lower_bound_decisions=sum(d['lower_bound_nodes'] for d in ds))

def summary(gs):
    seen=set()
    for g in gs:
        k=(g['opponent'],g['seed'],g['seat'],g['arm'])
        if k not in KEYS or k in seen or g['outcome'] not in ('win','draw','loss') or g['status']!='complete':raise ValueError('unscored/duplicate cell')
        i,s=IDS.index(k[0]),SEEDS.index(k[1])
        if g['deadline_ms']!=5000 or g['budget']!=8192 or g['opponent_policy']!=('independent' if (i+s+k[2])%2 else 'defensive') or g['foe_order']!=['3456','5612'][(s+k[2])%2]:raise ValueError('changed conditions')
        if not g['decisions'] or not g['reference_decisions']:raise ValueError('missing decisions')
        seen.add(k)
    if seen!=KEYS:raise ValueError('incomplete campaign')
    def strata(key):
        return {x:{a:metrics([g for g in gs if g[key]==x and g['arm']==a]) for a in ARMS} for x in sorted({g[key] for g in gs})}
    by=strata('opponent')
    ds=[(by[k]['lean']['wins']-by[k]['baseline']['wins'])/4 for k in IDS]
    bs=[sum(v)/4 for v in itertools.product(ds,repeat=4)]
    return dict(arms={a:metrics([g for g in gs if g['arm']==a]) for a in ARMS},by_roster=by,by_policy=strata('opponent_policy'),by_order=strata('foe_order'),
        by_seed=strata('seed'),paired_win_difference=sum(ds)/4,descriptive_roster_bootstrap=[quant(bs,.025),quant(bs,.975)])

def load(src):
    if not src.is_dir():return [json.loads(l) for l in gzip.decompress(src.read_bytes()).decode().splitlines()]
    gs=[]
    sealed=Path(__file__).resolve().parents[1]/'docs/evidence/elite-contract-v2.json'
    expected=json.loads(sealed.read_text(encoding='utf-8'))
    if expected['panel_sha256']!=HASH:raise ValueError('wrong frozen contract')
    for id in IDS:
        con=json.loads((src/id/'contract.json').read_text())
        if con!=expected:raise ValueError('changed cohort, sources or runtime contract')
        for p in sorted((src/id).glob('*.json')):
            if p.name!='contract.json':gs.append(json.loads(p.read_bytes()))
    return gs

def export(g):
    # No registration payloads, raw text, choices, targets, paths, process IDs
    # or absolute clocks. Keep full phase data for fallback diagnosis; all
    # decisions retain the independent on-time/latency/cost measurements.
    keys=('opponent','outcome','status','seed','seat','deadline_ms','budget','foe_order','opponent_policy','arm')
    row={k:g[k] for k in keys}
    for side in ['decisions','reference_decisions']:
        row[side]=[]
        for d in g[side]:
            cell={k:d[k] for k in ('turn','stage','nodes','lower_bound_nodes','first_valid_ms','total_ms','clock_expired','fallback')}
            t=d['telemetry']
            cell.update({k:t.get(k) for k in ('reason','accepted','rejected','public_log_end_ms','legal_end_ms','projection_end_ms','adapter_ms','worker_submit_ms','dispatch_ms','cutoff_ms','retirement_end_ms')})
            if d['fallback']: cell.update({k:t.get(k) for k in ('phase_trace','events')})
            row[side].append(cell)
    return row

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('src',type=Path);p.add_argument('--save',type=Path);a=p.parse_args()
    gs=load(a.src);out=summary(gs)
    if a.save:
        a.save.write_bytes(gzip.compress(('\n'.join(json.dumps(export(g),separators=(',',':')) for g in gs)+'\n').encode(),mtime=0))
    print(json.dumps(out,indent=2))
