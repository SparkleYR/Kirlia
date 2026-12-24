"""Post-lock diagnostic of two v1 rejected fork trajectories, not replacement.
Same source/root/seed and initial public policy; v2 permits only verified
own request updates. First native and Rust branches run matched; the first
diagnostic additionally restores Rust's history including actual rejection to
matched native after a completed retry phase.
"""
import gzip,json,sys
from adapter import verify_extension,team_key,private_views
from retry import RetryController,RetryWorker,SubmissionBudget
from policy import select
records=[json.loads(l) for l in gzip.open(sys.argv[2],'rt')]
c=next(x for x in records if x["group"]==6 and x["seat"]==0 and x["num"]==42043)
k=next(i for i,p in enumerate(c["steps"]) if p["turn"]>=2 and p["pending"]==["move","move"])
keys={team_key(t) for c in records for t in c["teams"]};pika=verify_extension()
sig=lambda d:[v.fingerprint() if v else None for v in private_views(d)]
workers=[RetryWorker(sys.argv[1]) for _ in range(4)]
rows=[]
try:
 a=RetryController(workers[0],c["teams"],c["seed"],keys,False);b=RetryController(workers[1],c["teams"],c["seed"],keys,True,pika)
 for p in c["steps"][:k]:
  for z in (a,b):
   z.prepare();z.apply_with_retry(p["cmds"],lambda v:select(v,79001+6+v.seat*19),SubmissionBudget(480,30))
 before=sig(a.data);assert before==sig(b.data)
 policy=lambda v:select(v,79001+6+v.seat*19)
 for i,seed in enumerate(([901,113,407,571],[901,997,407,571])):
  na,rb=SubmissionBudget(480,30),SubmissionBudget(480,30)
  x=a.fork(workers[2],seed,na);y=b.fork(workers[3],seed,rb)
  r={"seed":seed,"status":"complete","restored_rejections":False,"steps":[]}
  try:
   for j in range(220):
    if x.data["over"] or y.data["over"]:
     assert x.data["over"]==y.data["over"]
     break
    v,w=x.prepare_with_budget(na),y.prepare_with_budget(rb)
    assert [q.fingerprint() if q else None for q in v]==[q.fingerprint() if q else None for q in w]
    cx=[policy(z) if z else None for z in v];cy=[policy(z) if z else None for z in w];assert cx==cy
    p=x.apply_with_retry(cx,policy,na);q=y.apply_with_retry(cy,policy,rb);assert p==q;r["steps"].append(p)
    if i==0 and not r["restored_rejections"] and y.rejections and not y.data["over"]:
     checkpoint=sig(y.data);y._active_budget=rb
     try:y._fall_back("post-retry restore control")
     finally:y._active_budget=None
     assert checkpoint==sig(y.data);r["restored_rejections"]=True
   u,v=x.outcome(),y.outcome();assert u["winner"]==v["winner"] and u["turn"]==v["turn"] and u["history"]==v["history"] and u["public"]==v["public"]
   r.update(winner=u["winner"],turn=u["turn"],history=u["history"],public=u["public"],rejections=u["visible_rejections"],root_unchanged=sig(a.data)==sig(b.data)==before)
  except Exception as e:r.update(status="failed",error=repr(e),native_discard=x.discarded,rust_discard=y.discarded)
  r.update(native_calls=na.used,rust_calls=rb.used);rows.append(r)
finally:
 for w in workers:w.close()
print(json.dumps({"source_group":6,"source_prefix_steps":k,"rows":rows,"complete":sum(r["status"]=="complete" for r in rows)},indent=2))
