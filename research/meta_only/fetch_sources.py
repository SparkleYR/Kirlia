"""Optional build-time only: fetch pinned public organizer pages for the accepted Limitless frame."""
import argparse, hashlib, json, pathlib, urllib.request
HERE=pathlib.Path(__file__).resolve().parent
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('cache',type=pathlib.Path);args=p.parse_args()
    args.cache.mkdir(parents=True,exist_ok=True)
    panel=json.loads((HERE.parent/'shared_slate_holdout'/'panel.json').read_text())
    for e in panel['sources']:
        if not e['explicit_md'] or e['special_restriction'] or e['entrants']<16:continue
        eid=e['event']
        for ext,url,digest in [('json','https://play.limitlesstcg.com/api/tournaments/'+eid+'/standings',e['source_sha256']),('details.html',e['details'],e['details_sha256'])]:
            path=args.cache/(eid+'.'+ext)
            if path.exists():
                raw=path.read_bytes()
            else:
                with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Kirlia public registration research'}),timeout=20) as r:raw=r.read(4_000_001)
                if len(raw)>4_000_000:raise ValueError('oversize registration source')
            if hashlib.sha256(raw).hexdigest()!=digest:raise ValueError('Pinned source differs: '+url+'. Refuse to silently refresh or substitute this snapshot.')
            if not path.exists():path.write_bytes(raw)
        print('Verified:',eid)
if __name__=='__main__':main()
