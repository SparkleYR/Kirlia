"""Offline pilot report. Never silently drops a failed first-attempt match."""
import json, sys, pathlib, math, collections, hashlib, statistics, random
root=pathlib.Path(sys.argv[1]); started=sorted(root.glob('*.started')); paths=sorted(root.glob('*.json'))
rows=[json.loads(f.read_text()) for f in paths]; ok=[r for r in rows if r['status']=='complete']; errors=[r for r in rows if r['status']!='complete']
def rankq(xs,q):
 return sorted(xs)[math.ceil(len(xs)*q)-1] if xs else None
def arm_stats(arm):
 games=[r for r in ok if r['c']['arm']==arm]; r=[d for g in games for d in g['decisions'] if d['focal']];z=[d['racer'] for d in r if d['racer']]
 first=[d['firstMs'] for d in r if d['firstMs'] is not None];ms=[d['rawMs'] for d in r]
 return {'games':len(games),'wins':sum(g['terminal']['winner']=='Practice' for g in games),'losses':sum(g['terminal']['winner']=='Reference' for g in games),'decisions':len(r),'fallbacks':sum(d['fallback'] for d in r),'expired':sum(d['expired'] for d in r),'late':sum(d['late'] for d in r),
  'nativeChoose':sum(d['native'] for d in r),'nativeLowerBounds':sum(d['lowerBound'] for d in r),
  'firstP50':rankq(first,.5),'firstP95':rankq(first,.95),'finalP50':rankq(ms,.5),'finalP95':rankq(ms,.95),'max':max(ms,default=None),
  'eligible':sum(d['eligible'] for d in z),'attempted':sum(d['attempted'] for d in z),'completed':sum(d.get('completed',False) for d in z),'changed':sum(d['changed'] for d in z),'timeoutGrid':sum(d.get('timeout',False) for d in z),'reasons':dict(collections.Counter(d['reason'] for d in z)),
  'nativeRollsCompletedGrid':sum(d['grid']['rolls'] for d in z if d.get('grid')),'terminalRollsCompletedGrid':sum(v is not None for d in z if d.get('grid') for c in d['grid']['records'] for v in c['values'])}
pairs=collections.defaultdict(dict)
for r in ok:
 c=r['c'];pairs[(c['r'],c['seed'],c['seat'],c['ref'])][c['arm']]=r
paired=[(k,p) for k,p in pairs.items() if len(p)==2]
rosters={};ref=collections.defaultdict(lambda:collections.Counter())
def utility(r):return 1 if r['terminal']['winner']=='Practice' else 0 if r['terminal']['winner']=='Reference' else .5
swing=collections.Counter()
for k,p in paired:
 a,b=p['actor'],p['racer'];d=utility(b)-utility(a);z=rosters.setdefault(k[0],{'n':0,'actor':0,'racer':0,'pairedPlus':0,'pairedMinus':0});z['n']+=1;z['actor']+=utility(a);z['racer']+=utility(b);z['pairedPlus']+=d>0;z['pairedMinus']+=d<0
 ref[k[-1]]['n']+=1;ref[k[-1]]['actor']+=utility(a);ref[k[-1]]['racer']+=utility(b)
 swing['improved' if d>0 else 'worsened' if d<0 else 'unchanged']+=1
 if d and not any(x.get('racer',{}).get('changed') for x in b['decisions'] if x['focal'] and x.get('racer')):swing['outcome changed with no challenger intervention']+=1
grids=[d['racer']['grid'] for r in ok for d in r['decisions'] if (d.get('racer') or {}).get('grid')]
same=sum(all(len(set(c['values']))==1 for c in g['records']) for g in grids)
alternative_better=sum(any(any(v is not None and c['values'][0] is not None and v>c['values'][0] for v in c['values'][1:]) for c in g['records']) for g in grids)
deltas=[100*(r['racer']-r['actor'])/r['n'] for r in rosters.values()]
rng=random.Random(67533);boot=sorted(statistics.mean(rng.choices(deltas,k=len(deltas))) for _ in range(10000)) if deltas else []
out={'status':'complete' if len(rows)==64 and len(started)==64 else 'incomplete','expected':64,'started':len(started),'written':len(rows),'successfulReplayVerified':len(ok),'failures':[{'c':r['c'],'reason':r.get('reason')} for r in errors], 'arms':{a:arm_stats(a) for a in ['actor','racer']},'gridDiagnostic':{'allCandidateTerminalOutcomesIdentical':same,'alternativeBetterInAtLeastOneCell':alternative_better,'terminalRaceGridCount':len(grids)},'matching':len(paired),'pairedSwings':dict(swing),'roster':rosters,'reference':dict(ref),'descriptiveRosterMeanDeltaPP':statistics.mean(deltas) if deltas else None,'descriptiveRosterBootstrap95PP':[rankq(boot,.025),rankq(boot,.975)] if boot else None}
print(json.dumps(out,indent=2))
