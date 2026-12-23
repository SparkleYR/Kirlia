"""Strict portable summaries for recovery priority and preview evidence."""
import argparse
import gzip
import itertools
import json
import math
from pathlib import Path
import random
from statistics import mean, median


def read(path):
    op = gzip.open if path.suffix == '.gz' else open
    with op(path, 'rt', encoding='utf-8') as f:
        rows = [json.loads(line) for line in f if line.strip()]
    return rows[0], rows[1:]


def p95(xs):
    return sorted(xs)[math.ceil(.95*len(xs))-1] if xs else None


def latency(xs):
    return [median(xs), p95(xs)] if xs else [None, None]


def cluster_interval(diffs):
    rng = random.Random(7171)
    bs = sorted(mean(rng.choices(diffs, k=len(diffs))) for _ in range(10000))
    return [mean(diffs), bs[249], bs[9749]]


def event_sensitivity(result, panel_metadata, arms):
    """Resample entire source-event clusters, retaining roster weights."""
    mapping={r['id']:r['event'] for r in panel_metadata['rosters']}
    a,b=(result['arms'][k]['by_roster'] for k in arms)
    if set(a)!=set(b) or not set(a)<=set(mapping):
        raise ValueError('Panel metadata does not match result rosters')
    grouped={}
    for k in sorted(a):
        grouped.setdefault(mapping[k],[]).append(b[k]['score']-a[k]['score'])
    groups=list(grouped.values())
    rng=random.Random(7172)
    bs=sorted(mean(v for g in rng.choices(groups,k=len(groups)) for v in g) for _ in range(10000))
    return dict(events=len(groups), delta_ci=[mean(v for g in groups for v in g),bs[249],bs[9749]])


def scores(values):
    if any(x not in (0, .5, 1) for x in values):
        raise ValueError('Missing or censored terminal result')
    return dict(wins=values.count(1), draws=values.count(.5), games=len(values), score=mean(values))


def priority(header, rows):
    ids = header['rosters']
    expected = set(itertools.product(ids, (1, 2)))
    if len(rows) != len(expected) or {(r['id'], r['seat']) for r in rows} != expected:
        raise ValueError('Incomplete priority cohort')
    seeds = header['contract']['held']
    by = {}
    for r in rows:
        if 'error' in r or [h['seed'] for h in r['held']] != seeds:
            raise ValueError('Incomplete held continuations')
        for mode in ('base', 'priority'):
            s = r['sel'][mode]
            if not s['choice'] or not s['rows'] or not s['cols'] or s['calls'] > header['contract']['transitionCap'] or s['choice'] not in s['rows'] + ([s['extra']] if s['extraComplete'] else []):
                raise ValueError('Invalid selection or budget')
        if r['sel']['base']['rows'] != r['sel']['priority']['rows'] or r['sel']['base']['cols'] != r['sel']['priority']['cols']:
            raise ValueError('Changed baseline portfolio')
        if r['audit']['complete'] != (r['audit']['count'] <= header['contract']['exhaustiveCells']):
            raise ValueError('Incomplete scheduled raw grid')
    held = [h for r in rows for h in r['held']]
    for mode in ('base', 'priority'):
        s = [r['sel'][mode] for r in rows]
        outcome = scores([h[mode]['score'] for h in held])
        outcome.update(first_ms=latency([v['firstMs'] for v in s]), total_ms=latency([v['totalMs'] for v in s]),
                       calls=sum(v['calls'] for v in s), incomplete=sum(not v['complete'] for v in s),
                       deadlines=sum(v['cutoff'] for v in s), fallback=sum(v['fallback'] for v in s),
                       continuation_fallback=sum(h[mode]['fallback'] for h in held),
                       by_roster={k:scores([h[mode]['score'] for r in rows if r['id']==k for h in r['held']]) for k in ids})
        by[mode]=outcome
    audit=[r['audit'] for r in rows if r['audit']['complete']]
    return dict(boards=len(rows), eligible=sum(bool(r['sampled']['info']['opportunities']) for r in rows),
                extra_proposed=sum(bool(r['sel']['priority'].get('extra')) for r in rows),
                extra_completed=sum(r['sel']['priority']['extraComplete'] for r in rows),
                changed=sum(r['sel']['priority']['choice'] != r['sel']['base']['choice'] for r in rows),
                better=sum(h['priority']['score'] > h['base']['score'] for h in held),
                worse=sum(h['priority']['score'] < h['base']['score'] for h in held),
                exhaustive=dict(boards=len(audit), cells=sum(a['count'] for a in audit),
                                retained_optimal=sum(a['keptOptimal'] for a in audit), retained_worst_reply=sum(a['keptWorst'] for a in audit)),
                delta_ci=cluster_interval([by['priority']['by_roster'][k]['score']-by['base']['by_roster'][k]['score'] for k in ids]), arms=by)


