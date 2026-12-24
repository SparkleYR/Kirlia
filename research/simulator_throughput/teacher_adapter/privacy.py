"""Deterministic synthetic controller privacy and fail-closed controls."""
import gzip,json,sys
from adapter import *
from public_view import snapshot,public_prefix
from policy import select

pika=verify_extension()
c=json.loads(next(gzip.open(sys.argv[2],'rt',encoding='utf-8')))
variant=c["teams"][1].replace("Tyranitarite","Life Orb",1).replace("2 HP / 32 Atk / 32 Spe","32 HP / 2 Atk / 32 Spe",1)
assert variant!=c["teams"][1]
teams=[c["teams"][0],variant]
a=RustBattle(c["teams"],c["seed"],pika);b=RustBattle(teams,c["seed"],pika)
def single(rb,side=0):return private_views(rb.gather())[side]
def raw_seat(b,seat=0):return snapshot(json.loads(b.request_json(seat)),seat,b.turn,b.log("spectator"))
def f(v):return v.fingerprint()
checks={}
checks["hidden_build_preview_same"]=f(single(a))==f(single(b))
preview=c["steps"][0]["cmds"];a.advance(preview);b.advance(preview)
checks["hidden_build_after_preview_same"]=f(single(a))==f(single(b))
checks["hidden_build_policy_same"]=select(single(a),813)==select(single(b),813)
future=a.b.fork(seed=[9,17,31,47])
checks["future_rng_same_view"]=f(raw_seat(a.b))==f(raw_seat(future))
checks["future_rng_same_policy"]=select(raw_seat(a.b),813)==select(raw_seat(future),813)
# Opposing command chosen on two otherwise identical isolated states; neither
# moves yet because our own input is missing. Own view must not reveal it.
v=single(a,1);commands=v.menu[:2];assert len(commands)==2
one,two=a.b.fork(),a.b.fork()
one.submit(1,commands[0]);two.submit(1,commands[1])
checks["unseen_different_pending_choices_same_view"]=f(raw_seat(one))==f(raw_seat(two))==f(single(a))
checks["unseen_different_pending_choices_same_policy"]=select(raw_seat(one),813)==select(raw_seat(two),813)
try:
 snapshot(json.loads(a.b.request_json(1)),0,a.b.turn,a.b.log("spectator"))
 checks["opponents_request_wrong_side_rejected"]=False
except ValueError:checks["opponents_request_wrong_side_rejected"]=True
try:
 public_prefix(["|split|p2","|request|private"])
 checks["private_protocol_rejected"]=False
except ValueError:checks["private_protocol_rejected"]=True
worker=NativeWorker(sys.argv[1])
keys={team_key(x) for x in c["teams"]}
try:
 un=Controller(worker,teams,c["seed"],keys,True,pika)
 checks["outside_exact_team_scope_matched_native"]=un.mode=="native" and bool(un.fallbacks) and un.rust is None
 checks["native_unknown_same_own_preview"]=f(un.prepare()[0])==f(private_views(RustBattle(teams,c["seed"],pika).gather())[0])
 ctl=Controller(worker,c["teams"],c["seed"],keys,True,pika)
 views=ctl.prepare()
 fingerprint=f(ctl.current[0]);views[0].request["side"]["pokemon"][0]["item"]="malicious"
 checks["policy_cannot_mutate_controller_request"]=f(ctl.current[0])==fingerprint
 try:ctl.apply(["move 99",None]);checks["bad_raw_choice_rejected_before_submit"]=False
 except ValueError:checks["bad_raw_choice_rejected_before_submit"]=ctl.rust.submitted==0
 ctl.apply(preview)
 before=f(private_views(ctl.data)[0])
 ctl._fall_back("offline control force verified matched native restoration")
 checks["fallback_prefix_restores_public_view"]=f(private_views(ctl.data)[0])==before and ctl.mode=="native"
 for step in c["steps"][1:]:
  ctl.prepare();ctl.apply(step["cmds"])
 result=ctl.outcome()
 checks["fallback_complete_terminal_same"]=result["winner"]==c["winner"] and result["turn"]==c["turn"] and result["public"]==public_prefix(c["public"])
finally:worker.close()
print(json.dumps({"checks":checks,"passed":sum(checks.values()),"total":len(checks)},indent=2))
if not all(checks.values()):raise SystemExit(1)
