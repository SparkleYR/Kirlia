"""Report first-attempt matched registrations; never discard a deadline fallback."""
import argparse
import gzip
import itertools
import json
import math
from pathlib import Path


def summary(rows):
    if len(rows) != 48 or any(not row.get('replay') or 'error' in row for row in rows):
        raise ValueError('Expected 48 complete independently replayed battles')
    cases = {(r['id'], r['seed'], r['seat'], r['arm']): r for r in rows}
    ids = sorted({r['id'] for r in rows})
    seeds = sorted({r['seed'] for r in rows})
    if len(ids) != 6 or len(seeds) != 2 or len(cases) != len(rows):
        raise ValueError('Incomplete primary blocks')
    def quant(seq, p):
        return sorted(seq)[math.ceil(p * len(seq)) - 1] if seq else None
    def arm(name):
        games = [r for r in rows if r['arm'] == name]
        ds = [d for r in games for d in r['policy']]
        return dict(games=len(games), wins=sum(r['score'] == 1 for r in games), ties=sum(r['score'] == .5 for r in games),
            decisions=len(ds), generic=sum(d['fall'] for d in ds), expired=sum(d['expired'] for d in ds),
            zero_call_fallbacks=sum(d['fall'] and not d['calls'] for d in ds), calls=sum(d['calls'] for d in ds),
            first_ms=[quant([d['first'] for d in ds if d['first'] is not None], p) for p in [.5, .95]],
            final_ms=[quant([d['final'] for d in ds], p) for p in [.5, .95]],
            actor_overrides=sum(d['changed'] for d in ds), optional_timeouts=(sum(bool(d.get('v_timeout')) for d in ds) if any('v_timeout' in d for d in ds) else None),
            complete_checks=sum(d.get('comparison') is not None for d in ds),
            adverse_found=sum(bool(d.get('threat')) for d in ds),
            cpu_s_per_game=round(sum(r['cpu_ms'] for r in games)/len(games)/1000, 2),
            early_double_losses=sum(v[0]>=2 and v[1]<v[0] for r in games for v in r['faints'].values()))
    by_roster = {}
    openings = transcripts = positive = negative = 0
    for id_ in ids:
        a = z = 0
        for seed, seat in itertools.product(seeds, (0, 1)):
            x, y = (cases[id_, seed, seat, m] for m in ('actor', 'survival'))
            if x['bring'] != y['bring'] or not x['early'] or not y['early']:
                raise ValueError('Unpaired opening')
            a += x['score']; z += y['score']
            positive += y['score'] > x['score']; negative += y['score'] < x['score']
            openings += x['early'][0]['cmd'] != y['early'][0]['cmd']
            transcripts += x['hash'] != y['hash']
        by_roster[id_] = [a, z]
    diffs = [(z-a)/4 for a,z in by_roster.values()]
    draws = [sum(t)/len(ids) for t in itertools.product(diffs,repeat=len(ids))]
    panel = json.loads((Path(__file__).resolve().parents[1] / 'tests/fixtures/competitive/md-recovery-panel-v1.json').read_text())
    events = {r['id']:r['event'] for r in panel['rosters']}
    groups = {}
    for id_,delta in zip(ids,diffs):
        groups.setdefault(events[id_],[]).append(delta)
    event_draws=[sum(sum(g) for g in sample)/sum(map(len,sample)) for sample in itertools.product(groups.values(),repeat=len(groups))]
    return dict(actor=arm('actor'), survival=arm('survival'), by_roster=by_roster,
        gain_pairs=positive, loss_pairs=negative, changed_openings=openings, changed_transcripts=transcripts,
        paired_roster_delta=sum(diffs)/len(ids), descriptive_roster_95=[quant(draws,.025), quant(draws,.975)],
        event_groups=len(groups), descriptive_event_95=[quant(event_draws,.025),quant(event_draws,.975)])


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('files',nargs='+',type=Path)
    args=parser.parse_args()
    rows=[]
    for path in args.files:
        read=gzip.open if path.suffix=='.gz' else open
        with read(path,'rt') as f:
            rows.extend(json.loads(line) for line in f)
    print(json.dumps(summary(rows),indent=2))
