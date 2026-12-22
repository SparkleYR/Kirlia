"""Freeze a tiny external public replay index, without storing people or logs.

Compare visible team(s) to packaged roster priors and the synthetic panel.
Only public completed M-D games uploaded after a predeclared cutoff qualify.
Publication time is not proof of hidden set/individual move novelty.
No battle policy is queried; winner and move outcomes never rank candidates.
"""
from datetime import datetime, timezone
from pathlib import Path
import argparse
import gzip
import hashlib
import json
import re
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
FORMAT = 'gen9championsvgc2026regmd'
BASE = 'https://replay.pokemonshowdown.com/'
PANEL = ROOT/'tests/fixtures/competitive/md-synthetic-v1.json'
RES = ROOT/'src/python/kirlia/resources'


def date(t):
    return datetime.fromtimestamp(t, timezone.utc).isoformat()


def fetch(url):
    with urlopen(Request(url, headers={'User-Agent': 'Kirlia offline public research benchmark'}), timeout=15) as r:
        return json.load(r)


def key(xs):
    return '/'.join(sorted(re.sub(r'[^a-z0-9]', '', x.lower()) for x in xs))


def freeze(cutoff, max_games=4, max_requests=18):
    field = json.loads(gzip.decompress((RES/'md-field.json.gz').read_bytes()))
    public = json.loads(gzip.decompress((RES/'md-opponent-evidence.json.gz').read_bytes()))
    panel = json.loads(PANEL.read_bytes())
    excluded = {key(row) for row, _ in field['rosters']}
    excluded |= {key(r[0] for r in row) for row in public['top_sheets']}
    excluded |= {row['roster_key'] for row in panel['rosters']}
    index_url = BASE+'search.json?format='+FORMAT
    started = datetime.now(timezone.utc).isoformat()
    rows = fetch(index_url)
    accepted = []
    rejected = {}
    requests = 0
    # A fixed snapshot, sorted by publication time; no ranking, rating,
    # length or outcome selection beyond complete terminal marker.
    filtered = sorted((row for row in rows if row['uploadtime'] > cutoff),
                      key=lambda r:(r['uploadtime'], r['id']))
    for row in filtered:
        if len(accepted) >= max_games or requests >= max_requests:
            break
        requests += 1
        rid = row['id']
        try:
            game = fetch(BASE+rid+'.json')
        except (OSError,ValueError) as e:
            rejected[rid] = 'unavailable:'+type(e).__name__
            continue
        if game.get('formatid') != FORMAT or game.get('private') or game.get('password') or game.get('uploadtime',0)<=cutoff:
            rejected[rid] = 'not a public post-cutoff matching-format game'
            continue
        lines = game['log'].splitlines()
        visible = {side:[] for side in ('p1','p2')}
        turns=[]
        stamps=[]
        for line in lines:
            if line.startswith('|poke|'):
                _,_,side,species,*_rest=line.split('|')
                if side in visible:
                    visible[side].append(species.split(',')[0])
            if line.startswith('|turn|'):
                turns.append(int(line.rsplit('|',1)[1]))
            if line.startswith('|t:|'):
                stamps.append(int(line.rsplit('|',1)[1]))
        if not any(line.startswith(('|win|','|tie|')) for line in lines) or not turns:
            rejected[rid] = 'not completed'
            continue
        keys = [key(v) for v in visible.values()]
        if any(len(v)!=6 or len(set(v))!=6 for v in visible.values()) or len(set(keys))!=2:
            rejected[rid] = 'incomplete/distinct roster requirement'
            continue
        if any(k in excluded for k in keys):
            rejected[rid] = 'roster overlap with known priors or accepted external smoke roster'
            continue
        excluded.update(keys)
        accepted.append({'id':rid,'source':BASE+rid+'.json',
                         'upload_utc':date(game['uploadtime']),
                         'earliest_protocol_timestamp_utc':date(min(stamps)) if stamps else None,
                         'teams':visible,'roster_keys':keys,
                         'turns_observed':len(turns),
                         'public_log_sha256':hashlib.sha256(game['log'].encode()).hexdigest()})
    return {'metadata':{'format':FORMAT,'index_url':index_url,
                        'retrieval_started_utc':started,'cutoff_utc':date(cutoff),
                        'field_cutoff':field['cutoff'],'packaged_public_cutoff':public['cutoff'],
                        'synthetic_panel_sha256':hashlib.sha256(PANEL.read_bytes()).hexdigest(),
                        'selection':'Index snapshot, upload strictly after cutoff; earliest qualifying complete game, unique visible species rosters by exact six against shipped priors, synthetic panel, and previously accepted games. No player names, winner labels, moves or logs stored.',
                        'limits':'Public replay upload is not necessarily battle start. Exact hidden sets, Stat Points and private training history are unavailable; evaluate human revealed moves as observed decisions, not oracle-optimal labels. This is optional smoke data, not a large representative held-out panel.',
                        'max_games':max_games,'max_requests':max_requests,
                        'index_candidates':len(filtered),'fetch_attempts':requests},
            'games':accepted,'rejected':rejected}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--cutoff',required=True,help='Predeclared UTC ISO-8601 timestamp')
    p.add_argument('--output',required=True,type=Path)
    args=p.parse_args()
    cutoff=datetime.fromisoformat(args.cutoff.replace('Z','+00:00'))
    if cutoff.tzinfo is None: p.error('Supply a timezone')
    result=freeze(cutoff.timestamp())
    with args.output.open('x') as f: json.dump(result,f,indent=2);f.write('\n')
    print(json.dumps({'games':len(result['games']),**result['metadata']},indent=2))
