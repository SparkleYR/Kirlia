"""Offline public set support and stat envelopes; no hidden-sheet inference."""
from collections import Counter
import gzip
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'src/python/kirlia/resources'
FIELD = json.loads(gzip.decompress((ROOT / 'md-field.json.gz').read_bytes()))
PUBLIC = json.loads(gzip.decompress((ROOT / 'md-opponent-evidence.json.gz').read_bytes()))
ROSTER = frozenset(('regidrago','camerupt','torkoal','farigiraf','excadrill','tyranitar'))


def rank(species, revealed=(), item=None):
    top = Counter(tuple(row) for team in PUBLIC['top_sheets'] for row in team)
    supplements = [(row[1:], [other[0] for other in team if other[0] != species], 1)
                   for team in PUBLIC['top_sheets'] for row in team if row[0] == species]
    weights, raw = Counter(), Counter()
    for sig, others, n in FIELD['sheets'].get(species, []) + supplements:
        if not set(revealed).issubset(sig[3:]) or item and item != sig[1]:
            continue
        weights[tuple(sig)] += n * FIELD['factor'] ** len(ROSTER.intersection(others)) * (1 + min(2, .35 * top[(species, *sig)]))
        raw[sig[1]] += n
    return dict(species=species, revealed=revealed, item=item, registrations=dict(raw),
                ranked=[dict(rank=i, ability=s[0], item=s[1], nature=s[2], moves=s[3:], weight=w)
                        for i, (s,w) in enumerate(weights.most_common(),1)])


def envelope(base):
    # Champions stat points: base + 20 + assigned SP, then nature 0.9/1/1.1.
    values = [(base+20+sp)*nature//10 for sp in range(33) for nature in (9,10,11)]
    return min(values), max(values)


def main():
    farigiraf = Counter()
    exact = 0
    for sig, others, n in FIELD['sheets']['regidrago']:
        if 'farigiraf' in others:
            farigiraf[sig[1]] += n
        if ROSTER-{'regidrago'} == set(others):
            exact += n
    result = dict(field_rows=FIELD['teams'], farigiraf_regidrago_items=dict(farigiraf),
                  exact_roster_field_rows=exact,
                  ranked=[rank('regidrago'),rank('regidrago',['dragonenergy']),rank('excadrill',['ironhead']),
                          rank('tyranitar',['highhorsepower','knockoff'],'tyranitarite')],
                  legal_envelopes={s:envelope(base) for s,base in
                                      [('regidrago',80),('excadrill',88),('salamence',100),
                                       ('salamencemega',120),('primarina',60),('tyranitar',61),('tyranitarmega',71)]})
    print(json.dumps(result,indent=2))

if __name__=='__main__':
    main()
