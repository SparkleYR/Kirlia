"""Summarize only complete first-attempt paired outcomes; no games invented for missing arms."""
import collections,json,math,pathlib,random,statistics,sys
here=pathlib.Path(__file__).resolve().parent
root=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else here/'out/first-attempt'
files=[x for x in sorted(root.glob('*.json')) if x.stem.isdigit()]
rows=[json.loads(f.read_text()) for f in files]
started=list(root.glob('*.started'));r=[x for x in rows if x.get('ok')]
def pct(xs): return 100*len(xs)
def quant(xs,q):
    if not xs:return None
    x=sorted(xs);return x[max(0,math.ceil(q*len(x))-1)]
def summary(xs):
    return None if not xs else {'median':round(statistics.median(xs),3),'p95':round(quant(xs,.95),3),'max':round(max(xs),3)}
def outcome(row,order):return row['outcomes'][order]['score']
base=[outcome(x,x['anchor']) for x in r]
def arm(b):
    p=[x['previews'][str(b)] for x in r]
    new=[outcome(x,q['order']) for x,q in zip(r,p)]
    changes=[x for x,q in zip(r,p) if q['order']!=x['anchor']]
    diff=[n-m for n,m in zip(new,base)]
    groups=collections.defaultdict(list)
    pairs=collections.defaultdict(list)
    archetypes=collections.defaultdict(list)
    for x,d,q,o,old in zip(r,diff,p,new,base):
        archetypes[x['archetype']].append((o,old,q['order']!=x['anchor']))
        groups[x['team']].append(d)
        pairs[tuple(sorted([x['team'],x['opponent']]))].append(d)
    rng=random.Random(91737+b);g=list(groups.values());boot=[statistics.mean([statistics.mean(y) for y in rng.choices(g,k=len(g))]) for _ in range(10000)] if g else []
    return {'wins':sum(x==1 for x in new),'draws':sum(x==.5 for x in new),'losses':sum(x==0 for x in new),'score':sum(new),'stockScore':sum(base),'pairedDeltaPP':100*statistics.mean(diff) if diff else None,
      'changed':len(changes),'changedWinDelta':sum(diff),'positivePairs':sum(x>0 for x in diff),'negativePairs':sum(x<0 for x in diff),
      'fallbackReasons':dict(collections.Counter(q['reason'] for q in p)),'fallbackFailureMessages':dict(collections.Counter(q.get('failure','') for q in p if q.get('failure'))),
      'completeScreens':sum(q.get('screenRows') is not None and len(q.get('screenRows',{}))==5 and all(len(x)==4 for x in q['screenRows'].values()) for q in p),
      'completeConfirmations':sum(q.get('confirmRows') is not None and len(q.get('confirmRows',{}))==2 and all(len(x)==8 for x in q['confirmRows'].values()) for q in p),
      'deadlineFlags':sum(q.get('deadline',False) for q in p),'nearWatchdogFallback':sum(q['reason']=='worker-stock-fallback' and not q.get('failure') and q['decisionMs']>=b-20 for q in p),'decisionOverBudget':sum(q['decisionMs']>b for q in p),'returnOverBudget':sum(q['totalMs']>b for q in p),
      'anchorComputedMs':summary([q['initialMs'] for q in p]),'decisionMs':summary([q['decisionMs'] for q in p]),'returnMsIncludingTeardown':summary([q['totalMs'] for q in p]),
      'completedRolloutGames':sum(q['games'] for q in p),'rootNativeCommandCallsLowerBound':sum(q['calls'] for q in p),
      'focalRosterDeltasPP':{k:100*statistics.mean(v) for k,v in groups.items()},'unorderedMatchupDeltasPP':{' vs '.join(k):100*statistics.mean(v) for k,v in pairs.items()},
      'descriptiveRosterBootstrap95PP':[100*quant(boot,.025),100*quant(boot,.975)] if boot else None,
      'byOpponentArchetype':{k:{'n':len(v),'winsNew':sum(x[0]==1 for x in v),'winsStock':sum(x[1]==1 for x in v),'changed':sum(x[2] for x in v)} for k,v in archetypes.items()},
      'changedCells':[{'c':x['c'],'anchor':x['anchor'],'new':q['order'],'base':outcome(x,x['anchor']),'newScore':outcome(x,q['order'])} for x,q in zip(r,p) if q['order']!=x['anchor']]}
out={'planned':24,'started':len(started),'firstAttemptResolved':len(rows),'complete':len(r),'failures':[x for x in rows if not x.get('ok')],
     'uniqueNativeVerifiedEvaluations':sum(len(x['outcomes']) for x in r),'stock':{'wins':sum(x==1 for x in base),'draws':sum(x==.5 for x in base),'losses':sum(x==0 for x in base)},
     'arms':{str(b):arm(b) for b in [3000,18000]},'uncertaintyWarning':'Descriptive cluster resampling of focal roster, not independent event or confidence claim; the same rosters recur across both roles, six focal rosters in only three events. Same-plan arms share exact native replay, no replicated independence.'}
print(json.dumps(out,indent=2))
