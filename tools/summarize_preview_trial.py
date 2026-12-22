"""Aggregate completed preview trials without treating seats as independent.

Bootstrap samples whole roster blocks; only complete paired rosters enter
the effect estimate. The interval is descriptive for the tested synthetic
rosters, not a confidence interval for tournament or ladder win rates.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import random
from statistics import mean, median


def summarize(rows, *, samples=10000, seed=91872):
    groups = defaultdict(list)
    ids = [row['roster'] for row in rows]
    if len(set(ids)) != len(ids):
        raise ValueError('Duplicate roster trial')
    for row in rows:
        groups[row['archetype']].append(row)

    def aggregate(block):
        wins = [0, 0]
        draws = [0, 0]
        completed = [0, 0]
        invalid = [0, 0]
        deltas = []
        for row in block:
            pairs = defaultdict(dict)
            for game in row['evaluation_games']:
                arm = game['plan']
                key = (game['world'], game['seed'], game['swap'])
                if arm not in (0, 1) or arm in pairs[key]:
                    raise ValueError('Duplicate or unknown evaluation arm')
                pairs[key][arm] = game['score']
                if game['score'] is None:
                    invalid[arm] += 1
                else:
                    completed[arm] += 1
                    wins[arm] += int(game['score'] == 1)
                    draws[arm] += int(game['score'] == .5)
            seeds = {key[1] for key in pairs}
            if len(seeds) == 1:
                expected = {(w, next(iter(seeds)), swap) for w in (0, 1) for swap in (False, True)}
                if not set(pairs).issubset(expected):
                    raise ValueError('Unexpected world or seat')
                for key in expected:
                    for arm in (0, 1):
                        if arm not in pairs.get(key, {}):
                            invalid[arm] += 1
            else:
                raise ValueError('Expected one held-out evaluation seed per roster')
            if set(pairs) == expected and all(set(pair) == {0, 1} and None not in pair.values()
                                              for pair in pairs.values()):
                deltas.append(mean(pair[1]-pair[0] for pair in pairs.values()))
        effect = None
        if deltas:
            rng = random.Random(seed)
            boot = sorted(mean(rng.choices(deltas, k=len(deltas))) for _ in range(samples))
            effect = dict(paired_complete_rosters=len(deltas), difference=mean(deltas),
                          interval_95=[boot[int(.025*samples)], boot[min(samples-1,int(.975*samples))]],
                          note='Descriptive paired-roster bootstrap, synthetic roster scope')
        return dict(rosters=len(block), different_preview=sum(r['baseline']!=r['selected'] for r in block),
                    baseline=dict(wins=wins[0], draws=draws[0], completed=completed[0], missing=invalid[0]),
                    challenger=dict(wins=wins[1], draws=draws[1], completed=completed[1], missing=invalid[1]),
                    hypothesis_rollouts=sum(len(r['selection_games']) for r in block),
                    incomplete_hypothesis_rollouts=sum(g['score'] is None for r in block for g in r['selection_games']),
                    no_hypothesis_rollouts=[r['roster'] for r in block if not r['selection_games']],
                    selection_latency_s=dict(median=median(r['selection_ms']/1000 for r in block),
                                             min=min(r['selection_ms']/1000 for r in block),
                                             max=max(r['selection_ms']/1000 for r in block)),
                    paired_effect=effect)
    if not rows:
        return {'roster_ids':[], 'overall':None, 'by_archetype':{}}
    splits = sorted({r['split'] for r in rows})
    if len(splits) != 1:
        raise ValueError('Do not mix development and holdout rows')
    return dict(split=splits[0], roster_ids=ids, overall=aggregate(rows),
                by_archetype={key:aggregate(block) for key,block in sorted(groups.items())})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    args = parser.parse_args()
    rows = [json.loads(line) for line in args.input.read_text().splitlines() if line.strip()]
    print(json.dumps(summarize(rows), indent=2))


if __name__ == '__main__':
    main()
