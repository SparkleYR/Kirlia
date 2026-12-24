"""Replay frozen native synthetic games in exact-source Pikapro.
Raw header mismatch is retained. Compare full post-start events and all request
choice menus in native command-string syntax. Never repair a rejected choice.
"""
import collections,gzip,json,re,sys,time
from pathlib import Path
import pikapro

rows=[]
coverage=collections.Counter()
menu_differences=collections.Counter()
def open_jsonl(p):
 return gzip.open(p,'rt',encoding='utf-8') if p.endswith('.gz') else open(p,encoding='utf-8')

t0=time.perf_counter()
for line in open_jsonl(sys.argv[1]):
 c=json.loads(line);result={k:c.get(k) for k in ('group','other','num','seat','archetypes','status','turn','winner')}
 result.update(menu_checks=0,menu_equal=0,menu_examples=[],menu_missing=0,menu_extra=0,cmd_count=0,phase_checks=0,phase_mismatch=0)
 if c['status']!='complete':
  result['error']=c.get('error');rows.append(result);continue
 try:
  b=pikapro.Battle('gen9championsvgc2026regmd',c['teams'],seed=c['seed'],log=True)
  for step in c['steps']:
   for j in range(2):
    expected=bool(step['pending'][j]);actual=b.request_kind(j)!='wait'
    result['phase_checks']+=1
    if actual!=expected:result['phase_mismatch']+=1
    if not expected:continue
    native=set(step['menus'][j]);rust={str(x) for x in b.legal_choices(j)}
    result['menu_checks']+=1
    if native==rust:result['menu_equal']+=1
    else:
     only_native=sorted(native-rust);only_rust=sorted(rust-native)
     result['menu_missing']+=len(only_native);result['menu_extra']+=len(only_rust)
     menu_differences[step['pending'][j]]+=1
     if len(result['menu_examples'])<4:result['menu_examples'].append({'turn':step['turn'],'seat':j,'phase':step['pending'][j],'native_only':only_native[:8],'pikapro_only':only_rust[:8]})
   for j,cmd in enumerate(step['cmds']):
    if cmd is not None:b.submit(j,cmd);result['cmd_count']+=1
  pub=[l for l in b.log('spectator') if l and l!='|' and not l.startswith('|t:|')]
  native=c['public'];result['raw_equal']=native==pub
  first=lambda a,b:next((i for i,(x,y) in enumerate(zip(a,b)) if x!=y),None if len(a)==len(b) else min(len(a),len(b)))
  result['raw_first_diff']=first(native,pub)
  u,v=native[native.index('|start'):],pub[pub.index('|start'):]
  j=first(u,v);result['battle_equal']=u==v;result['battle_lines']=len(u);result['battle_first_diff']=j
  if j is not None:result['battle_diff_lines']=[u[j] if j<len(u) else None,v[j] if j<len(v) else None]
  result['terminal_equal']=b.over and (None if b.winner is None else ('p1','p2')[b.winner])==c['winner'] and b.turn==c['turn']
  for l in u:
   if l.startswith('|move|'):coverage[l.split('|')[3]]+=1
   elif l.startswith('|-mega|'):coverage['Mega:'+l.split('|')[-1]]+=1
   elif l.startswith('|-weather|'):coverage['Weather:'+l.split('|')[2]]+=1
   elif l.startswith('|-fieldstart|') or l.startswith('|-fieldend|'):coverage[l.split('|')[1]+':'+l.split('|')[2]]+=1
   elif l.startswith('|-activate|') and 'Commander' in l:coverage['Commander']+=1
 except Exception as e:result['replay_error']=repr(e)
 rows.append(result)
def total(k):return sum(r.get(k,0) for r in rows)
print(json.dumps({'records':rows,'summary':{'games':len(rows),'native_complete':sum(r['status']=='complete' for r in rows),'rust_replayed':sum('terminal_equal' in r for r in rows),'terminal_equal':total('terminal_equal'),'raw_equal':total('raw_equal'),'battle_equal':total('battle_equal'),'battle_lines':total('battle_lines'),'native_commands':total('cmd_count'),'menu_checks':total('menu_checks'),'menu_equal':total('menu_equal'),'menu_missing':total('menu_missing'),'menu_extra':total('menu_extra'),'phase_checks':total('phase_checks'),'phase_mismatch':total('phase_mismatch'),'replay_seconds':time.perf_counter()-t0,'menu_diff_by_phase':dict(menu_differences),'coverage':dict(coverage)},},indent=2))
