"""Audit external Garchomp items only. Neither event is used to build the prior."""
import argparse, collections, hashlib, json, pathlib, urllib.request
from html.parser import HTMLParser

HERE = pathlib.Path(__file__).resolve().parent
EVENTS = [('vr-1', 'vr-dec26', '2026-12-12'), ('vr-2', 'vr-dec26-2', '2026-12-19')]

class Standings(HTMLParser):
    def __init__(self):
        super().__init__()
        self.teams, self.row = [], None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'tr' and 'data-b' in attrs:
            if self.row is not None:
                raise ValueError('nested registration')
            self.row = []
        if self.row is not None and tag == 'span' and 'mon-slot' in attrs.get('class', '').split():
            self.row.append(attrs['title'])

    def handle_endtag(self, tag):
        if tag == 'tr' and self.row is not None:
            self.teams.append(self.row)
            self.row = None

def summarize(raw, url, date):
    text = raw.decode('utf-8')
    if 'VGC Regulation Set M-D' not in text:
        raise ValueError('unconfirmed regulation')
    parser = Standings()
    parser.feed(text)
    if not parser.teams or any(len(t) > 6 for t in parser.teams):
        raise ValueError('source structure changed')
    counts = collections.Counter()
    top = collections.Counter()
    for i, team in enumerate(parser.teams):
        items = [m.split(' @ ', 1)[1] for m in team if m.startswith('Garchomp @ ')]
        if len(items) > 1:
            raise ValueError('duplicate Garchomp on one team')
        counts.update(items)
        if i < 8:
            top.update(items)
    return {
        'source': url, 'date': date, 'sha256': hashlib.sha256(raw).hexdigest(),
        'sourceRows': len(parser.teams), 'sixVisible': sum(len(t)==6 for t in parser.teams),
        'visibleGarchomp': sum(counts.values()), 'items': dict(sorted(counts.items())),
        'firstEightVisibleGarchompItems': dict(sorted(top.items())),
        'firstRowGarchompItem': next((m.split(' @ ',1)[1] for m in parser.teams[0] if m.startswith('Garchomp @ ')), None)
    }

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('cache', type=pathlib.Path)
    p.add_argument('--fetch', action='store_true', help='Fetch public pages missing in cache, outside of the offline application')
    p.add_argument('--output', type=pathlib.Path, help='Write a fresh report; otherwise compare against the checked-in one')
    args = p.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    events = {}
    for key, slug, date in EVENTS:
        fname = args.cache / (key + '.html')
        url = 'https://circuit.victoryroad.pro/tournament/' + slug
        if args.fetch and not fname.exists():
            with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Kirlia public registration audit'}), timeout=20) as res:
                raw=res.read(4_000_001)
            if len(raw)>4_000_000: raise ValueError('oversize source')
            fname.write_bytes(raw)
        events[key] = summarize(fname.read_bytes(),url,date)
    payload = {'schema':'kirlia.external-garchomp-items.v1','scope':'Visible pairs of species and item only; dated source-specific tournament rows, never direct inputs to set frequencies; registrations may overlap other sources. No moves or EVs imputed from icons.', 'events':events}
    if args.output:
        args.output.write_text(json.dumps(payload,indent=2)+'\n')
    else:
        expected=json.loads((HERE/'victory-road-check.json').read_text())
        # HTML may change e.g. site footer. Report raw hash drift; fail if any evidence changes.
        for key,ev in expected['events'].items():
            old=ev.pop('sha256')
            new=events[key].pop('sha256')
            if old!=new: print('HTML sha256 changed for',key,'(expected',old,'got',new,')')
        if payload!=expected: raise ValueError('external item evidence differs')
        print('Both external standings match the committed Garchomp item tables.')

if __name__=='__main__': main()
