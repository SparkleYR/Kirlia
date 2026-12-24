"""Read completed-event date/entrant metadata; optional explicit one-page check.
No standings or outcome acquisition, no automatic runtime refresh.
"""
import argparse,datetime as dt,hashlib,json,pathlib,re,urllib.request
from html.parser import HTMLParser
HERE=pathlib.Path(__file__).resolve().parent
F=json.loads((HERE/'freeze.json').read_text(encoding='utf-8'))
class Index(HTMLParser):
    def __init__(self):
        super().__init__();self.row=None;self.rows=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='tr' and 'data-name' in a and 'data-date' in a and 'data-players' in a:
            self.row={'date':a['data-date'],'entrants':int(a['data-players']),'title':a['data-name']}
        if tag=='a' and self.row is not None and 'event' not in self.row:
            m=re.fullmatch(r'/tournament/([0-9a-f]{24})/standings',a.get('href',''))
            if m:self.row['event']=m[1]
    def handle_endtag(self,tag):
        if tag=='tr' and self.row is not None:
            if 'event' in self.row:self.rows.append(self.row)
            self.row=None
def summarize(b):
    p=Index();p.feed(b.decode('utf-8'))
    rows=p.rows
    if not rows or len(rows)>100 or len(set(r['event'] for r in rows))!=len(rows):
        raise ValueError('changed or ambiguous completed index; do not infer availability')
    if any(not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d\.\d{3}Z',r['date']) for r in rows):
        raise ValueError('unrecognized UTC date')
    if rows!=sorted(rows,key=lambda r:r['date'],reverse=True):
        raise ValueError('not newest-first; do not infer complete newest window')
    recent=[r for r in rows if r['date'].startswith(('2026-12-23','2026-12-24')) or r['date'][:10]>F['eventDateCutoffExclusive']]
    time_forward=[r for r in recent if r['date'][:10]>=F['eventDateCutoffExclusive']]
    new_candidates=[r for r in time_forward if r['entrants']>=F['minEntrants']]
    return {'url':F['index']['url'],'sha256':hashlib.sha256(b).hexdigest(),'rowCount':len(rows),
      'cutoffInclusive':F['eventDateCutoffExclusive'],'latestDatedRow':rows[0]['date'],'earliestListedDate':rows[-1]['date'],
      'datedRowsSince2026_12_23':recent,'timeForwardRowsAtLeast16':new_candidates,
      'candidateCountOnSampledPage':len(new_candidates),'coversWindow':'earliest row before current cutoff' if rows[-1]['date'][:10]<F['eventDateCutoffExclusive'] else 'partial; additional pages needed',
      'status':'new source candidates only; verify completed public explicit M-D, rules, sheets, provenance, account/event/roster overlap before assignment. Do not read or generate game outcomes.'}
def main():
    p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True);g.add_argument('--cached-index',type=pathlib.Path);g.add_argument('--fetch-once',action='store_true')
    p.add_argument('--output',type=pathlib.Path);args=p.parse_args()
    if args.fetch_once:
        now=dt.datetime.now(dt.timezone.utc)
        if not dt.datetime(2026,12,2,2,tzinfo=dt.timezone.utc)<=now<dt.datetime(2027,3,3,2,tzinfo=dt.timezone.utc):
            raise ValueError('outside verified M-D window; verify new official notice first')
        req=urllib.request.Request(F['index']['url'],headers={'User-Agent':'Kirlia offline public source feasibility/1'})
        with urllib.request.urlopen(req,timeout=20) as r:b=r.read(400001)
        if len(b)>400000:raise ValueError('oversize index; stop')
    else:b=args.cached_index.read_bytes()
    result=summarize(b)
    s=json.dumps(result,ensure_ascii=False,indent=2)+'\n'
    if args.output:args.output.write_text(s,encoding='utf-8',newline='\n')
    else:print(json.dumps(result,ensure_ascii=True,indent=2))
if __name__=='__main__':main()
