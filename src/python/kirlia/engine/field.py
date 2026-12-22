"""Offline M-D team-sheet priors. No game state or learner records."""
from collections import Counter, defaultdict
import argparse
import gzip
import json
from pathlib import Path

from .catalog import load_catalog
from .teams import propose_sixes, set_candidates

RESOURCE = Path(__file__).parents[1] / 'resources' / 'md-field.json.gz'


def signature(member):
    return (member['ability'], member['item'], member['nature'], *sorted(member['moves']))


def rank_sets(rows, partners, factor):
    scores = Counter()
    for key, other, count in rows:
        scores[tuple(key)] += count * factor ** len(partners.intersection(other))
    return sorted(scores, key=lambda key: (-scores[key], key))


def fit(teams):
    observations = defaultdict(Counter)
    teammates, rosters = Counter(), Counter()
    for team in teams:
        roster = tuple(sorted(m['species'] for m in team))
        rosters[roster] += 1
        for i, a in enumerate(roster):
            for b in roster[i+1:]:
                teammates[a + '|' + b] += 1
        for m in team:
            form = m['species']
            observations[form][(signature(m), tuple(s for s in roster if s != form))] += 1
    return dict(teammates=teammates,
                sheets={k: [(sig, others, n) for (sig, others), n in sorted(c.items())]
                        for k, c in observations.items()},
                rosters=rosters.most_common())


def read_field(catalog, path=RESOURCE):
    with gzip.open(path, 'rt', encoding='utf8') as stream:
        result = json.load(stream)
    if (result['format'] != 'md-field-1' or catalog.rules.regulation != 'M-D'
            or catalog.rules.format != 'doubles' or result['catalog'] != catalog.checksum
            or result['patch'] != catalog.rules.patch):
        raise ValueError('Incompatible tournament catalog')
    return result


def apply_field(catalog, field, partners=()):
    partner_ids = {catalog.resolve('species', s) for s in partners}
    if any(not catalog.species.get(s, {}).get('registration') for s in partner_ids):
        raise ValueError('Unknown registration partner')
    return {'teammates': field['teammates'],
            'field_sets': {k: rank_sets(rows, partner_ids, field['factor'])
                           for k, rows in field['sheets'].items()}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catalog', type=Path, default=Path('out/engine/md/release-0.1.1/catalog'))
    parser.add_argument('--field', type=Path, default=RESOURCE)
    parser.add_argument('--partners', nargs='*', default=[])
    parser.add_argument('--species', default='Salamence')
    parser.add_argument('--build', action='store_true', help='Run offline team search against common public rosters')
    args = parser.parse_args()
    manifest = json.loads((args.catalog / 'manifest.json').read_bytes())
    cat = load_catalog(manifest['rules'], args.catalog)
    field = read_field(cat, args.field)
    if args.build and args.partners:
        parser.error('Partner context is for set ranking only')
    model = apply_field(cat, field, args.partners)
    key = cat.resolve('species', args.species)
    if args.build:
        opponents = [{'name': '/'.join(roster), 'species': roster, 'weight': n} for roster, n in field['rosters'][:24]]
        result = propose_sixes(cat, {'archetypes': opponents}, {'species': list(field['sheets'])},
                               {'team_beam': 12, 'team_candidates': 64}, models=model)
    else:
        if key not in field['sheets']:
            parser.error('No observed sets for this species')
        result = dict(registrations=sum(n for _, _, n in field['sheets'][key]),
                      examples=set_candidates(cat, key, model, limit=4))
    print(json.dumps(dict(field_teams=field['teams'], factor=field['factor'],
                          scope='SP are hypothetical. Registration is not a lead or win prediction.',
                          result=result), indent=2))


if __name__ == '__main__':
    main()
