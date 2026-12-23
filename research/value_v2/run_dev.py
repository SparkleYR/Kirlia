"""Regenerate the frozen synthetic pilot, gzip shards directly across Windows/Linux."""
import argparse, concurrent.futures, gzip, os, shutil, subprocess, sys
from pathlib import Path
DIR=Path(__file__).resolve().parent
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=Path,required=True);p.add_argument('--workers',type=int,default=3);a=p.parse_args()
    if not 1<=a.workers<=8:raise SystemExit('--workers must be 1..8')
    a.output.mkdir(parents=True,exist_ok=False);manifest=a.output/'manifest.json'
    subprocess.run(['node',str(DIR/'generate.cjs'),'--manifest',str(manifest)],check=True)
    def work(i):
        path=a.output/f'part-{i}.jsonl.gz';cmd=['node',str(DIR/'generate.cjs'),'--shard',str(i),str(a.workers)]
        with subprocess.Popen(cmd,stdout=subprocess.PIPE) as proc,path.open('wb') as out,gzip.GzipFile(fileobj=out,mode='wb',compresslevel=1,mtime=0) as packed:
            shutil.copyfileobj(proc.stdout,packed)
            if proc.wait():raise RuntimeError(f'failed shard {i}')
        return path
    with concurrent.futures.ThreadPoolExecutor(max_workers=a.workers) as pool: shards=list(pool.map(work,range(a.workers)))
    subprocess.run([sys.executable,str(DIR/'fit.py'),'--manifest',str(manifest),'--output',str(a.output/'models'),*map(str,shards)],check=True,env={**os.environ,'OPENBLAS_NUM_THREADS':'1'})
if __name__=='__main__':main()
