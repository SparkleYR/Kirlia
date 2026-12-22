"""Fetch a bounded, provenance-recorded Champions ladder usage snapshot."""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import math
from pathlib import Path
import re
import sys
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'src/python'))
from kirlia.advisor import LiveAdvisor, identifier
from kirlia.simulator import FORMAT


def compile_snapshot(raw, month, catalog):
    source = json.loads(raw)
    info = source['info']
    if info.get('metagame') != FORMAT or info.get('cutoff') != 1630 or info.get('number of battles', 0) <= 0:
        raise ValueError('Usage source does not match Champions VGC Regulation M-C / 1630')
    result = {}
    for name, row in source['data'].items():
        mon = identifier(name)
        if mon not in catalog['species']:
            continue
        count = sum(row.get('Abilities', {}).values())
        if not math.isfinite(count) or count <= 0:
            continue
        out = {'usage': row.get('usage', 0), 'raw_count': row.get('Raw count', 0)}
        for key, table in (('Moves', 'moves'), ('Items', 'items'), ('Abilities', 'abilities')):
            pool = catalog['species'][mon]['learnset'] if table == 'moves' else catalog[table]
            out[table] = {identifier(k): round(v/count, 5) for k, v in row.get(key, {}).items()
                          if identifier(k) in pool and math.isfinite(v) and .005 <= v/count <= 1.001}
        out['spreads'] = []
        for spread, weight in sorted(row.get('Spreads', {}).items(), key=lambda pair: -pair[1])[:5]:
            nature, raw_points = spread.split(':')
            points = [int(value) for value in raw_points.split('/')]
            if len(points) != 6 or any(value < 0 or value > 32 for value in points) or sum(points) > 66:
                continue
            out['spreads'].append({'nature': nature, 'evs': dict(zip(('hp', 'atk', 'def', 'spa', 'spd', 'spe'), points)),
                                   'frequency': round(weight/count, 5)})
        result[mon] = out
    if len(result) < 100:
        raise ValueError('Incomplete usage source')
    return {'schema_version': 1, 'format': FORMAT, 'month': month, 'rating': 1630,
            'battles': info['number of battles'], 'population': 'Pokemon Showdown ladder; rating-weighted set frequencies',
            'source': f'https://www.smogon.com/stats/{month}/chaos/{FORMAT}-1630.json',
            'source_sha256': hashlib.sha256(raw).hexdigest(), 'retrieved_at': datetime.now(timezone.utc).isoformat(),
            'limitations': 'Set inclusion frequencies are not next-action probabilities; marginals are not correlated complete teams. Not tournament training.',
            'species': result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    latest_complete=(datetime.now(timezone.utc).replace(day=1)-timedelta(days=1)).strftime('%Y-%m')
    parser.add_argument('--month', default=latest_complete)
    parser.add_argument('--input', type=Path, help='Previously downloaded original Smogon chaos JSON')
    parser.add_argument('--output', type=Path, default=ROOT/'src/python/kirlia/resources/meta.json')
    args = parser.parse_args()
    if not re.fullmatch(r'20\d\d-(0[1-9]|1[0-2])', args.month):
        parser.error('Use YYYY-MM')
    if args.month >= datetime.now(timezone.utc).strftime('%Y-%m'):
        parser.error('Use a completed month')
    if args.input:
        raw = args.input.read_bytes()
    else:
        url = f'https://www.smogon.com/stats/{args.month}/chaos/{FORMAT}-1630.json'
        with urlopen(url, timeout=60) as response:
            raw = response.read(64*1024*1024+1)
    if len(raw) > 64*1024*1024:
        raise ValueError('Usage source exceeds 64 MB')
    advisor = LiveAdvisor(ROOT/'out/champions.db')
    snapshot = compile_snapshot(raw, args.month, advisor.data)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    staging = args.output.with_suffix('.tmp')
    staging.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')
    staging.replace(args.output)
    print(f'{len(snapshot["species"])} species; {snapshot["battles"]:,} battles; {args.month}; {args.output}')


if __name__ == '__main__':
    main()
