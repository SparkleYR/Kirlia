"""Aggregate completed paired M-D games; never convert missing games into losses."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import random
from statistics import mean

ARMS = ('actor', 'search-only', 'combined', 'independent')


def quantile(values, q):
    if not values:
        return None
    values = sorted(values)
    i = (len(values) - 1) * q
    lo = int(i)
    return round(values[lo] + (values[min(lo + 1, len(values)-1)] - values[lo]) * (i-lo), 3)


def summarize(rows):
    files = {(r.get('deadline_ms'),r.get('split'), r.get('baseline'), r.get('engine_hash','dcb724553d09b803416bdb8903a49225fc56e4efa35f36464e614ba4ffbed4d2'), r.get('panel'), r.get('budget',8192), r.get('opponent','defensive')) for r in rows}
    if len(files)>1:
        raise ValueError('Mixed protocol, panel or baseline')
    by, blocks = {}, defaultdict(list)
    for r in rows:
        key=(r['roster'],r['seed'],r['swap'],r['arm'])
        if key in by:
            raise ValueError('Duplicate game '+str(key))
        by[key]=r
        if r.get('score') is not None and not r.get('error') and not r.get('censored'):
            blocks[(r['roster'],r['seed'])].append(r)
    complete=[group for group in blocks.values() if {(r['arm'],r['swap']) for r in group}
              =={(a,sw) for a in ARMS for sw in (True,False)}]
    paired=[r for g in complete for r in g]
    def scorecard(subset):
        return {a:{'wins':sum(r['score']==1 for r in subset if r['arm']==a),
                   'draws':sum(r['score']==.5 for r in subset if r['arm']==a),
                   'completed':sum(r['arm']==a for r in subset)} for a in ARMS}
    samples=defaultdict(list)
    for r in paired:
        samples[r['roster']].append(r)
    # Resample complete rosters (not repeated seats, seeds, or decisions).
    # Small cluster counts cannot support a useful generalization interval.
    intervals={}
    for other in ('actor','search-only','independent'):
        delta=[mean(r['score'] for r in g if r['arm']=='combined')-mean(r['score'] for r in g if r['arm']==other) for g in samples.values()]
        boot_rng=random.Random(39977)
        boots=[mean(boot_rng.choices(delta,k=len(delta))) for _ in range(4000)] if len(delta)>=6 else []
        intervals[other]={'paired_rosters':len(delta),'mean_roster_delta':mean(delta) if delta else None,
                          'roster_bootstrap_95':[quantile(boots,.025),quantile(boots,.975)] if boots else None}
    clocks={}
    for arm in ARMS:
        d=[x for r in rows if r['arm']==arm for x in r.get('decisions',[])]
        clocks[arm]={'decisions':len(d),'fallbacks':dict(Counter(x['fallback'] for x in d if x.get('fallback'))),
                     'above_18_seconds':sum(x['ms']>18000 for x in d),
                     'ms_median':quantile([x['ms'] for x in d],.5),'ms_p95':quantile([x['ms'] for x in d],.95),
                     'max_ms':max((round(x['ms'],2) for x in d),default=None),
                     'median_simulated_choices':quantile([x['simulated_choices'] for x in d],.5)}
    return {'recorded_games':len(rows),'completed_games':sum(r.get('score') is not None for r in rows),
            'error_games':sum(bool(r.get('error')) for r in rows),'censored_games':sum(bool(r.get('censored')) for r in rows),
            'paired_blocks':len(complete),'unpaired_or_incomplete_games':len(rows)-len(paired),
            'per_arm_paired_only':scorecard(paired),
            'per_archetype_paired_only':{x:scorecard([r for r in paired if r['archetype']==x]) for x in sorted({r['archetype'] for r in paired})},
            'roster_level_comparison':intervals,'latency_all_available_decisions':clocks}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('logs', type=Path,nargs='+')
    print(json.dumps(summarize([json.loads(line) for f in p.parse_args().logs for line in f.read_text().splitlines() if line]),indent=2))
