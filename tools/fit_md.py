"""Fit a partner-conditioned empirical prior from completed public VGC sheets."""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path

from collect_md import eligible, REVIEWED
from field_overlap import overlap
from kirlia.engine.catalog import identifier, load_catalog, validate_team
from kirlia.engine.field import fit, signature
from kirlia.engine.teams import set_candidates


def clean(cat, rows):
    if not isinstance(rows, list) or len(rows) != 6:
        return None, 'missing_six'
    team = []
    for m in rows:
        if not all(m.get(k) for k in ('id', 'ability', 'nature', 'attacks')) or m.get('item') is None:
            return None, 'incomplete_sheet'
        team.append(dict(species=cat.resolve('species', m['id']), nature=identifier(m['nature']),
                         moves=sorted(cat.resolve('moves', move) for move in m['attacks']),
                         ability=cat.resolve('abilities', m['ability']), item=cat.resolve('items', m['item'])))
    verdict = validate_team(cat, team)
    # These public sheets omit stat points. Reject any *other* unresolved field.
    if verdict.status != 'unresolved' or verdict.detail.split('; ') != ['points'] * 6:
        return None, verdict.rule_id
    return team, None


def read(root, cat, cutoff):
    data, sources, rejected, registered = [], [], Counter(), Counter()
    index = json.loads((root / 'all.json').read_bytes())
    seen = set()
    for row in sorted(index, key=lambda r: (r['date'], r['id'])):
        uid = row['id']
        if uid in seen or not eligible(row, cutoff):
            continue
        seen.add(uid)
        path = root / 'raw' / uid / 'standings.json'
        raw = path.read_bytes()
        entries = json.loads(raw)
        players = set()
        start = len(data)
        for r in entries:
            player = (r.get('player') or '').casefold()
            if not player or player in players or not sum((r.get('record') or {}).values()):
                rejected['no_play_or_duplicate'] += 1
                continue
            players.add(player)
            sheet = r.get('decklist')
            if isinstance(sheet, list) and len(sheet)==6 and all(m.get('id') for m in sheet):
                registered['six'] += 1
                for form, stone in [('salamence','salamencite'),('dragonite','dragoninite')]:
                    holders = [identifier(m.get('item')) for m in sheet if identifier(m['id'])==form]
                    registered[form] += bool(holders)
                    registered[stone] += stone in holders
            team, error = clean(cat, sheet)
            if error:
                rejected[error] += 1
                continue
            data.append((row['date'], player, team))
        sources.append(dict(id=uid, date=row['date'], name=row['name'], api_format=row['format'],
                            evidence='pokemon-zone' if uid in REVIEWED else 'format_or_title',
                            sha256=hashlib.sha256(raw).hexdigest(), standings=len(entries), accepted=len(data)-start))
    return data, sources, rejected, registered


def split(rows, date):
    earlier = [r for r in rows if r[0] < date]
    later = [r for r in rows if r[0] >= date]
    def fingerprint(team):
        return tuple(sorted((m['species'], *signature(m)) for m in team))
    players = {r[1] for r in later}
    sheets = {fingerprint(r[2]) for r in later}
    train = [team for _, player, team in earlier if player not in players and fingerprint(team) not in sheets]
    return train, [r[2] for r in later], len(earlier) - len(train)


def score(cat, blocks, factors, gpu):
    train, test, purged = blocks
    def rosters(block):
        return [frozenset(m['species'] for m in team) for team in block]
    a, b = rosters(train), rosters(test)
    common, device = overlap(a, b, gpu)
    if gpu:
        cpu, _ = overlap(a, b)
        if not (common == cpu).all():
            raise RuntimeError('GPU and CPU overlap matrices differ')
    # For a given species, count shared partners only (exclude the species itself).
    by_species = defaultdict(list)
    for i, team in enumerate(train):
        for m in team:
            by_species[m['species']].append((i, signature(m)))
    hits, baseline = Counter(), {}
    for j, team in enumerate(test):
        for m in team:
            key, target = m['species'], signature(m)
            if key not in baseline:
                baseline[key] = [signature(x) for x in set_candidates(cat, key, limit=4)]
            hits['original'] += target in baseline[key]
            weighted = [(sig, int(common[j,i])-1) for i,sig in by_species[key]]
            for factor in factors:
                scores = Counter()
                for sig, n in weighted:
                    scores[sig] += factor ** n
                best = sorted(scores, key=lambda k: (-scores[k], k))[:4]
                hits[factor] += target in best
    return dict(training=len(train), evaluation=len(test), purged=purged, sets=len(test)*6,
                device=device, top4={str(k): n for k,n in hits.items()})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    parser.add_argument('--catalog', type=Path, default=Path('out/engine/md/release-0.1.1/catalog'))
    parser.add_argument('--gpu', action='store_true')
    parser.add_argument('--cutoff', required=True, help='Exclusive UTC cutoff, e.g. 2026-12-17T12:00:00Z')
    parser.add_argument('--test', default='2026-12-14')
    parser.add_argument('--validation', default='2026-12-10')
    args = parser.parse_args()
    cutoff = datetime.fromisoformat(args.cutoff.replace('Z','+00:00'))
    if cutoff.tzinfo is None or cutoff > datetime.now(timezone.utc):
        parser.error('Use a past UTC instant')
    meta = json.loads((args.catalog / 'manifest.json').read_bytes())
    cat = load_catalog(meta['rules'], args.catalog)
    if cat.rules.regulation != 'M-D' or cat.rules.format != 'doubles':
        parser.error('Requires M-D doubles catalog')
    rows, sources, rejected, registered = read(args.root, cat, cutoff)
    # Remove every held-out player and copied team before fitting or selecting the factor.
    early, late, skipped = split(rows, args.test)
    retained = {id(t) for t in early}
    factors = (1,2,3,4,6,8,12,16)
    validation = score(cat, split([r for r in rows if id(r[2]) in retained], args.validation), factors, args.gpu)
    factor = max(factors, key=lambda f: validation['top4'][str(f)])
    test = score(cat, (early, late, skipped), sorted({1, factor}), args.gpu)
    report = dict(cutoff=args.cutoff, validation_from=args.validation, test_from=args.test, validation=validation,
                  test=test, factor=factor, accepted=len(rows), registered=registered, rejected=rejected,
                  catalog=cat.checksum, events=len(sources), used_events=sum(r['accepted']>0 for r in sources))
    print(json.dumps(report, indent=2))
    report['sources'] = sources
    (args.root/'report.json').write_text(json.dumps(report, indent=2), encoding='utf8')
    # The study artifact is refitted on all accepted public sheets after evaluation.
    field = fit(team for _,_,team in rows)
    field.update(format='md-field-1', catalog=cat.checksum, patch=cat.rules.patch, teams=len(rows),
                 cutoff=args.cutoff, factor=factor)
    (args.root/'md-field.json.gz').write_bytes(gzip.compress(json.dumps(field,sort_keys=True,separators=(',',':')).encode(),mtime=0))


if __name__ == '__main__':
    main()
