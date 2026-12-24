"""Recompute paired entry-campaign results; refuse partial/duplicate cells."""
import argparse
import gzip
from itertools import product
import json
import math
from pathlib import Path


def summary(rows):
    seeds = (60317, 61987)
    ids = [f'progress-{i}' for i in range(1, 7)]
    arms = ('prior', 'entry')
    cells = {(r['id'], r['seed'], r['seat'], r['arm']): r for r in rows}
    if len(rows) != 48 or set(cells) != set(product(ids, seeds, (0, 1), arms)):
        raise ValueError('Expected exactly the 48 predeclared first attempts')
    if not all(r.get('replay') and 'error' not in r and r.get('hash') for r in rows):
        raise ValueError('Incomplete/unverified game')
    def quant(xs, p):
        return sorted(xs)[math.ceil(p * len(xs)) - 1] if xs else None
    def per_arm(a):
        games = [r for r in rows if r['arm'] == a]
        ds = [d for r in games for d in r['policy']]
        def timing(k):
            times = [d[k] for d in ds if d.get(k) is not None]
            return [round(quant(times, p), 1) for p in (.50, .95)]
        return dict(wins=sum(r['score'] == 1 for r in games), draws=sum(r['score'] == .5 for r in games), games=len(games),
            decisions=len(ds), first_ms=timing('first'), final_ms=timing('final'), fallback=sum(d['fall'] for d in ds),
            expired=sum(d['expired'] for d in ds), optional_timeouts=sum(bool(d.get('v_timeout')) for d in ds),
            optional_completed=sum(d.get('comparison') is not None for d in ds), actor_overrides=sum(d['changed'] for d in ds),
            calls=sum(d['calls'] for d in ds), cpu_s_per_game=round(sum(r['cpu_ms'] for r in games) / len(games) / 1000, 2),
            wall_s_per_game=round(sum(r['ms'] for r in games) / len(games) / 1000, 2),
            completed_entry_reviews=sum('entry' in d for d in ds), adverse_entry_reviews=sum((d.get('entry') or {}).get('uncompensated', 0) > 0 for d in ds),
            entry_overrides=sum((d.get('entry') or {}).get('changed', False) for d in ds))
    rosters = {}
    pair_changes = dict(outcomes=0, openings=0, transcripts=0)
    for id_ in ids:
        a = b = 0
        for seed, seat in product(seeds, (0, 1)):
            x, y = [cells[id_, seed, seat, arm] for arm in arms]
            assert x['bring'] == y['bring'] and x['early'] and y['early']
            a += x['score']; b += y['score']
            pair_changes['outcomes'] += x['score'] != y['score']
            pair_changes['openings'] += x['early'][0]['cmd'] != y['early'][0]['cmd']
            pair_changes['transcripts'] += x['hash'] != y['hash']
        rosters[id_] = [a,b]
    delta = [(b - a)/4 for a,b in rosters.values()]
    draw = [sum(r)/6 for r in product(delta, repeat=6)]
    return dict(arms={a:per_arm(a) for a in arms}, by_roster=rosters, changes=pair_changes,
                per_roster_pts_delta=sum(delta)/6, descriptive_roster_block_95=[quant(draw,.025),quant(draw,.975)])


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('files', nargs='+', type=Path)
    rows = []
    for file in p.parse_args().files:
        with (gzip.open if file.suffix == '.gz' else open)(file,'rt') as f:
            rows.extend(json.loads(line) for line in f)
    print(json.dumps(summary(rows), indent=2))
