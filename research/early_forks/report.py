"""Prospective public-fork dev: opportunity is evaluator hindsight, not policy."""
import collections,json,pathlib,statistics,sys,math,random
root=pathlib.Path(sys.argv[1]); started=len(list(root.glob('*.started'))); rows=[json.loads(p.read_text()) for p in sorted(root.glob('*.json'))]
forks=[r for r in rows if r['status']=='fork']; allb=[b for r in forks for b in r['branches']]; ok=[b for b in allb if b['status']=='complete']
def q(xs,p):
 return sorted(xs)[math.ceil(len(xs)*p)-1] if xs else None
def y(b):return 1 if b['terminal']['winner']=='Practice' else 0 if b['terminal']['winner']=='Reference' else .5
profiles=collections.defaultdict(collections.Counter); rosters=collections.defaultdict(collections.Counter);refs=collections.defaultdict(collections.Counter)
opt={'eligibleFullSeedForks':0,'anchorWins':0,'bestFixedRootWins':0,'seedHindsightBestWins':0,'strictlyImprovedForks':0,'oracleSeed0Selected':0,'seed1AnchorWinsForSeed0Selected':0,'seed1SelectedWins':0,'seed1SelectedBetter':0,'seed1SelectedWorse':0}
paired={};bypublic=collections.defaultdict(list)
for r in forks:
 c=r['c']; branches=[b for b in r['branches'] if b['status']=='complete']
 ar={b['seed']:y(b) for b in branches if b['candidate']['source']=='anchor'}
 alternatives=collections.defaultdict(dict)
 for b in branches:
  k=b['candidate']['source']
  if k!='anchor':alternatives[k][b['seed']]=y(b)
 for k,alt in alternatives.items():
  for s,u in alt.items():
   if s not in ar:continue
   a=ar[s];g=profiles[k]
   for h in (g,rosters[c['id']],refs[c['ref']]):
    h['matchedCells']+=1;h['anchorWins']+=a;h['alternativeWins']+=u;h['better']+=u>a;h['worse']+=u<a
  if len(alt)==len(ar)==2:
   d=sum(alt.values())-sum(ar.values());profiles[k]['matchedTwoSeedForks']+=1;profiles[k]['twoSeedBetter']+=d>0;profiles[k]['twoSeedWorse']+=d<0
  elif len(alt)!=2:profiles[k]['incompleteTwoSeedForks']+=1
 if len(ar)!=2 or not alternatives or any(len(a)!=2 for a in alternatives.values()) or len(branches)!=len(r['branches']):continue
 keys=sorted(ar);a0,a1=keys
 opt['eligibleFullSeedForks']+=1;opt['anchorWins']+=sum(ar.values())
 best=max([sum(ar.values())]+[sum(a.values()) for a in alternatives.values()])
 opt['bestFixedRootWins']+=best;opt['strictlyImprovedForks']+=best>sum(ar.values())
 opt['seedHindsightBestWins']+=sum(max([ar[s]]+[a[s] for a in alternatives.values()]) for s in keys)
 # Diagnostic selection by one actual seed: private outcomes ONLY in evaluator,
 # transfer to independent seed; not a deployable public policy.
 best_name=max(sorted(alternatives),key=lambda k:(alternatives[k][a0],k))
 alt=alternatives[best_name]
 if alt[a0]>ar[a0]:
  opt['oracleSeed0Selected']+=1;opt['seed1AnchorWinsForSeed0Selected']+=ar[a1];opt['seed1SelectedWins']+=alt[a1];opt['seed1SelectedBetter']+=alt[a1]>ar[a1];opt['seed1SelectedWorse']+=alt[a1]<ar[a1]
 candidate_cmd={x['source']:x['cmd'] for x in r['fork']['nomination']['accepted']}
 paired[(c['r'],c['variant'],c['ref'],c['seat'])]={'public':r['fork']['nomination']['publicKey'],'anchor':ar,'alternatives':alternatives,'candidates':candidate_cmd,'root':r['fork']['cmds'][c['seat']]}
 bypublic[r['fork']['nomination']['publicKey']].append((c,paired[(c['r'],c['variant'],c['ref'],c['seat'])]))
