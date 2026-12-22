"""Summarize the raw strategy audit using roster and replay clusters."""
from collections import Counter, defaultdict
import json
from pathlib import Path
import random
import statistics

ROOT = Path('out/strategy-1221')


def load(pattern):
    return [json.loads(line) for p in sorted(ROOT.glob(pattern))
            for line in p.read_text(encoding='utf-8').splitlines() if line.strip()]


def interval(cluster_means):
    rng = random.Random(91221)
    draws = sorted(statistics.mean(rng.choices(cluster_means, k=len(cluster_means))) for _ in range(8000))
    return [round(100 * draws[i], 1) for i in (200, 7799)]


def leagues(pattern, key):
    groups = defaultdict(list)
    for r in load(pattern):
        groups[r['policies'][1]].append(r)
    for name, records in groups.items():
        buckets = defaultdict(list)
        valid = [r for r in records if 'score' in r]
        for r in valid:
            buckets[r[key]].append(r['score'])
        if not valid:
            continue
        scores = [statistics.mean(rows) for rows in buckets.values()]
        print(name, sum(r['score'] for r in valid), len(valid),
              'clustered % interval', interval(scores),
              'rosters', [round(x, 2) for x in scores],
              'seat wins', [(sum(r['score'] for r in valid if r['swap'] == swap),
                             sum(r['swap'] == swap for r in valid)) for swap in (False, True)],
              'errors', len(records) - len(valid))


def main():
    print('Community sheets')
    leagues('revised-panel-*.jsonl', 'i')
    print('Official Las Vegas sheets')
    leagues('regional.jsonl', 'place')
    print('Ablation')
    compare = [*load('ablation-0.jsonl'), *load('revised-ablation-*.jsonl')]
    for mode in ('actor', 'search-only', 'combined'):
        print(mode, Counter((r['policies'][1], r.get('score', 'error'))
              for r in compare if r['policies'][0] == mode))
    print('Human decisions')
    positions = load('heldout-*.jsonl')
    good = [r for r in positions if 'variants' in r]
    print('games', len(set(r['id'] for r in positions)), 'positions', len(positions),
          'kept', len(good), 'exceptions', Counter(r['error'].splitlines()[0] for r in positions if 'error' in r))
    for mode in ('actor', 'search-only', 'combined'):
        by_game = defaultdict(lambda: [0, 0])
        for r in good:
            a = r['variants'][mode]
            by_game[r['id']][0] += a['matched']
            by_game[r['id']][1] += a['n']
        sums = [sum(x[i] for x in by_game.values()) for i in range(2)]
        print(mode, 'matches', sums, 'game-cluster interval', interval([a/b for a, b in by_game.values() if b]))
    print('Strategy interventions')
    for r in load('strategic.jsonl'):
        rank = sorted(r['recs'], key=lambda s: (-s['policyWin'], -s['turnDelta']))
        print(r['i'], r['case'], r['foe'], r['recs'][0]['choice'],
              'best continuation', rank[0]['choice'], rank[0]['policyWin'],
              'coverage flags', [a['preservation'] for a in r['recs'] if 'preservation' in a])


if __name__ == '__main__':
    main()
