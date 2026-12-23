"""Report the exact held-out forecast-only cells and native order coverage."""
import argparse,collections,json
from pathlib import Path
from recovery_strategy_endgame_report import sha,p50,p95
def profiles(r):return {'cheap':[r['cheap']],'first-world':r['worlds'][:1],'all-worlds':r['worlds'],'raw-worlds':r['rawWorlds']}
def matching(w,p):return next((x for x in w.get('pairs',[]) if (x['own'],x['foe'])==(p['own'],p['foe'])),None)
def order(w,p):
    x=matching(w,p);return bool(x and x['sign'] is not None and x['sign']==p['sign'])
def actual(w,p):
    x=matching(w,p);return bool(x and x['executed'] and x['executed']['both'] and p['executed']['both'] and x['executed']['order']==p['executed']['order'])
def report(file):
    lines=[json.loads(x) for x in file.read_text().splitlines()];h,rows=lines[0],lines[1:];base=Path(__file__).parent;meta=json.loads((base.parent/'tests/fixtures/competitive/md-recovery-panel-v1.json').read_text())
    if h['source_hash']!=sha(base/'recovery_strategy_product_forecast.cjs') or h['projection_hash']!=sha(base/'recovery_projection.cjs') or h['contract']['panel']!=meta['sha256']:raise ValueError('Source/panel mismatch')
    expected={(x['id'],s,o) for x in meta['rosters'] for s in h['contract']['seats'] for o in x['orders']};seen=set()
    for r in rows:
        k=(r['case'],r['seat'],r['bring']);
        if k in seen or k not in expected:raise ValueError('Duplicate or unexpected opening')
        seen.add(k)
        if not r['timely'] and r['worlds'] or r['timely'] and r['ms']>=h['contract']['deadline']:raise ValueError('Late world counted')
    if seen!=expected:raise ValueError('Incomplete openings')
    out={'openings':len(rows),'timely':sum(r['timely'] for r in rows),'joint':sum(r['joint'] is True for r in rows),'raw_timely':sum(r['rawTimely'] for r in rows),'unsupported':sum(bool(r['unsupported']) for r in rows),'warm_ms':h['warm_ms'],'forecast_p50_ms':p50([r['ms'] for r in rows]),'forecast_p95_ms':p95([r['ms'] for r in rows]),
      'statuses':dict(collections.Counter(r['status'] for r in rows)),'profiles':{},'all_world_misses':[]}
    for key in ('cheap','first-world','all-worlds','raw-worlds'):
        c=collections.Counter()
        for r in rows:
            ws=profiles(r)[key];c['worlds']+=len(ws);c['valid_worlds']+=sum(w['valid'] for w in ws);c['mapped_joint']+=any(w.get('mapped',False) for w in ws)
            c['illegal_hypothesis_worlds']+=sum(any(not m['nativeAbility'] for m in w.get('foe',[])) for w in ws)
            strict=[p for p in r['truth'] if p['sign']];c['strict_pairs']+=len(strict);c['ties']+=len(r['truth'])-len(strict)
            c['all_strict_same_world']+=bool(strict and any(all(order(w,p) for p in strict) for w in ws))
            for p in strict:
                covered=any(order(w,p) for w in ws);c['strict_covered']+=covered
                if p['interacting']:
                    c['interacting_strict']+=1;c['interacting_covered']+=covered
                    if p['executed']['both']:c['interacting_both_executed']+=1;c['executed_order_covered']+=any(actual(w,p) for w in ws)
                    elif p['executed'].get('faintNoMove'):c['interacting_faint_without_move']+=1
                if key=='all-worlds' and not covered:out['all_world_misses'].append({'case':r['case'],'seat':r['seat'],'bring':r['bring'],'own':p['own'],'foe':p['foe'],'truth_sign':p['sign'],'worlds':[matching(w,p) for w in ws]})
            for z in r['foe']:
                candidates=[m for w in ws for m in w.get('foe',[]) if m['species']==z['species']];speeds=[m['speed'] for m in candidates]
                c['foe_active']+=1;c['exact_speed']+=z['speed'] in speeds;c['speed_range']+=bool(speeds and min(speeds)<=z['speed']<=max(speeds))
                for f in ('item','ability'):
                    if not z[f]:continue
                    k=('revealed_' if z[f+'Known'] else 'hidden_')+f;c[k]+=1;c[k+'_covered']+=any(m[f]==z[f] for m in candidates)
                if z['abilityKnown'] and not z['abilityLedgerKnown']:c['public_ability_not_ledger']+=1
                if z['item']=='choicescarf' and not z['itemKnown']:
                    c['hidden_scarf']+=1;c['hidden_scarf_item']+=any(m['item']==z['item'] for m in candidates);c['hidden_scarf_speed']+=z['speed'] in speeds
        out['profiles'][key]=dict(c)
    return out
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('evidence',type=Path);a=p.parse_args();print(json.dumps(report(a.evidence),indent=2))
