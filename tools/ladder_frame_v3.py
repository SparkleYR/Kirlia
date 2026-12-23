"""Audit logged, public podium/rating claims from poch.ms, not a game or screen reader.
Reads only a saved public leaderboard HTML file, no network. Recreates eligible postings
before seeing simulation outcomes; never copies images, post text, usernames or rentals.
"""
import argparse, hashlib, json, re
from pathlib import Path
SOURCE = "https://poch.ms/en/leaderboard?team=2106000465242759285"


def extract(page):
    if 'Season M-9, Regulation M-D' not in page: raise ValueError('wrong season')
    # Next's server rendered public leaderboard includes a general tab and the x
    # (verified current publicly posted ranked compositions) tab.
    wire = ''.join(json.loads('[' + m[1] + ']')[1] for m in re.finditer(
        r'self\.__next_f\.push\(\[(1,.*?)]\)</script>', page, re.S))
    pos = wire.index('"x":[{') + 4
    entries, _ = json.JSONDecoder().raw_decode(wire[pos:])
    eligible = []
    for e in entries:
        if not (e['rule']=='double' and e['event'] is None and (e['rating'] or 0)>=1750
                and len(e['mons'])==6 and '2026-12-02T02'<=e['date']<'2026-12-23'): continue
        # All selected moves, forms and abilities must be actual values, not
        # unresolved references to another row from the server's wire serializer.
        mons = []
        for m in e['mons']:
            if not isinstance(m['moves'],list) or (m.get('ability') or '').startswith('$'):
                raise ValueError('unresolved disclosed set')
            mons.append({k:m.get(k) for k in ('slug','name','ability','moves')})
        eligible.append(dict(post=e['id'],player_group=hashlib.sha256(e['handle'].lower().encode()).hexdigest()[:16],
            date=e['date'][:10], rating=e['rating'], listed_rank=e['rank'], tier=e['tier'],
            original='https://x.com/i/status/'+e['id'],mons=mons))
    return dict(schema=1,source=SOURCE,snapshot_sha256=hashlib.sha256(page.encode()).hexdigest(),
                feed_postings=len(entries),rows=sorted(eligible,key=lambda k:k['post']))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('html',type=Path);a=p.parse_args()
    print(json.dumps(extract(a.html.read_text(encoding='utf-8')), indent=2))
