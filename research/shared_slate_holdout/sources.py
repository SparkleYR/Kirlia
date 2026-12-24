"""Archive explicit completed-event sources; no game simulation or player contact."""
import hashlib, html, json, pathlib, re, sys, urllib.request, time
from html.parser import HTMLParser
from concurrent.futures import ThreadPoolExecutor
OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
BASE = 'https://play.limitlesstcg.com'
def get(url, dest):
    if dest.exists(): return dest.read_bytes()
    for n in range(3):
        try:
            req=urllib.request.Request(url, headers={'User-Agent':'Kirlia offline competitive practice research; public tournament evidence'})
            with urllib.request.urlopen(req, timeout=20) as r: b=r.read(4_000_001)
            if len(b)>4_000_000: raise ValueError('oversize source')
            dest.write_bytes(b); return b
        except Exception:
            if n==2: raise
            time.sleep(1+n)
class Rows(HTMLParser):
    def __init__(self): super().__init__(); self.r=None; self.rows=[]
    def handle_starttag(self,t,a):
        a=dict(a)
        if t=='tr' and 'data-name' in a: self.r={'name':a['data-name'], 'date':a['data-date'], 'players':int(a['data-players']),'organizer':a['data-organizer']}
        if t=='a' and self.r and 'id' not in self.r:
            m=re.fullmatch(r'/tournament/([0-9a-f]{24})/standings', a.get('href',''))
            if m: self.r['id']=m[1]
    def handle_endtag(self,t):
        if t=='tr' and self.r:
            if self.r.get('id'): self.rows.append(self.r)
            self.r=None
def digest(b):return hashlib.sha256(b).hexdigest()
def dump(f,x):f.write_text(json.dumps(x,ensure_ascii=False, indent=2)+'\n')
if sys.argv[2]=='index':
    pages=[]; candidates={}
    for j in range(1,4):
        url=f'{BASE}/tournaments/completed?game=VGC&show=100&page={j}'
        data=get(url,OUT/f'page{j}.html'); parser=Rows();parser.feed(data.decode())
        pages.append(dict(page=j,url=url,sha256=digest(data),rows=len(parser.rows)))
        candidates.update({r['id']:r for r in parser.rows if '2026-12-02'<=r['date'][:10]<='2026-12-23' and r['players']>=16})
    dump(OUT/'index.json',dict(pages=pages,events=sorted(candidates.values(),key=lambda r:(-r['players'],r['id']))))
elif sys.argv[2]=='details':
    ids=json.load(open(sys.argv[3]))
    def run(e):
        for ext, url in [('details.html',f'{BASE}/tournament/{e}/details'),('json',f'{BASE}/api/tournaments/{e}/standings')]:
            get(url, OUT/f'{e}.{ext}')
        print(e,flush=True);time.sleep(.3)
    with ThreadPoolExecutor(max_workers=2) as pool: list(pool.map(run,ids))
