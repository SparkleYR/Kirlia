"""Generate/replay native offline candidate interventions and fit matched-pair Q."""
import argparse, concurrent.futures, gzip, os, shutil, subprocess,sys
from pathlib import Path
DIR=Path(__file__).resolve().parent
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--output',required=True,type=Path);ap.add_argument('--workers',type=int,default=3);o=ap.parse_args()
    if not 1<=o.workers<=8:raise SystemExit('workers must be 1..8')
    o.output.mkdir(parents=True,exist_ok=False);man=o.output/'manifest.json'
    subprocess.run(['node',DIR/'generate.cjs','--manifest',man],check=True)
    def spawn(i):
        f=o.output/f'part-{i}.jsonl.gz'
        with subprocess.Popen(['node',DIR/'generate.cjs','--shard',str(i),str(o.workers)],stdout=subprocess.PIPE) as p,f.open('wb') as a,gzip.GzipFile(fileobj=a,mode='wb',compresslevel=1,mtime=0) as z:
            shutil.copyfileobj(p.stdout,z)
            if p.wait()!=0:raise RuntimeError(f'Native rollout shard {i} failed')
        return f
    with concurrent.futures.ThreadPoolExecutor(max_workers=o.workers) as pool:pieces=list(pool.map(spawn,range(o.workers)))
    subprocess.run([sys.executable,DIR/'fit_q.py','--manifest',man,'--output',o.output/'models',*pieces],env={**os.environ,'OPENBLAS_NUM_THREADS':'1'},check=True)
if __name__=='__main__':main()
