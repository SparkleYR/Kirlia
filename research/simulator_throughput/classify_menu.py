"""Post-hoc diagnosis of differences, on exact saved synthetic traces.
Check every omitted native command on independent Pikapro fork and classify
whether it targets an already empty location. No game repair.
"""
import collections,gzip,json,re,sys
import pikapro
n=collections.Counter();examples=[]
with gzip.open(sys.argv[1],'rt',encoding='utf-8') as f:
 for line in f:
  c=json.loads(line)
  if c['status']!='complete':continue
  b=pikapro.Battle('gen9championsvgc2026regmd',c['teams'],seed=c['seed'],log=True)
  for step in c['steps']:
   for side in (0,1):
    if not step['pending'][side]:continue
    native=set(step['menus'][side]);rust={str(x) for x in b.legal_choices(side)}
    if native==rust:continue
    sides=b.state().sides
    for cmd in sorted(native-rust):
     n['omitted']+=1
     targets=[int(m.group(1)) for x in cmd.split(', ') if (m:=re.match(r'^move \d+ (-?[12])(?: |$)',x))]
     empty=any(sides[1-side if loc>0 else side].active[abs(loc)-1] is None for loc in targets)
     n['empty_target' if empty else 'no_empty_target']+=1
     try:
      clone=b.fork()
      clone.submit(side,cmd)
      n['raw_string_accepted']+=1
     except Exception as e:
      n['raw_string_rejected']+=1
      if len(examples)<12:examples.append({'reason':'rejected','cmd':cmd,'error':repr(e),'group':c['group'],'turn':step['turn'],'num':c['num'],'seat':side})
     if not empty and len(examples)<12:examples.append({'reason':'no_empty_target','cmd':cmd,'group':c['group'],'turn':step['turn'],'num':c['num'],'seat':side})
     # Drop fork; never apply the counterfactual to original b.
    n['rust_only']+=len(rust-native)
   for j,cmd in enumerate(step['cmds']):
    if cmd is not None:b.submit(j,cmd)
print(json.dumps({'counts':dict(n),'examples':examples},indent=2))
