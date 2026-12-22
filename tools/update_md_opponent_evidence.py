"""Build a local, checksum-scoped M-D public opponent evidence snapshot."""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import re

from fit_md import clean
from kirlia.engine.catalog import identifier, load_catalog
from kirlia.engine.field import signature

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'out/strategy-1221'
MD = {'gen9championsvgc2026regmd', 'gen9championsvgc2026regmdbo3'}
STOP = datetime(2026,12,20,tzinfo=timezone.utc).timestamp()


def collect_actions(catalog, paths):
    emissions, pressures, pairs, moves_seen = defaultdict(Counter), defaultdict(Counter), Counter(), Counter()
    seen, games = set(), 0
    def resolve(label):
        return catalog.resolve('species',label.split(',',1)[0])
    for path in paths:
        game=json.loads(path.read_bytes())
        if (game['id'] in seen or game.get('private') or game.get('password') or
            game.get('formatid') not in MD or game.get('uploadtime',STOP)>=STOP or
            '\n|win|' not in game.get('log','')):
            continue
        seen.add(game['id'])
        games+=1
        active, roster, turn, started = {}, defaultdict(set), 0, False
        for line in game['log'].splitlines():
            row=line.split('|')
            if len(row)<3:
                continue
            _,tag,arg,*tail=row
            if tag=='poke' and tail:
                resolved=resolve(tail[0])
                if resolved in catalog.species:
                    roster[arg].add(resolved)
            if tag=='turn':
                turn=int(arg)
                if not started:
                    for side in ('p1','p2'):
                        a=sorted(v for k,v in active.items() if k.startswith(side))
                        if len(a)==2 and len(roster[side])==6:
                            pairs[tuple(a)]+=1
                    started=True
            if not re.match(r'^p[12][ab]: ',arg):
                continue
            slot=arg[:3]
            if tag in ('switch','drag','replace','detailschange','-formechange') and tail:
                active[slot]=resolve(tail[0])
            if tag=='faint':
                active.pop(slot,None)
            if tag != 'move' or not turn or not tail or any('[from]' in x for x in tail[1:]):
                continue
            move=catalog.resolve('moves',tail[0])
            mon=active.get(slot)
            if not mon or move not in catalog.species.get(mon,{}).get('moves',()):
                continue
            emissions[mon][move]+=1
            moves_seen[mon]+=1
            targets={m for k,m in active.items() if k[:2]!=slot[:2] and m in catalog.species}
            for target in targets:
                for type_ in catalog.species[target]['types']:
                    pressures[mon+':'+type_][move]+=1
    return dict(games=games, actions=sum(moves_seen.values()), moves=emissions,
                type_context=pressures, leads={'/'.join(k):n for k,n in pairs.items()})


def build(catalog, dest):
    index=json.loads((ROOT/'docs/md-strategy-sources.json').read_bytes())
    sheets, accepted=[], set()
    for event in index['events']:
        rows=json.loads((DATA/'limitless/raw'/event['id']/'standings.json').read_bytes())
        for r in sorted(rows,key=lambda item:item.get('placing') or 10**5):
            if not 1<= (r.get('placing') or 10**5)<=16:
                continue
            team,error=clean(catalog,r.get('decklist'))
            if error:
                continue
            members=tuple(sorted((m['species'],*signature(m)) for m in team))
            if members in accepted:
                continue
            accepted.add(members)
            sheets.append(members)
    corpus=collect_actions(catalog,sorted((DATA/'imitation').glob('*.json')))
    artifact=dict(schema=1,regulation='M-D',catalog=catalog.checksum,patch=catalog.rules.patch,
                  event_ids=[r['id'] for r in index['events']], cutoff='2026-12-21',
                  sheet_role='Top 16 community tournament sheets', unique_top_teams=len(sheets),
                  top_sheets=sheets, **corpus)
    dest.parent.mkdir(exist_ok=True,parents=True)
    raw=json.dumps(artifact,sort_keys=True,separators=(',',':')).encode('utf-8')
    dest.write_bytes(gzip.compress(raw,mtime=0))
    print({k:artifact[k] for k in ('regulation','unique_top_teams','games','actions')})


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--catalog',type=Path,default=ROOT/'out/engine/md/release-0.1.1/catalog')
    cli.add_argument('--output',type=Path,required=True)
    args=cli.parse_args()
    catalog=load_catalog(json.loads((args.catalog/'manifest.json').read_bytes())['rules'],args.catalog)
    if catalog.rules.regulation!='M-D':
        raise ValueError('Expected M-D')
    build(catalog,args.output)
