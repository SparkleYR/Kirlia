"""Verify matched declassified policy inputs on exact synthetic replays."""
import collections,gzip,json,sys
from adapter import NativeWorker,RustBattle,verify_extension,private_views,public_prefix

n=collections.Counter();examples=[]
pika=verify_extension();worker=NativeWorker(sys.argv[1])
try:
 records=([json.loads(line) for line in gzip.open(sys.argv[2],'rt',encoding='utf-8')] if sys.argv[2].endswith('.gz') else [json.load(open(sys.argv[2]))])
 for i,c in enumerate(records):
  if len(sys.argv)>3 and i>=int(sys.argv[3]):break
  r=RustBattle(c['teams'],c['seed'],pika)
  native=worker.invoke("start",teams=c['teams'],seed=c['seed']);rust=r.gather()
  for k,p in enumerate(c['steps']):
   nv,rv=private_views(native),private_views(rust)
   for j,(a,b) in enumerate(zip(nv,rv)):
    if a is None and b is None:continue
    n['request_snapshots']+=1
    if a and b and a.fingerprint()==b.fingerprint():n['exact_views']+=1
    else:
     n['view_diffs']+=1
     if len(examples)<5:
      examples.append({'game':i,'step':k,'seat':j,'native':None if a is None else a.fingerprint(),'rust':None if b is None else b.fingerprint()})
    if a and b and set(a.menu)==set(p['menus'][j])==set(b.menu):n['exact_archived_menu']+=1
   native=worker.invoke('step',cmds=p['cmds']);rust=r.advance(p['cmds'])
  n['games']+=1
  if native['over']==rust['over'] and native['winner']==rust['winner'] and native['turn']==rust['turn'] and public_prefix(native['public'])==public_prefix(rust['public']):n['exact_final_prefix']+=1
 print(json.dumps({'counts':dict(n),'examples':examples,'native_rpc':worker.calls,'native_rpc_s':worker.rpc_seconds},indent=2))
finally:worker.close()
