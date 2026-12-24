"""Predeclare paired root gate and counts on a fixed archived synthetic prefix."""
import gzip,json,sys
from adapter import verify_extension,team_key,private_views
from retry import RetryController,RetryWorker,SubmissionBudget
from paired_block import terminal_block
from policy import select

c=json.loads(next(gzip.open(sys.argv[2],'rt',encoding='utf-8')))
keys={team_key(t) for t in c["teams"]};pika=verify_extension()
k=next(i for i,p in enumerate(c["steps"]) if p["turn"]>=5 and p["pending"]==["move","move"])
workers=[RetryWorker(sys.argv[1]) for _ in range(6)]
rows=[]
try:
 native=RetryController(workers[0],c["teams"],c["seed"],keys,False)
 rust=RetryController(workers[1],c["teams"],c["seed"],keys,True,pika)
 for p in c["steps"][:k]:
  for z in (native,rust):
   z.prepare();z.apply_with_retry(p["cmds"],lambda v:select(v,62),SubmissionBudget(480,30))
 signature=lambda z:[v.fingerprint() if v else None for v in private_views(z.data)]
 before=signature(native);assert before==signature(rust)
 views=private_views(rust.data)
 root_pairs=[[x,select(views[1],100)] for x in views[0].menu[:2]]
 seed=[7951,119,41,723]
 # Small cap cannot publish a partial comparison even if one branch completes.
 low=terminal_block(rust,workers[2:4],root_pairs,seed,SubmissionBudget(3,3),lambda v:select(v,62),0)
 assert not low["complete"] and low["values"] is None and signature(rust)==before and not rust.poisoned
 # Fresh complete paired block under same limit in each simulator.
 for z,ws in ((native,workers[2:4]),(rust,workers[4:6])):
  result=terminal_block(z,ws,root_pairs,seed,SubmissionBudget(480,3),lambda v:select(v,62),0)
  rows.append({"mode":z.mode,"result":result})
 assert signature(native)==signature(rust)==before and not native.poisoned and not rust.poisoned
 print(json.dumps({"prefix_steps":k,"turn":views[0].turn,"root_pairs":root_pairs,"low_cap":low,"paired":rows},indent=2))
finally:
 for w in workers:w.close()