def preview(header, rows):
    ids=header['rosters']
    if len(rows)!=len(ids) or {r['id'] for r in rows}!=set(ids):
        raise ValueError('Incomplete preview cohort')
    expected=set(itertools.product(range(4),header['arms'],header['seeds'],(False,True)))
    by={}
    for r in rows:
        gs=r['games']
        if len(gs)!=len(expected) or {(g['world'],g['arm'],g['seed'],g['swap']) for g in gs}!=expected:
            raise ValueError('Incomplete or duplicated cells')
        if any(len(p['order'])!=4 or len(set(p['order']))!=4 or not set(p['order'])<=set('123456') for p in r['picks'].values()):
            raise ValueError('Invalid bring order')
    for arm in header['arms']:
        sels=[r['picks'][arm] for r in rows]
        gs=[g for r in rows for g in r['games'] if g['arm']==arm]
        by[arm]=dict(**scores([g['score'] for g in gs]),
                     by_roster={r['id']:scores([g['score'] for g in r['games'] if g['arm']==arm]) for r in rows},
                     by_world=[scores([g['score'] for g in gs if g['world']==w]) for w in range(4)],
                     first_ms=latency([s['first_ms'] for s in sels if s['first_ms'] is not None]),
                     total_ms=latency([s['elapsed_ms'] for s in sels]), warm_ms=latency([s['warm_ms'] for s in sels]),
                     fallback=sum(s['fallback'] for s in sels), expired=sum(s['expired'] for s in sels),
                     unsupported=sum(s['unsupported'] for s in sels), changed=sum(s['order']!=r['picks']['stock']['order'] for s,r in zip(sels,rows)),
                     accepted=sum(s['stage']==arm for s in sels))
    return dict(rosters=len(rows), unique_games=sum(r['unique'] for r in rows), arms=by,
                delta_ci=cluster_interval([by['challenger']['by_roster'][k]['score']-by['stock']['by_roster'][k]['score'] for k in ids]))


def eligible(header, rows):
    expected=set(itertools.product(header['rosters'],(1,2)))
    if len(rows)!=len(expected) or {(r['id'],r['seat']) for r in rows}!=expected:
        raise ValueError('Incomplete opportunity screening')
    yes=[r for r in rows if r['sampled']['info'] is not None]
    no=[r for r in rows if r['sampled']['info'] is None]
    if any('sel' in r or 'held' in r for r in no) or any(not r['sampled']['info']['opportunities'] or [h['seed'] for h in r['held']]!=header['contract']['held'] for r in yes):
        raise ValueError('Invalid opportunity subset')
    held=[h for r in yes for h in r['held']]
    if not yes:
        return dict(attempted=len(rows),eligible=0)
    by={}
    ids=sorted({r['id'] for r in yes})
    for arm in ('base','priority'):
        sels=[r['sel'][arm] for r in yes]
        if any(s['calls']>header['contract']['transitionCap'] or not s['choice'] for s in sels):
            raise ValueError('Invalid or overbudget decision')
        by[arm]=dict(**scores([h[arm]['score'] for h in held]), first_ms=latency([s['firstMs'] for s in sels]),
                     total_ms=latency([s['totalMs'] for s in sels]), calls=sum(s['calls'] for s in sels),
                     fallback=sum(s['fallback'] for s in sels), cutoff=sum(s['cutoff'] for s in sels),
                     continuation_fallback=sum(h[arm]['fallback'] for h in held),
                     by_roster={k:scores([h[arm]['score'] for r in yes if r['id']==k for h in r['held']]) for k in ids})
    return dict(attempted=len(rows),eligible=len(yes),positions=sum(r['sampled']['positions'] for r in rows),
                roster_clusters=len(ids), extra_proposed=sum(bool(r['sel']['priority'].get('extra')) for r in yes),
                extra_complete=sum(r['sel']['priority']['extraComplete'] for r in yes),
                changed=sum(r['sel']['priority']['choice']!=r['sel']['base']['choice'] for r in yes),
                better=sum(h['priority']['score']>h['base']['score'] for h in held),worse=sum(h['priority']['score']<h['base']['score'] for h in held),
                delta_ci=cluster_interval([by['priority']['by_roster'][k]['score']-by['base']['by_roster'][k]['score'] for k in ids]),arms=by)


if __name__ == '__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('mode',choices=('priority','preview','eligible'))
    p.add_argument('file',type=Path)
    p.add_argument('--panel-metadata',type=Path)
    a=p.parse_args()
    result=globals()[a.mode](*read(a.file))
    if a.panel_metadata:
        result['event_sensitivity']=event_sensitivity(result,json.loads(a.panel_metadata.read_text()),('stock','challenger') if a.mode=='preview' else ('base','priority'))
    print(json.dumps(result,indent=2))