transfer={}
for contrast in ['hidden-build','opposing-policy']:
 stats=collections.Counter()
 for key,a in paired.items():
  r,v,ref,seat=key
  if contrast=='hidden-build':
   if v!=0:continue
   b=paired.get((r,1,ref,seat))
  else:
   if ref!='actor':continue
   b=paired.get((r,v,'independent',seat))
  if not b:continue
  stats['pairedForkGroups']+=1
  if a['public']!=b['public'] or a['root']!=b['root']:continue
  stats['identicalPublicAnchorContexts']+=1
  if a['candidates']!=b['candidates']:stats['differentNominationsAtIdenticalContext']+=1;continue
  stats['identicalNominations']+=1
  keys=sorted(a['anchor']);u,k=keys
  for src,ax in a['alternatives'].items():
   bx=b['alternatives'][src];aa=sum(ax.values())-sum(a['anchor'].values());bb=sum(bx.values())-sum(b['anchor'].values())
   stats['contrasts']+=1
   if aa>0:stats['winsInA']+=1;stats['stillPositiveInB']+=bb>0;stats['reversesInB']+=bb<0
   if aa*bb<0:stats['oppositeSigns']+=1
   if ax[u]>a['anchor'][u]:
    stats['seed0PositiveA']+=1;stats['seed1AnchorB']+=b['anchor'][k];stats['seed1AlternativeB']+=bx[k]
 transfer[contrast]=dict(stats)
prefix=[x for r in rows for x in r.get('nominationAttempts',[])];decl=[d for r in rows for d in r.get('prefixDecisions',[])];cont=[d for b in ok for d in b['decisions']];dec=decl+cont
lat=[d['elapsed'] for d in prefix];nom_ok=[d for d in prefix if d['accepted']]
def decstats(d):
 return {'decisions':len(d),'fallbacks':sum(x['fallback'] for x in d),'late':sum(x['late'] for x in d),'native_calls':sum(x['native'] for x in d),'lowerBounds':sum(bool(x.get('lower_bound')) for x in d),'median_ms':q([x['elapsed'] for x in d],.5),'p95_ms':q([x['elapsed'] for x in d],.95)}
# Macro roster contrast, descriptive bootstrap only (4 synthetic groups).
delta=[100*(g['alternativeWins']-g['anchorWins'])/g['matchedCells'] for g in rosters.values() if g['matchedCells']]
rng=random.Random(9283);draw=sorted(statistics.mean(rng.choices(delta,k=len(delta))) for _ in range(10000)) if delta else []
summary={'status':'complete' if started==len(rows)==32 else 'incomplete','baseAttempts':32,'started':started,'written':len(rows),'selectedForks':len(forks),'noFork':sum(r['status']=='no-fork' for r in rows),'failedBaseAttempts':[{ 'c':r['c'],'reason':r.get('reason')} for r in rows if r['status']=='failed'],
 'forkTurns':dict(collections.Counter(str(r['fork']['turn']) for r in forks)),'branchAttempts':len(allb),'branchesReplayVerified':len(ok),'failedBranches':[{ 'candidate':b['candidate'],'seed':b['seed'],'reason':b.get('reason')} for b in allb if b['status']!='complete'],
 'candidateProfiles':{k:dict(v) for k,v in profiles.items()},'rosterComparisons':{k:dict(v) for k,v in rosters.items()},'referenceComparisons':{k:dict(v) for k,v in refs.items()},
 'oracleOpportunity':opt,'transfer':transfer,'descriptivePooledRosterAverageDeltaPP':statistics.mean(delta) if delta else None,'descriptiveRosterBootstrap95PP':[q(draw,.025),q(draw,.975)] if draw else None,
 'nomination':{'attempts':len(prefix),'accepted':len(nom_ok),'reasons':dict(collections.Counter(d['reason'] for d in prefix)),'median_ms':q(lat,.5),'p95_ms':q(lat,.95),'max_ms':max(lat,default=None),'native_calls':sum(d['native'] for d in prefix),'acceptedDamageWorlds':sum(d['nomination']['worlds'] for d in nom_ok),'acceptedSpeedProjections':sum(d['nomination']['speedProjected'] for d in nom_ok),'acceptedCandidateCount':sum(len(d['accepted']) for d in nom_ok),'clockTimeouts':sum(bool(d.get('clock_timeout')) for d in prefix)},
 'prefixPolicy':decstats(decl),'continuationFocalPolicy':decstats([d for d in cont if d['focal']]),'continuationReferencePolicy':decstats([d for d in cont if not d['focal']])}
print(json.dumps(summary,indent=2))
