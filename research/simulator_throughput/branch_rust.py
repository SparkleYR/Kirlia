"""Check all corresponding Rust raw branch transitions and diagnostic aliases.
Never collapse an empty target: equivalence under one actual reply isn't proof
for other feasible responses, hidden worlds, random streams or game phases.
"""
import collections,gzip,hashlib,json,re,sys,time
import pikapro

def read(p):
 with gzip.open(p,'rt',encoding='utf-8') as f:
  return [json.loads(l) for l in f]
key=lambda r,i,s:(r['group'],r['num'],r['seat'],i,s)
native=collections.defaultdict(list)
for r in read(sys.argv[2]):native[key(r,r['step'],r['side'])].append(r)
def public(b):return [l for l in b.log('spectator') if l and l!='|' and not l.startswith('|t:|')]
def step(b,cmds):
 for j,x in enumerate(cmds):
  if x is not None:b.submit(j,x)
def state(b,before):
 suffix=public(b)[before:]
 return dict(suffix_sha256=hashlib.sha256(json.dumps(suffix,separators=(',',':'),ensure_ascii=False).encode()).hexdigest(),
    pending=[b.request_kind(j)!='wait' for j in (0,1)],turn=b.turn,ended=b.over,
    winner=None if b.winner is None else ('p1','p2')[b.winner])
# Only compare moves with identical move slot, gimmick and other intact slot.
# Alias candidates may differ exclusively in target locations known empty now.
pattern=re.compile(r'^move (\d+) (-?[12])(?: (mega(?:x|y)?))?$')
def equivalent_candidates(cmd,listed,side,sides):
 raw=cmd.split(', ')
 def okay(a,b):
  if a==b:return True
  ma,mb=pattern.match(a),pattern.match(b)
  if not ma:return False
  loc=int(ma.group(2));empty=sides[1-side if loc>0 else side].active[abs(loc)-1] is None
  return bool(empty and mb and ma.group(1)==mb.group(1) and ma.group(3)==mb.group(3))
 return [x for x in listed if len(x.split(', '))==len(raw) and all(okay(a,b) for a,b in zip(raw,x.split(', ')))]
n=collections.Counter();examples=[];t0=time.perf_counter()
for c in read(sys.argv[1]):
 if c['status']!='complete':continue
 b=pikapro.Battle('gen9championsvgc2026regmd',c['teams'],seed=c['seed'],log=True)
 for i,p in enumerate(c['steps']):
  before=len(public(b))
  for s in (0,1):
   rows=native.get(key(c,i,s),[])
   if not rows:continue
   listed=[str(x) for x in b.legal_choices(s)];listed_set=set(listed)
   sides=b.state().sides
   for r in rows:
    cmd=r['cmd'];n['attempted']+=1
    if cmd==p['cmds'][s]:n['actually_selected_raw']+=1
    if cmd in listed_set:n['unexpected_listed']+=1
    if 'error' in r:n['native_errors']+=1;continue
    try:
     trial=b.fork();cmds=p['cmds'][:];cmds[s]=cmd;step(trial,cmds)
     actual=state(trial,before);expected={k:r[k] for k in actual}
     if actual==expected:n['native_rust_branch_equal']+=1
     else:
      n['native_rust_branch_diff']+=1
      if len(examples)<12:examples.append({'kind':'cross-engine-diff','branch':r,'actual':actual})
     options=equivalent_candidates(cmd,listed,s,sides)
     if len(options)==1:
      n['unique_mask_alias_candidate']+=1
      other=b.fork();cmds[s]=options[0];step(other,cmds)
      if state(other,before)==actual and str(other.state())==str(trial.state()):
       n['alias_same_observed_state_and_events']+=1
      else:
       n['alias_different_observed_transition']+=1
       if len(examples)<12:examples.append({'kind':'alias-different','group':c['group'],'num':c['num'],'seat':c['seat'],'step':i,'side':s,'raw':cmd,'canonical_candidate':options[0]})
     elif options:n['ambiguous_mask_alias_candidates']+=1
     else:n['no_mask_alias_candidate']+=1
    except Exception as e:
     n['rust_errors']+=1
     if len(examples)<12:examples.append({'kind':'rust-error','branch':r,'error':repr(e)})
  step(b,p['cmds'])
print(json.dumps({'counts':dict(n),'examples':examples,'elapsed_s':time.perf_counter()-t0},indent=2))
