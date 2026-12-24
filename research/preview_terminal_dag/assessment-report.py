import gzip,json,statistics,random,collections,sys,pathlib,math
P=pathlib.Path(__file__).resolve().parent
plan=json.loads((P/'plans-0.json').read_text())['rows'];rows=[]
for f in sys.argv[1:] or [str(P/'assessment-0.json.gz'),str(P/'assessment-1.json.gz')]:rows.extend(json.loads(gzip.decompress(pathlib.Path(f).read_bytes()))['rows'])
arms=['stock','3s','18s']
def result(r,a):return next(x for x in r['results'] if x['order']==r['choices'][a]).get('result',{}).get('terminal')
assert len(rows)==384 and len({(r['plan']['index'],r['h']['w'],r['h']['bring'],r['h']['seed'],r['h']['seat']) for r in rows})==384
def sample(rs):
    out={}
    for a in arms:
        x=[result(r,a) for r in rs]
        paired=[(result(r,'stock'),result(r,a)) for r in rs if result(r,'stock') is not None and result(r,a) is not None]
        out[a]={'planned':len(x),'completed':sum(v is not None for v in x),'wins':sum(v==1 for v in x),'losses':sum(v==0 for v in x),'draws':sum(v==.5 for v in x),'changedRawPreview':sum(r['choices'][a]!=r['choices']['stock'] for r in rs),'paired':len(paired),'pairedGain':sum(b-a for a,b in paired),'pairedBetter':sum(b>a for a,b in paired),'pairedWorse':sum(b<a for a,b in paired)}
    return out
groups={str(i):sample([r for r in rows if r['plan']['c']['i']==i]) for i in range(4)}
rng=random.Random(18779)
unc={}
for a in ('3s','18s'):
    x=[v[a]['pairedGain']/v[a]['paired'] for v in groups.values() if v[a]['paired']]
    b=sorted(statistics.mean(rng.choices(x,k=len(x))) for _ in range(20000))
    unc[a]={'macroPairedGain':statistics.mean(x),'descriptiveGroupBootstrap95':[b[499],b[19499]],'groups':len(x),'range':[min(x),max(x)]}
def timing(v):
    v=sorted(v);return {'p50':statistics.median(v),'p95':v[math.ceil(.95*len(v))-1]}
metrics={}
for k in ('3000','18000'):
    rr=[r['rec'][k] for r in plan];metrics[k]={'publicRoots':len(rr),'complete':sum(r['complete'] for r in rr),'changed':sum(r['changed'] for r in rr),'allSupportedIdentities':sum(r['stats']['allRepresented'] for r in rr if r.get('stats')),'visitedIdentities':sum(len(r['stats']['identityVisited']) for r in rr if r.get('stats')),'native':sum(r['nodes'] for r in rr),'maxNative':max(r['nodes'] for r in rr),'timeout':sum(r['parentTimeout'] for r in rr),'overBudget':sum(r['finalMs']>=int(k) for r in rr),'firstMs':timing([r['firstMs'] for r in rr]),'finalMs':timing([r['finalMs'] for r in rr]),'reasons':dict(collections.Counter(r.get('reason') for r in rr)),'dagRepeats':sum(r['stats']['dag']['repeated'] for r in rr if r.get('stats')),'dagConflicts':sum(r['stats']['dag']['conflicts'] for r in rr if r.get('stats'))}
z={'plannedContexts':len(rows),'uniqueGames':sum(len(r['results']) for r in rows),'completeGames':sum('result' in x and x['result'].get('terminal') is not None for r in rows for x in r['results']),'failedGames':dict(collections.Counter(x['failed'].splitlines()[0] for r in rows for x in r['results'] if 'failed' in x)),'nativeRestrictiveRetries':sum(x.get('result',{}).get('rejected',0) for r in rows for x in r['results']),'actualDagConflict':sum(x.get('dag',{}).get('conflicts',0) for r in rows for x in r['results']),'summary':sample(rows),'byBring':{str(i):sample([r for r in rows if r['h']['bring']==i]) for i in range(3)},'bySeedStyle':{str(i):sample([r for r in rows if r['h']['seed']==i]) for i in range(2)},'byGroup':groups,'groupUncertainty':unc,'timing':metrics}
(P/'assessment-summary.json').write_text(json.dumps(z,indent=2)+'\n')
print(json.dumps({k:z[k] for k in ('plannedContexts','uniqueGames','completeGames','failedGames','summary','groupUncertainty','timing')},indent=2))
