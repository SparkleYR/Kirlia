"""Fresh 2,304-game terminal-label pilot + held preservation continuations."""
import argparse, concurrent.futures, gzip, os, shutil, subprocess, sys
from pathlib import Path
D=Path(__file__).resolve().parent
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--output',type=Path,required=True);ap.add_argument('--workers',type=int,default=3);opt=ap.parse_args();o=opt.output
    if not 1<=opt.workers<=8: raise SystemExit('--workers must be in 1..8')
    o.mkdir(parents=True,exist_ok=False)
    subprocess.run(['node',D/'generate.cjs','--manifest',o/'manifest.json'],check=True)
    def work(i):
        p=o/f'part-{i}.jsonl.gz'
        with subprocess.Popen(['node',D/'generate.cjs','--shard',str(i),str(opt.workers)],stdout=subprocess.PIPE) as child,p.open('wb') as f,gzip.GzipFile(fileobj=f,mode='wb',compresslevel=1,mtime=0) as packed:
            shutil.copyfileobj(child.stdout,packed)
            if child.wait():raise RuntimeError(f'Generation shard {i} failed')
        return p
    with concurrent.futures.ThreadPoolExecutor(max_workers=opt.workers) as t: pieces=list(t.map(work,range(opt.workers)))
    env={**os.environ,'OPENBLAS_NUM_THREADS':'1'}
    subprocess.run([sys.executable,D.parent/'fit.py','--manifest',o/'manifest.json','--output',o/'models',*pieces],check=True,env=env)
    def gate(i):
        p=o/f'preservation-{i}.jsonl'
        with p.open('wb') as f:subprocess.run(['node',D/'preservation.cjs',o/'models',o/'manifest.json',str(i),str(opt.workers)],stdout=f,check=True)
        return p
    with concurrent.futures.ThreadPoolExecutor(max_workers=opt.workers) as t: decisions=list(t.map(gate,range(opt.workers)))
    with (o/'preservation-summary.json').open('wb') as f:subprocess.run([sys.executable,D/'report_preservation.py',*decisions],stdout=f,env=env,check=True)
    print((o/'preservation-summary.json').read_text())
if __name__=='__main__':main()
