"""Controlled-pair offline native tournament trial. Run four POSIX CPU-pinned shards; report cross-platform."""
import argparse, hashlib, json, os, platform, resource, signal, subprocess, sys, tempfile, time
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
MATCH=ROOT/'tools/progress_holdout_match.cjs'
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def sources():
 paths=set((ROOT/'tools').glob('*.cjs'))|{p for p in (ROOT/'src/python/kirlia').rglob('*') if p.is_file() and '__pycache__' not in p.parts and p.suffix!='.pyc'}
 paths.update([ROOT/'package-lock.json',Path(__file__).resolve(),ROOT/'tests/fixtures/competitive/md-progress-holdout-v1.json',ROOT/'tests/fixtures/competitive/md-progress-holdout-v1.json.gz'])
 return {str(p.relative_to(ROOT)):digest(p) for p in sorted(paths)}
def write(f,x):
 f.write(json.dumps(x,sort_keys=True,separators=(',',':'),allow_nan=False)+'\n');f.flush();os.fsync(f.fileno())
def invoke(args,timeout):
 p=subprocess.Popen(['node',str(MATCH),*args],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,text=True)
 try: out,err=p.communicate(timeout=timeout)
 except subprocess.TimeoutExpired:
  os.killpg(p.pid,signal.SIGKILL);p.communicate();raise RuntimeError('Process deadline exceeded')
 if p.returncode: raise RuntimeError(f'Process exited {p.returncode}: {err[-1200:]}')
 return json.loads(out)
def main():
 arg=argparse.ArgumentParser();arg.add_argument('dir',type=Path);arg.add_argument('shard',type=int,choices=range(4));a=arg.parse_args()
 dst=a.dir.resolve();dst.relative_to(ROOT/'out');dst.mkdir(exist_ok=True,parents=True)
 if os.sched_getaffinity(0)!={a.shard}:raise ValueError('Pin each shard with taskset -c SHARD')
 src=sources();grid=invoke(['grid'],45);m=json.loads((ROOT/'tests/fixtures/competitive/md-progress-holdout-v1.json').read_text())
 if len(grid)!=len(m['registrations'])*16:raise ValueError('Unbalanced cell count')
 header={'schema':'offline-progress-holdout-v1','source_hashes':src,'panel_sha':m['sha256'],'grid':grid,'shard':a.shard,'research_baseline_tree':'82e2596015757d6c5013db43f080cb2859edf800','candidate_freeze':'36ad93d88edfc1921dc67aee4618257922ff74a0','simulator':'362d3972f02ecc7a1cf69de7d4415e37754202df','cpus':list(os.sched_getaffinity(0)),'node':subprocess.check_output(['node','-v'],text=True).strip(),'machine':platform.machine(),'platform':platform.system(),'deadline_ms':3000,'native_cap':480}
 with (dst/f'{a.shard}.jsonl').open('x') as rows,(dst/f'{a.shard}.attempts.jsonl').open('x') as attempts:
  write(rows,header)
  for cell in [c for c in grid if c['shard']==a.shard]:
   st=time.monotonic();write(attempts,{'cell':cell,'attempt':1,'state':'started','utc':time.time()})
   try:
    with tempfile.TemporaryDirectory(dir=dst) as tmp:
     path=Path(tmp)/'offline-generated.json';u=resource.getrusage(resource.RUSAGE_CHILDREN)
     r=invoke(['one',json.dumps(cell,separators=(',',':')),str(path)],300)
     u2=resource.getrusage(resource.RUSAGE_CHILDREN);wall=(time.monotonic()-st)*1000
     rs=time.monotonic();ver=invoke(['verify',str(path)],60)
     if not ver['verified'] or ver['sha']!=r['transcript_sha'] or not r['complete'] or any(r[k]!=v for k,v in cell.items()):raise ValueError('Independent replay or terminal mismatch')
     write(rows,{**r,'attempt':1,'replay_verified':True,'process_ms':wall,'tree_cpu_ms':(u2.ru_utime+u2.ru_stime-u.ru_utime-u.ru_stime)*1000,'replay_ms':(time.monotonic()-rs)*1000})
    write(attempts,{'cell':cell,'attempt':1,'state':'complete'});print(cell['id'],cell['seed'],cell['seat'],cell['ref'],cell['arm'],'verified',flush=True)
   except Exception as ex:
    write(rows,{**cell,'complete':False,'replay_verified':False,'attempt':1,'error':str(ex)[-1400:]});write(attempts,{'cell':cell,'attempt':1,'state':'failed'});print('Failed first attempt:',cell,ex,file=sys.stderr,flush=True)
  if src!=sources():raise ValueError('Measured source changed during campaign')
if __name__=='__main__':main()
