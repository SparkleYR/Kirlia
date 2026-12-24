"""Independently specified exact feasibility Imprison and pending privacy controls.
No competitive labels; these were specified in frozen manifest pre-outcomes.
"""
import json,sys,copy,traceback,hashlib
from pathlib import Path
from qualify import *
from retry import RetryController,SubmissionBudget
m=json.load(open(sys.argv[2]));d=m['directed_imprison'];ts=[next(t for t in m['teams'] if t['group']==d['group'] and t['registration']==i and t['variant']==0) for i in (0,1)];pika=verify_extension();rows=[]
for order in (0,1):
 for revealed in (False,True):
  ws=[AuditWorker(sys.argv[1]),RetryWorker(sys.argv[1]),AuditWorker(sys.argv[1]),RetryWorker(sys.argv[1])]
  z={'order':order,'sealed_protect_revealed':revealed,'status':'started','opening':[],'pending_privacy':[]};rows.append(z)
  try:
   pair=lambda p:list(reversed(p)) if order else list(p)
   teams=pair([t['paste'] for t in ts]);keys={team_key(t) for t in teams};a=RetryController(ws[0],teams,d['seed'],keys,False);b=RetryController(ws[1],teams,d['seed'],keys,True,pika)
   budgets=[SubmissionBudget(480,120),SubmissionBudget(480,120)]
   r={};z['opening'].append(r);phase(a,b,budgets,5117,r,commands=pair(d['preview']))
   assert a.data['turn']==1
   # Two alternative pending opponent selections in isolated states. Only
   # the unsubmitted side's own snapshot enters the policy. Never submit its
   # move nor read opponent own-request after the hidden choice for policy.
   own=order;opp=1-own;old=private_views(a.data)[own];p0=sha(old.fingerprint());c0=select(old,7223)
   for cmd in ('move 1, move 3','move 2, move 3'):
    aa=a.fork(ws[2],[9,17,31,47]);bb=b.fork(ws[3],[9,17,31,47]);assert cmd in private_views(aa.data)[opp].menu and cmd in private_views(bb.data)[opp].menu
    na=aa._attempt(opp,cmd,False);rb=bb._attempt(opp,cmd,False)
    assert na['kind']==rb['kind']=='accepted' and na['complete']==rb['complete']==False
    na=private_views(ws[2].invoke('authority'))[own];rb=private_views(bb.rust.gather())[own]
    assert sha(na.fingerprint())==sha(rb.fingerprint())==p0 and select(na,7223)==select(rb,7223)==c0
    z['pending_privacy'].append({'other_raw_choice':cmd,'own_view_hash':p0,'own_choice_unchanged':True})
   assert sha(private_views(a.data)[own].fingerprint())==sha(private_views(b.data)[own].fingerprint())==p0
   for p in d['revealed_opening' if revealed else 'unrevealed_opening']:
    r={};z['opening'].append(r);phase(a,b,budgets,5117,r,commands=pair(p))
   initial=pair(d['attempt']);parent=[sig(a),sig(b)];diff(parent[0],parent[1],'BEFORE IMPRISON',z)
   v=private_views(a.data)[own];z['attempted_initially_visible']=initial[own] in v.menu
   if not z['attempted_initially_visible']:
    z['status']='visible-disabled by own request; no raw retry required';continue
   cb=lambda v:d['replacement']
   # Two actual-submission cap: one consumed rejection plus remaining other
   # side leaves no retry room (both orientations tested). If seat0 already
   # accepted, the other rejection consumes both and still poisons branch.
   aa=a.fork(ws[2],[14,21,28,35]);bb=b.fork(ws[3],[14,21,28,35]);cs=[]
   for q in (aa,bb):
    cap=SubmissionBudget(2,120);q.prepare_with_budget(cap)
    try:q.apply_with_retry(initial,cb,cap);raise Difference('Cap unexpectedly allowed retry')
    except DiscardedBranch:pass
    assert q.poisoned
    try:q.outcome();raise Difference('Partial outcome escaped')
    except DiscardedBranch:pass
    cs.append({'calls':cap.used,'attempts':q.discarded,'rejections':q.rejections})
   diff(cs[0],cs[1],'CAP DISCARD',z);assert [sig(a),sig(b)]==parent;z['cap_control']=cs[0]
   va=a.prepare_with_budget(budgets[0]);vb=b.prepare_with_budget(budgets[1]);diff(fingerprints(va),fingerprints(vb),'BEFORE ACTUAL UPDATE',z)
   r={};z['update']=r;assert call_both(a,b,initial,cb,budgets,r)
   assert len(r['results'][0]['attempts'])==3 and len(r['rerate'][0])==1 and r['rerate'][0][0]['seat']==own
   assert r['results'][0]['final'][1-own]==initial[1-own]
   z.update(status='complete accepted update parity',parent_unchanged_on_cap=True)
  except Exception as e:z.update(status='failed',error=repr(e),traceback=traceback.format_exc(limit=4))
  finally:
   for w in ws:w.close()
print(json.dumps({'manifest':hashlib.sha256(Path(sys.argv[2]).read_bytes()).hexdigest(),'rows':rows},indent=2))
