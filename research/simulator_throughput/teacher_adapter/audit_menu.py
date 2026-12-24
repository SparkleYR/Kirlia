"""Read-only recorded trace audit for request-derived raw menus."""
import collections,gzip,json,sys
import pikapro
from menu import raw_menu,UnsupportedRequest

n=collections.Counter();examples=[]
for path in sys.argv[1:]:
 records=[json.loads(l) for l in gzip.open(path,'rt')] if path.endswith('.jsonl.gz') else [json.load(open(path))]
 for c in records:
  if c.get('status','complete')!='complete':
   continue
  b=pikapro.Battle('gen9championsvgc2026regmd',c['teams'],seed=c['seed'],log=True)
  for step_index,p in enumerate(c['steps']):
   for j in range(2):
    if not p['pending'][j]:continue
    n['requests']+=1;expected=set(p['menus'][j]);request=json.loads(b.request_json(j))
    try:
      actual=set(raw_menu(request))
      if actual==expected:n['exact']+=1
      else:
       n['different']+=1;n['native_only']+=len(expected-actual);n['ours_only']+=len(actual-expected)
       if len(examples)<10:examples.append({'group':c.get('group'),'seed':c['seed'],'step':step_index,'turn':p['turn'],'side':j,'native_only':sorted(expected-actual)[:8],'ours_only':sorted(actual-expected)[:8],'request':request})
    except UnsupportedRequest as e:
      n['unsupported']+=1
      if len(examples)<10:examples.append({'group':c.get('group'),'step':step_index,'error':str(e),'request':request})
   for j,cmd in enumerate(p['cmds']):
    if cmd is not None:b.submit(j,cmd)
print(json.dumps({'counts':dict(n),'examples':examples},indent=2))
