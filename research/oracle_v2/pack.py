"""Transport verified first attempts incl native commands, timing, and invariant checks."""
import hashlib,json,gzip,sys,pathlib
src,dest=map(pathlib.Path,sys.argv[1:]);f=lambda p:json.loads(p.read_bytes());q=f(src/'grid.json');rows=[];marks=[]
for i,c in enumerate(q):
 d=src/f'{i:03}';p=d/'match.json';v=f(d/'verification.json');start=f(d/'start.json')
 assert start['attempt']==1 and v['verified'] and hashlib.sha256(p.read_bytes()).hexdigest()==v['match_sha256']
 x=f(p);assert x['c']==c;rows.append(x);marks.append({'i':i,'started':start['started'],'ended':v['ended'],'wall_s':v['wall_s'],'core':start['core'],'verified':True,'match_sha256':v['match_sha256']})
assert len(q)==256
doc={'schema':'kirlia-oracle-v2-first-attempts','freeze':f(src/'freeze.json'),'grid':q,'marks':marks,'matches':rows}
with dest.open('xb') as fo:
 with gzip.GzipFile(fileobj=fo,mode='wb',filename='',mtime=0) as out:out.write(json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode())
