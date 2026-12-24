"""Separate observed hindsight versus executable policy; incomplete branches explicit."""
import collections,gzip,json,pathlib,statistics,sys
P=pathlib.Path(__file__).resolve().parent
rows=[]
for x in sys.argv[1:] or [str(P/'envelope-0.json.gz')]:rows.extend(json.loads(gzip.decompress(pathlib.Path(x).read_bytes()))['rows'])
ok=[r for r in rows if all('result' in a and a['result']['terminal'] is not None for a in r['arms'])]
def score(r,o=None):
    if o is None:return r['arms'][0]['result']['terminal']
    return next(x['result']['terminal'] for x in r['arms'] if x['order']==o)
def sample_stats(xs):
    good=[r for r in xs if max(a['result']['terminal'] for a in r['arms'])>score(r)]
    bad=[r for r in xs if all(a['result']['terminal']<1 for a in r['arms'])]
    return {'conditions':len(xs),'stock':sum(score(r) for r in xs),'oracleCellUpper':sum(max(a['result']['terminal'] for a in r['arms']) for r in xs),'stockLostButCandidateWon':sum(score(r)==0 and any(a['result']['terminal']==1 for a in r['arms']) for r in xs),'stockLostAndAllLost':sum(score(r)==0 and all(a['result']['terminal']==0 for a in r['arms']) for r in xs),'noWinInAnyCandidate':len(bad),'positiveCellOpportunity':len(good),'stockWonButSomeCandidateLost':sum(score(r)==1 and any(a['result']['terminal']==0 for a in r['arms']) for r in xs)}
groups=[]
for i in [0,1]:
 for v in [0,2]:
    xx=[r for r in ok if r['c']['i']==i and r['c']['v']==v];allrows=[r for r in rows if r['c']['i']==i and r['c']['v']==v]
    if not xx:continue
    plans=[x['order'] for x in xx[0]['arms']];assert all([a['order'] for a in r['arms']]==plans for r in xx)
    sums={p:sum(score(r,p) for r in xx) for p in plans};best=max(plans,key=lambda p:(sums[p],p==plans[0],-plans.index(p)))
    strata={p:[sum(score(r,p)-score(r) for r in xx if r['c']['bring']==b) for b in range(3)] for p in plans}
    fit=[r for r in xx if r['c']['seed']==7643 and r['c']['bring']==0];check=[r for r in xx if r['c']['seed']==50233 and r['c']['bring']!=0]
    sums_fit={p:sum(score(r,p) for r in fit) for p in plans};f=max(plans,key=lambda p:(sums_fit[p],p==plans[0],-plans.index(p)))
    groups.append({'i':i,'v':v,'plannedConditions':len(allrows),**sample_stats(xx),'plans':plans,'scores':sums,'oneCoherentHindsightOrder':best,'oneCoherentHindsightScore':sums[best],'byBringPairedDelta':strata,'maxCoherentNoLosingBring':max([sums[p] for p in plans if min(strata[p])>=0]),'singleBringFitOrder':f,'fitCount':len(fit),'fitStock':sums_fit[plans[0]],'fitSelected':sums_fit[f],'transferCount':len(check),'transferStock':sum(score(r) for r in check),'transferSelected':sum(score(r,f) for r in check)})
out={'plannedContexts':len(rows),'completedAllFiveContexts':len(ok),'rawAttemptedNativeGames':sum(len(r['arms']) for r in rows),'rawCompleteNativeGames':sum('result'in x and x['result']['terminal'] is not None for r in rows for x in r['arms']),'failures':dict(collections.Counter(a['failed'].splitlines()[0] for r in rows for a in r['arms'] if 'failed' in a)),'visibleRestrictiveRejects':sum(a.get('result',{}).get('rejected',0) for r in rows for a in r['arms']),**sample_stats(ok),'oneCoherentHindsightUpper':sum(g['oneCoherentHindsightScore'] for g in groups),'oneCoherentHindsightNoBringLossUpper':sum(g['maxCoherentNoLosingBring'] for g in groups),'fitStock':sum(g['fitStock'] for g in groups),'fitSelected':sum(g['fitSelected'] for g in groups),'fitCount':sum(g['fitCount'] for g in groups),'fitSelectionChanged':sum(g['singleBringFitOrder']!=g['plans'][0] for g in groups),'transferStock':sum(g['transferStock'] for g in groups),'transferSelected':sum(g['transferSelected'] for g in groups),'transferCount':sum(g['transferCount'] for g in groups),'byOpposingBring':{str(b):sample_stats([r for r in ok if r['c']['bring']==b]) for b in range(3)},'byRosterOwnVariant':groups}
(P/'envelope-summary.json').write_text(json.dumps(out,indent=2)+'\n')
print(json.dumps({k:v for k,v in out.items() if k!='byRosterOwnVariant'},indent=2))
