"""Validate and summarize completed paired priority experiments, including null outcomes."""
from pathlib import Path
from statistics import median
import argparse
import json
from math import ceil
from random import Random

CASES = ['grassy-fresh-denial','grassy-spent-denial','terrain-replaced','room-last-turn','wind-fast-pair','conditional-sucker','team-priority-block','no-emergency-control']
HELD = [65101,65111,65119,65123,65129,65141]
FIELD_HELD = [65203,65213,65239,65257,65267,65269]


def report(payload):
    ladder = 'contract' in payload
    rows = payload['rows']
    if len(rows)!=8:
        raise ValueError('incomplete campaign')
    if ladder:
        if (payload['contract'].get('deadline')!=3000 or payload['contract'].get('maxChoose')!=480
            or payload['contract'].get('held')!=FIELD_HELD or payload['contract'].get('seats')!=[1,2]):
            raise ValueError('changed matched ladder conditions')
        if payload['contract']['panel']!='d4bb326a80b2ac36c8a38fe3e7267436e86c1a050a741b2793aa4a642b3b4147':
            raise ValueError('different ladder panel')
        clusters = sorted(set(r['roster'] for r in rows))
        if len(clusters)!=4 or {(r['roster'],r['seat']) for r in rows}!={(x,s) for x in clusters for s in (1,2)}:
            raise ValueError('missing or duplicate roster-seat')
    else:
        cfg=payload['cfg']
        if (cfg.get('deadlineMs')!=3000 or cfg.get('maxChoose')!=480 or cfg.get('held')!=HELD
            or cfg.get('probes')!=[60013,60017] or cfg.get('seats')!=[1,2] or cfg.get('depth')!=24):
            raise ValueError('changed controlled conditions')
        clusters = CASES
        if set(r['id'] for r in rows)!=set(CASES):raise ValueError('missing case')
    observed=[]
    for r in rows:
        if ladder and not r.get('d'):
            if r['held']:raise ValueError('outcome without a decision')
            continue
        observed.append(r)
        if set(r['d'])!={'lean','verify'}:raise ValueError('missing arm')
        if ladder:
            if sorted(o['seed'] for o in r['held'])!=FIELD_HELD:raise ValueError('missing paired ladder seed')
        else:
            if sorted((o['seat'],o['seed']) for o in r['held'])!=[(s,n) for s in (1,2) for n in HELD]:
                raise ValueError('incomplete paired laboratory seeds')
        if any(o[a] not in (None,-1,0,1) for o in r['held'] for a in ('lean','verify')):raise ValueError('invalid outcome')
        if any(v['nodes']>480 for v in r['d'].values()):raise ValueError('budget exceeded')
    outcomes=[o for r in observed for o in r['held']]
    def timing(vals):
        if not vals:return [None,None]
        return [round(median(vals)), round(sorted(vals)[ceil(len(vals)*.95)-1])]
    def metrics(a):
        d=[r['d'][a] for r in observed]
        return dict(wins=sum(o[a]==1 for o in outcomes),losses=sum(o[a]==-1 for o in outcomes),ties=sum(o[a]==0 for o in outcomes),
            unknown=sum(o[a] is None for o in outcomes),nodes=sum(x['nodes'] for x in d),lower_bounds=sum(x['lower'] for x in d),
            total_ms=timing([x['totalMs'] for x in d]),first_ms=timing([x['firstMs'] for x in d if x['firstMs'] is not None]),
            fallback=sum(not x['inferred'] for x in d),expiry=sum(x['expired'] for x in d))
    groups={}
    for c in clusters:
        group=[o for r in observed if r.get('id',r.get('roster'))==c for o in r['held']]
        groups[c]=dict(n=len(group),lean=sum(o['lean']==1 for o in group),verify=sum(o['verify']==1 for o in group))
    diff=[(g['verify']-g['lean'])/g['n'] for g in groups.values() if g['n']]
    interval=None
    if diff and not any(o[a] is None for o in outcomes for a in ('lean','verify')):
        rng=Random(1319);deltas=sorted(sum(rng.choices(diff,k=len(diff)))/len(diff) for _ in range(10000));interval=[deltas[249],deltas[9749]]
    return dict(arms={a:metrics(a) for a in ['lean','verify']},groups=groups,roster_or_case_interval=interval,n_scored=len(observed),
        changed=sum(r['d']['lean']['choice']!=r['d']['verify']['choice'] for r in observed),
        threshold=sum(r['info']['threshold'] for r in observed) if ladder else None,
        verified=sum(r['d']['verify']['stage']=='allocation' for r in observed),
        sensitive_cells=None if ladder else sum(t['separated'] for r in observed for t in r['tested']),
        paired_outcome_changes=sum(o['lean']!=o['verify'] for o in outcomes if o['lean'] is not None and o['verify'] is not None))


if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('rows',type=Path);args=ap.parse_args()
    print(json.dumps(report(json.loads(args.rows.read_text())),indent=2))
