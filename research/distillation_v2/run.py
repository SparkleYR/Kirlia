"""Reproduce the optional synthetic teacher-to-public student study.
Teacher corpus must have been fully generated under its separate sealed protocol.
"""
import argparse,concurrent.futures,json,os,subprocess,sys
from pathlib import Path
D=Path(__file__).resolve().parent
def run():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--labels-dir',required=True,type=Path);p.add_argument('--teacher-manifest',required=True,type=Path);p.add_argument('--output',required=True,type=Path);p.add_argument('--workers',default=3,type=int);a=p.parse_args()
    if not 1<=a.workers<=8:raise SystemExit('--workers 1..8')
    out=a.output;out.mkdir(parents=True,exist_ok=False)
    # A complete prefix coverage record must exist for every preregistered group;
    # no fitting on a selectively early-finishing shard.
    manifest=json.loads(a.teacher_manifest.read_bytes())
    expected=set()
    for g in manifest['groups']:
        f=json.loads((a.labels_dir/f'prefix-{g["id"]}.json').read_bytes())
        if f['id']!=g['id'] or f['split']!=g['split']:raise ValueError('Prefix split mismatch')
        if f['prefix_ok']:
            for c in f['selected']:expected.add(f'public-{g["id"]}-{c["seat"]}-{c["rev"]}.json')
    actual={p.name for p in a.labels_dir.glob('public-*.json')}
    if expected!=actual:raise ValueError('Teacher corpus incomplete or not the exact sealed selection')
    mh=out/'held-manifest.json';prepared=out/'prepared.json'
    subprocess.run(['node',D/'held.cjs','--manifest',a.teacher_manifest,mh],check=True)
    subprocess.run(['node',D/'prepare.cjs',a.labels_dir,a.teacher_manifest,prepared],check=True)
    subprocess.run([sys.executable,D/'fit.py','--prepared',prepared,'--output',out/'model'],check=True,env={**os.environ,'OPENBLAS_NUM_THREADS':'1'})
    f=json.loads((out/'model'/'fit-report.json').read_bytes())
    if not f['data_gate']:
        print('Insufficient confident independent training groups; no student game policy constructed.')
        return
    def shard(i):
        file=out/f'games-{i}.jsonl'
        with file.open('wb') as ff:subprocess.run(['node',D/'held.cjs','--shard',out/'model'/'student.json',mh,str(i),str(a.workers)],stdout=ff,check=True)
        return file
    with concurrent.futures.ThreadPoolExecutor(max_workers=a.workers) as pool:pieces=list(pool.map(shard,range(a.workers)))
    s=out/'game-report.json'
    with s.open('wb') as ff:subprocess.run([sys.executable,D/'report.py','--manifest',mh,'--fit',out/'model'/'fit-report.json',*pieces],stdout=ff,check=True,env={**os.environ,'OPENBLAS_NUM_THREADS':'1'})
    print(s.read_text())
if __name__=='__main__':run()
