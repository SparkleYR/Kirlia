"""Post-hoc immutable index of all native-only choices, no outcome filtering."""
import gzip,json,sys
import pikapro
with gzip.open(sys.argv[1],'rt',encoding='utf-8') as f:
 for line in f:
  c=json.loads(line)
  if c['status']!='complete':continue
  b=pikapro.Battle('gen9championsvgc2026regmd',c['teams'],seed=c['seed'],log=True)
  for i,step in enumerate(c['steps']):
   for s in (0,1):
    if step['pending'][s]:
     omitted=sorted(set(step['menus'][s])-{str(x) for x in b.legal_choices(s)})
     if omitted:print(json.dumps({'group':c['group'],'num':c['num'],'seat':c['seat'],'step':i,'side':s,'commands':omitted}))
   for s,x in enumerate(step['cmds']):
    if x is not None:b.submit(s,x)
