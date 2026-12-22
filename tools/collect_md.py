"""Cache published standings for M-D named events and reviewed exceptions."""
import argparse
from datetime import datetime, timezone
import json
import re
from pathlib import Path
from collect_tournaments import API, fetch

# Additional CUSTOM / blank rows independently listed as Regulation M-D at
# https://www.pokemon-zone.com/champions/tournaments/ (reviewed 17 Dec 2026)
# and /champions/tournaments/covert-cloak-champions-1/. Exclude special bans.
REVIEWED = set("""
6b1c7eb70b0fde77631db9ef 6b215a8ed3a8bbad6366a5e1 6b18f54d13afd1a674547345
6b1eb65bd3a8bbad63668e30 6b187dda10f9412be58b8ced 6b1e86bc0b0fde77631dcec7
6b1ec13fd3a8bbad63668e84 6ac16ebf85920e4d25363472 6b1786df10f9412be58b870a
6ae3326080a8f79408d20bc2 6b175aa410f9412be58b8553 6b1e1660d3a8bbad636689ed
6b0b8345e0b5cca158bbfe37
""".split())

def eligible(row, now):
    return (row.get('game') == 'VGC' and re.fullmatch('[a-f0-9]{24}',row['id'])
            and row['format'] in ('CUSTOM', '', 'M-D')
            and (row['id'] in REVIEWED or row['format']=='M-D' or re.search(r'\bM[- ]?D\b',row['name'],re.I))
            and datetime(2026,12,2,2,tzinfo=timezone.utc) <= datetime.fromisoformat(row['date'].replace('Z','+00:00'))
            < min(now, datetime(2027,3,3,2,tzinfo=timezone.utc)))


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root',type=Path)
    parser.add_argument('--limit',type=int,default=500)
    parser.add_argument('--since-report',type=Path,help='Skip previously reviewed events')
    args=parser.parse_args()
    path=args.root/'all.json'
    rows=json.loads(path.read_bytes()) if path.exists() else fetch(API+'/tournaments?game=VGC&limit=500',path)
    now=datetime.now(timezone.utc)
    selected=sorted((row for row in rows if eligible(row,now)),key=lambda r:-r['players'])
    if args.since_report:
        prior={r['id'] for r in json.loads(args.since_report.read_bytes())['sources']}
        selected=[row for row in selected if row['id'] not in prior]
    print('Candidates',len(selected),flush=True)
    for row in selected[:args.limit]:
        uid=row['id']
        out=args.root/'raw'/uid/'standings.json'
        if out.exists():
            continue
        try:
            data=fetch(API+'/tournaments/'+uid+'/standings',out)
            print(uid,len(data),sum(bool(s.get('decklist')) for s in data),flush=True)
        except ValueError as exc:
            print(uid,str(exc),flush=True)
