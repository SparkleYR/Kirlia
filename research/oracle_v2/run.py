"""Run registered cells in fixed first-attempt order, 1 pinned CPU per shard."""
import concurrent.futures as f, datetime, hashlib, json, os, pathlib, subprocess, sys
from time import monotonic
root=pathlib.Path(__file__).resolve().parents[2]
D=pathlib.Path(sys.argv[1]).resolve(); D.mkdir(exist_ok=False);os.chdir(root)
def call(*cmd):return subprocess.run(cmd,stderr=subprocess.PIPE,stdout=subprocess.PIPE,check=True).stdout
def stamp():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def new(p,s):p.open('x').write(s)
contract=json.loads((root/'research/oracle_v2/freeze.json').read_text())
for name,dig in contract['files'].items():assert hashlib.sha256((root/name).read_bytes()).hexdigest()==dig,name
grid=json.loads(call('node','research/oracle_v2/match.cjs','grid'));assert len(grid)==256
new(D/'grid.json',json.dumps(grid));new(D/'freeze.json',json.dumps(contract))
cores=[3,4,5];assert set(cores)<=set(os.sched_getaffinity(0))
# All runs include optional terminal matches, plus independently replay in separate process.
def run_shard(core,shard):
 for idx,c in enumerate(grid):
  if (idx//4)%3!=shard:continue
  cell=D/f'{idx:03d}';cell.mkdir();new(cell/'start.json',json.dumps({'c':c,'started':stamp(),'core':core,'attempt':1}));t=monotonic()
  try:
   res=call('taskset','-c',str(core),'node','research/oracle_v2/match.cjs','one',str(idx))
   s=json.loads(res);assert s['c']==c;new(cell/'match.json',res.decode())
   assert json.loads(call('taskset','-c',str(core),'node','research/oracle_v2/match.cjs','verify',str(cell/'match.json')))==True
   new(cell/'verification.json',json.dumps({'verified':True,'wall_s':monotonic()-t,'ended':stamp(),'match_sha256':hashlib.sha256(res).hexdigest()}))
  except BaseException as e:
   new(cell/'failure.json',json.dumps({'error':str(e),'detail':getattr(e,'stderr',b'').decode(errors='replace')[-3000:],'ended':stamp()}))
  print(idx,'complete attempts=',len(list(D.glob('*/verification.json')))+len(list(D.glob('*/failure.json'))),flush=True)
with f.ThreadPoolExecutor(max_workers=3) as ex:
 for fut in [ex.submit(run_shard,c,n) for n,c in enumerate(cores)]:fut.result()
