"""Strict first-attempt accounting for both registered, paired offline designs."""
import collections
import itertools
import json
import math
import statistics
import sys
from pathlib import Path

def nearest(values, q):
    return sorted(values)[math.ceil(len(values) * q) - 1]

def report(directory, broader=False):
    cells = {}
    names = ['rain', 'trickroom', 'sand', 'commander'] if broader else list(range(1,7))
    roster_ids = [f'recovery-{n}' if broader else f'recovery-top-{n}' for n in names]
    seeds = [62047,63029] if broader else [61417,61949]
    challenger = 'broad' if broader else 'winpath'
    for i, rid in enumerate(roster_ids, 1):
        for line in (directory / f'{names[i-1]}.jsonl').read_text().splitlines():
            x = json.loads(line)
            assert x['id'] == rid and x.get('replay') is True and x['score'] in (0, .5, 1), x
            k = x['id'], x['seed'], x['seat'], x['arm']
            assert k not in cells
            cells[k] = x
    assert len(cells) == 8*len(names)
    rows, diffs, changed_games, discordant = {}, [], 0, 0
    for r in roster_ids:
        wins = collections.Counter()
        for seed, seat in itertools.product(seeds, [0, 1]):
            a, b = [cells[r, seed, seat, arm] for arm in ('actor', challenger)]
            assert a['bring'] == b['bring'] == (None if seed == seeds[0] else '1256')
            changed_games += a['hash'] != b['hash']
            discordant += a['score'] != b['score']
            for arm, x in [('actor', a), (challenger, b)]: wins[arm] += x['score']
        rows[r] = dict(wins)
        diffs.append((wins[challenger] - wins['actor']) / 4)
    stats = {}
    for arm in ['actor', challenger]:
        games = [r for r in cells.values() if r['arm'] == arm]
        d = [z for r in games for z in r['policy']]
        vs = [z['comparison'] for z in d if z.get('comparison')]
        first = [z['first'] for z in d if z['first'] is not None]
        final = [z['final'] for z in d]
        stats[arm] = dict(wins=sum(r['score']==1 for r in games),draws=sum(r['score']==.5 for r in games),games=len(games),decisions=len(d),
            fallback=sum(z['fall'] for z in d),expired=sum(z['expired'] for z in d),changed=sum(z['changed'] for z in d),
            first50=nearest(first,.5), first95=nearest(first,.95), final50=nearest(final,.5), final95=nearest(final,.95),
            observed_calls=sum(z['calls'] for z in d), cpu_s=sum(r['cpu_ms'] for r in games)/1000,
            comparisons=len(vs), verifier_timed_out=sum(bool(z.get('v_timeout')) for z in d),
            outcomes=dict(collections.Counter(z['exit'] for z in vs)),dispatch=dict(collections.Counter(z['v_exit'] for z in d if z.get('v_exit'))))
    dist = [sum(a)/len(a) for a in itertools.product(diffs,repeat=len(diffs))]
    return dict(arms=stats,rosters=rows,paired_different_transcripts=changed_games,paired_changed_outcomes=discordant,
                roster_delta=statistics.mean(diffs),roster_percentile_95=[nearest(dist,.025),nearest(dist,.975)],
                nonzero_roster_probability_upper_if_none=1-.05**(1/len(diffs)) if not any(diffs) else None)

if __name__=='__main__':
    print(json.dumps(report(Path(sys.argv[1]), '--broader' in sys.argv[2:]),indent=2))
