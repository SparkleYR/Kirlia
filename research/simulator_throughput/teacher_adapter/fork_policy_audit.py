"""Prospective paired independent-seed teacher branch checks, offline synthetic.
Uses fixed archived source prefixes selected only by public request phase.
No historical outcomes used to choose a source.
"""
import gzip,json,sys,time
from adapter import *
from policy import select

records=[json.loads(line) for line in gzip.open(sys.argv[2],'rt',encoding='utf-8')]
approved={team_key(t) for c in records for t in c['teams']}
pika=verify_extension();rows=[]
def prints(v):return [x.fingerprint() if x else None for x in v]
for g in (0,2,4,6,8,10):
 c=next(x for x in records if x["group"]==g and x["seat"]==0 and x["num"]==42043)
 k=next((i for i,p in enumerate(c["steps"]) if p["turn"]>=2 and p["pending"]==["move","move"]),None)
 if k is None:
  rows.append({"group":g,"status":"no qualifying public root"});continue
 workers=[NativeWorker(sys.argv[1]) for _ in range(4)]
 try:
  a=Controller(workers[0],c["teams"],c["seed"],approved,False)
  b=Controller(workers[1],c["teams"],c["seed"],approved,True,pika)
  for p in c["steps"][:k]:
   av,bv=a.prepare(),b.prepare();assert prints(av)==prints(bv)
   a.apply(p["cmds"]);b.apply(p["cmds"])
  root_a=prints(private_views(a.data));root_b=prints(private_views(b.data));assert root_a==root_b
  for si,seed in enumerate(([901,113,407,571],[901,997,407,571])):
   item={"group":g,"step":k,"start_turn":a.data["turn"],"roll_seed":seed,"fallback_control":g==0 and si==0,"status":"complete","views":0}
   try:
    start=time.perf_counter();aa=a.fork(workers[2],seed);item["native_restore_s"]=time.perf_counter()-start
    start=time.perf_counter();bb=b.fork(workers[3],seed);item["rust_fork_s"]=time.perf_counter()-start
    assert prints(private_views(aa.data))==prints(private_views(bb.data))==root_a
    for q in range(220):
     if aa.data["over"] or bb.data["over"]:
      if aa.data["over"]!=bb.data["over"]:raise RuntimeError("Branch terminal availability differs")
      break
     av,bv=aa.prepare(),bb.prepare();assert prints(av)==prints(bv)
     item["views"]+=sum(v is not None for v in av)
     # Deterministic policy salt does not include any evaluator RNG seed.
     cmds_a=[select(v,79001+g+j*19) if v else None for j,v in enumerate(av)]
     cmds_b=[select(v,79001+g+j*19) if v else None for j,v in enumerate(bv)]
     assert cmds_a==cmds_b
     aa.apply(cmds_a);bb.apply(cmds_b)
     if item["fallback_control"] and q==0 and not bb.data["over"]:
      prior=prints(private_views(bb.data));bb._fall_back("test paired branch restoration")
      assert prints(private_views(bb.data))==prior
    ar,br=aa.outcome(),bb.outcome()
    item["winner_equal"]=ar["winner"]==br["winner"] and ar["turn"]==br["turn"]
    item["history_equal"]=ar["history"]==br["history"]
    item["public_equal"]=ar["public"]==br["public"]
    item["winner"]=ar["winner"];item["turn"]=ar["turn"]
    item["commands"]=sum(x is not None for row in ar["history"][k:] for x in row)
    item["root_unchanged"]=prints(private_views(a.data))==root_a and prints(private_views(b.data))==root_b
    assert all(item[x] for x in ("winner_equal","history_equal","public_equal","root_unchanged"))
    item["rust_fallbacks"]=br["fallbacks"]
    item["history"]=ar["history"]
    item["public"]=ar["public"]
   except Exception as e:item.update(status="failed",error=repr(e))
   rows.append(item)
 finally:
  for w in workers:w.close()
print(json.dumps({"rows":rows,"summary":{"attempts":len(rows),"complete":sum(r["status"]=="complete" for r in rows),"views":sum(r.get("views",0) for r in rows),"commands":sum(r.get("commands",0) for r in rows)}},indent=2))
