"""Predeclared synthetic Imprison visible-request update/retry and cap checks."""
import gzip,json,sys,copy
from adapter import verify_extension,team_key,private_views
from retry import RetryController,RetryWorker,SubmissionBudget,DiscardedBranch,visible_update
from policy import select
from public_view import public_prefix

c=json.loads(next(gzip.open(sys.argv[2],'rt',encoding='utf-8')))
teams=c["teams"];keys={team_key(t) for t in teams};pika=verify_extension()
# First saved panel game: Whimsicott+Regidrago vs sand registration including
# Farigiraf with Imprison+Protect in position 5. Both scripted leads exact.
# A's Protect is hidden-disabled after B publicly uses Imprison; compare B
# first using Protect (sealed move previously revealed) vs never using it.
rows=[]
def sig(v):return [x.fingerprint() if x else None for x in v]
for label,opening in [
 ("sealed-move-unrevealed",[["team 1234","team 5123"],["move 4, move 4","move 2, move 3"]]),
 ("sealed-move-previously-revealed",[["team 1234","team 5123"],["move 4, move 4","move 3, move 3"],["move 3, move 4","move 2, move 3"]]),
]:
 workers=[RetryWorker(sys.argv[1]) for _ in range(4)]
 try:
  a=RetryController(workers[0],teams,c["seed"],keys,False);b=RetryController(workers[1],teams,c["seed"],keys,True,pika)
  budgeta,budgetb=SubmissionBudget(480,30),SubmissionBudget(480,30)
  def again(v):
   cmd="move 4, move 2" # Whimsicott Tailwind, Regidrago Dragon Energy; preserve other seat.
   assert cmd in v.menu
   return cmd
  for p in opening:
   va,vb=a.prepare(),b.prepare();assert sig(va)==sig(vb)
   ar=a.apply_with_retry(p,again,budgeta);br=b.apply_with_retry(p,again,budgetb);assert ar==br
  parent=sig(private_views(a.data));assert parent==sig(private_views(b.data))
  initial=["move 4, move 4","move 3, move 3"]
  # For budget cap, fork root with same independent seed, allow two attempts
  # total (one rejected + other player's frozen slot leaves no retry budget).
  aa=a.fork(workers[2],[11,22,33,44]);bb=b.fork(workers[3],[11,22,33,44])
  va,vb=aa.prepare(),bb.prepare();assert sig(va)==sig(vb)
  cap_results=[]
  for z in (aa,bb):
   cap=SubmissionBudget(2,30)
   try:z.apply_with_retry(initial,again,cap);flag=False
   except DiscardedBranch:flag=True
   cap_results.append({"discarded":flag,"used":cap.used,"attempts":z.discarded,"poisoned":z.poisoned})
   assert flag and z.poisoned
   try:z.outcome();raise AssertionError("partial label escaped")
   except DiscardedBranch:pass
  assert cap_results[0]==cap_results[1]
  assert sig(private_views(a.data))==sig(private_views(b.data))==parent
  va,vb=a.prepare(),b.prepare();assert sig(va)==sig(vb)
  ar=a.apply_with_retry(initial,again,budgeta);br=b.apply_with_retry(initial,again,budgetb)
  assert ar==br and len(ar["attempts"])==3
  assert sig(private_views(a.data))==sig(private_views(b.data))
  rows.append({"case":label,"initially_listed":initial[0] in va[0].menu,"result":ar,"public_equal":public_prefix(a.data["public"])==public_prefix(b.data["public"]),"updated_menu_equal":ar==br,"cap_control":cap_results[0],"root_unchanged_on_discard":True,"budgeta_used":budgeta.used,"budgetb_used":budgetb.used})
 finally:
  for w in workers:w.close()
print(json.dumps({"rows":rows,"passed":len(rows)},indent=2))
