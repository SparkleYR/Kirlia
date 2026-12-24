"""Optional online *setup*, not needed during games. Only public published VR OTS fields."""
import argparse, hashlib, json, pathlib, re, urllib.request
from concurrent.futures import ThreadPoolExecutor
EVENTS = ['vr-dec26', 'vr-dec26-2']
BASE = 'https://circuit.victoryroad.pro/tournament/'
ROOT=pathlib.Path(__file__).resolve().parent
def get(url):return urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Kirlia offline study / public registries'}),timeout=30).read()
def sha(x):return hashlib.sha256(x).hexdigest()
def run(dest,replica):
    start=5 if replica else 1
    seal=ROOT/("replica.json" if replica else "seal.json")
    out=[]
    for event in EVENTS:
        page=get(BASE+event).decode()
        if 'VGC Regulation Set M-D' not in page: raise ValueError('Event no longer confirms regulation')
        rows = re.findall(r'<tr\b[^>]*>.*?</tr>',page,re.S)
        # First four standings rows, NOT first four that have pastes/agree with model.
        standings=[r for r in rows if '<td class="c-rec"' in r][start-1:start+3]
        if len(standings)!=4:raise ValueError('standings schema')
        def make(pair):
            place,row=pair
            pid=re.search(r'href="https://www\.vrpastes\.com/([\w-]+)"',row)[1]
            d=json.loads(get('https://vrpaste-backend.vercel.app/api/paste/'+pid+'?lang=english'))
            if d.get('hasPassword') or d.get('is_encrypted') or not d.get('is_public') or len(d['teams'])!=6:raise ValueError('not a six-member public registration')
            team=[]
            for m in d['teams']:
                row={k:m[k] for k in ('species','item','ability','nature','moves')}
                if len(set(row['moves']))!=4:raise ValueError('incomplete moves')
                # Bring leads/order are NOT organizer data. Empty SP in an OTS is not an exact spread.
                team.append(row)
            rec={'event':event,'place':place,'paste':pid,'team':team}
            return rec
        with ThreadPoolExecutor(4) as ex:out.extend(ex.map(make,enumerate(standings,start)))
    normalized=(json.dumps(out,sort_keys=True,separators=(',',':'))+'\n').encode()
    if seal.exists():
        lock=json.loads(seal.read_text())
        if sha(normalized)!=lock['panel_sha256']:raise ValueError('registration changed; stop rather than silently replacing panel')
    dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(normalized);print(len(out),'registrations;',sha(normalized))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('output',type=pathlib.Path);p.add_argument('--replica',action='store_true');a=p.parse_args();run(a.output,a.replica)
