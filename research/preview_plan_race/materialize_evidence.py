"""Materialize a frozen first-attempt archive into a new local directory, for replay verification only."""
import argparse,gzip,json,pathlib
p=argparse.ArgumentParser()
p.add_argument('version',choices=['original','corrected'])
p.add_argument('output',type=pathlib.Path)
a=p.parse_args()
dst=a.output
src=pathlib.Path(__file__).parent/'evidence'/f'{a.version}-first-attempts.json.gz'
rows=json.loads(gzip.decompress(src.read_bytes()))
if set(rows)!=set(f'{i:03d}' for i in range(24)): raise ValueError('unexpected archive cell set')
dst.mkdir(parents=True,exist_ok=False)
for i,r in rows.items():
    (dst/(i+'.json.started')).touch(exist_ok=False)
    (dst/(i+'.json')).write_text(json.dumps(r,separators=(',',':'),ensure_ascii=False)+'\n',encoding='utf-8')
print(f'{len(rows)} preserved first-attempt records; no simulation reruns')
