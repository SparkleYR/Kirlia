"""Exact synthetic Revival Blessing command/menu replay on matched Rust."""
import json,sys,pikapro
c=json.load(open(sys.argv[1],encoding='utf-8'))
b=pikapro.Battle('gen9championsvgc2026regmd',c['teams'],seed=c['seed'],log=True)
menus=[]
for p in c['steps']:
 for j in (0,1):
  if p['pending'][j]:
   rust={str(x) for x in b.legal_choices(j)};native=set(p['menus'][j]);menus.append({'turn':p['turn'],'side':j,'cmd':p['cmds'][j],'equal':native==rust,'native_count':len(native),'rust_count':len(rust),'native_only':sorted(native-rust),'rust_only':sorted(rust-native)})
 for j,x in enumerate(p['cmds']):
  if x is not None:b.submit(j,x)
pub=[l for l in b.log('spectator') if l and l!='|' and not l.startswith('|t:|')]
p=c['public'];assert pub[pub.index('|start'):]==p[p.index('|start'):]
m=next(m for m in b.state().sides[0].team if m.species=='Heatran');actual={'species':m.species,'hp':m.hp,'maxhp':m.stats.hp};assert actual==c['actual']
print(json.dumps({'same_post_start':True,'actual':actual,'menus':menus},indent=2))
