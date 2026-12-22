"""Isolated two-arm trial of the offline reply portfolio. No phone input or models in output."""
import argparse
import gzip
from hashlib import sha256
from itertools import product
import json
from math import ceil
from pathlib import Path
from statistics import mean, median
import subprocess

ROOT=Path(__file__).resolve().parents[1]
CONTRACT=ROOT/'tests/fixtures/competitive/md-practice-replies-v1.json'


def schedule(c):
    for i,r in enumerate(c['rosters']):
        for j,seed in enumerate(c['seeds']):
            for seat in (1,2) if (i+j)%2==0 else (2,1):
                for arm in ((False,True) if (i+j+seat)%2==0 else (True,False)):
                    yield r,seed,seat,arm


def summary(rows,c):
    expected=set(schedule(c));found={}
    for row in rows:
        key=row['opponent'],row['seed'],row['seat'],row['experimental_replies']
        if (key not in expected or key in found or row['status']!='complete' or row['outcome'] not in ('win','loss','draw')
            or row['experimental_worlds'] or (row['deadline_ms'],row['budget'])!=(c['deadline_ms'],c['budget'])):
            raise ValueError('Unknown, unpaired, censored or differently configured game')
        found[key]=row
    if set(found)!=expected:raise ValueError('Incomplete paired trial')
    scores={'win':1,'loss':0,'draw':.5};out={};clusters={}
    def p(xs,q):return sorted(xs)[max(0,ceil(q*len(xs))-1)] if xs else None
    for arm in (False,True):
        games=[r for r in rows if r['experimental_replies']==arm];d=[t for r in games for t in r['decisions']]
        valid=[x['first_valid_ms'] for x in d if x.get('first_valid_ms') is not None]
        out['challenger' if arm else 'baseline']=dict(wins=sum(r['outcome']=='win' for r in games),games=len(games),
           draws=sum(r['outcome']=='draw' for r in games),decisions=len(d),fallbacks=sum(r['fallback'] for r in d),
           expired=sum(r['clock_expired'] for r in d),valid=len(valid),first_valid_p50_ms=median(valid) if valid else None,
           first_valid_p95_ms=p(valid,.95),total_p50_ms=median(r['total_ms'] for r in d),total_p95_ms=p([r['total_ms'] for r in d],.95),
           choose_nodes_observed=sum(r['nodes'] or 0 for r in d),lower_bound_nodes=sum(bool(r['lower_bound_nodes']) for r in d))
    for roster in c['rosters']:
        clusters[roster]=[sum(scores[r['outcome']] for r in rows if r['opponent']==roster and r['experimental_replies']==a) for a in (False,True)]
    diffs=[(y-x)/(2*len(c['seeds'])) for x,y in clusters.values()]
    boot=[mean(vals) for vals in product(diffs,repeat=len(diffs))]
    return dict(arms=out,by_roster=clusters,paired_score_delta=mean(diffs),descriptive_roster_interval=[p(boot,.025),p(boot,.975)])


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('directory',type=Path);p.add_argument('--models',type=Path);p.add_argument('--database',type=Path)
    p.add_argument('--report',action='store_true');p.add_argument('--export',type=Path);args=p.parse_args()
    c=json.loads(CONTRACT.read_text());h=sha256(CONTRACT.read_bytes()).hexdigest()
    # Re-reading the immutable historical evidence needs the original bytes,
    # not the historical runtime. New/recomputed campaigns still require all pins.
    published = args.report and args.directory.is_file() and (
        sha256(args.directory.read_bytes()).hexdigest()
        == '1dcca0c32ad8a0e5711df15f17800a3cc37f27e6040da0480d98c1139127bfe1')
    if not published:
        for path,digest in c['code'].items():
            if sha256((ROOT/path).read_text(encoding='utf8').encode()).hexdigest()!=digest:
                raise ValueError('Campaign source mismatch: '+path+'; run historical v1 at commit 1424ceb7.')
    if not args.report:
        if not args.models or not args.database:p.error('Supply frozen --models and --database, or --report on a completed campaign')
        args.directory.mkdir(exist_ok=False,parents=True)
        for roster,seed,seat,arm in schedule(c):
            cmd=['node','tools/practice_match.cjs',str(args.models.resolve()),str(args.database.resolve()),roster,str(seed),str(seat)]
            if arm:cmd.append('--experimental-replies')
            r=json.loads(subprocess.check_output(cmd,cwd=ROOT,text=True))
            r['contract']=h
            (args.directory/f'{roster}-{seed}-{seat}-{int(arm)}.json').write_text(json.dumps(r)+'\n')
            print(roster,seed,seat,int(arm),r['status'],flush=True)
    if args.report and args.directory.is_file():
        with gzip.open(args.directory,'rt',encoding='utf8') as f:rows=[json.loads(line) for line in f]
    else:rows=[json.loads(x.read_text()) for x in args.directory.glob('*.json')]
    if any(r['contract']!=h for r in rows):raise ValueError('Campaign identity differs')
    result=summary(rows,c)
    if args.export:
        fields=('contract','opponent','seed','seat','status','outcome','experimental_replies','experimental_worlds','deadline_ms','budget','turns')
        metrics=('turn','total_ms','first_valid_ms','stage','clock_expired','fallback','nodes','lower_bound_nodes')
        with args.export.open('xb') as f,gzip.GzipFile(filename='',mode='wb',fileobj=f,mtime=0) as gz:
            for r in sorted(rows,key=lambda z:(z['opponent'],z['seed'],z['seat'],z['experimental_replies'])):
                safe={k:r[k] for k in fields}
                safe['decisions']=[{k:d[k] for k in metrics} for d in r['decisions']]
                gz.write((json.dumps(safe,separators=(',',':'))+'\n').encode())
    print(json.dumps(result,indent=2))
if __name__=='__main__':main()
