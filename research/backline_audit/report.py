"""Synthetic roster-level counts and calibration; no independent battle or esports claim."""
import collections,gzip,json,math,pathlib,statistics,random
here=pathlib.Path(__file__).resolve().parent
def calc(rows):
    def rd(x):return round(x,4)
    total=len(rows);pr=[r for r in rows if r['forecast'].get('full')];complete=[r for r in pr if r['forecast']['completed'] is not None]
    def k(r,n):return r['truth'] in (r['forecast'].get(n) or [])
    def width(r,n):return len(set(r['forecast'].get(n) or []))
    def bs(r,n):
        p=r['forecast'][n];d=collections.Counter(p);return sum(v*v for v in d.values())/(len(p)**2)+1-2*d.get(r['truth'],0)/len(p)
    def avg(xs):return rd(statistics.mean(xs)) if xs else None
    t=sorted(r['forecast']['ms'] for r in rows)
    return {'n':total,'projected':len(pr),'fullCovered':sum(k(r,'full') for r in pr),'fullWidth':avg([width(r,'full') for r in pr]),'fullNLL':avg([math.log(len(r['forecast']['full'])) for r in pr if k(r,'full')]) if all(k(r,'full') for r in pr) else None,'fullBrier':avg([bs(r,'full') for r in pr]),'exactSixMatched':sum(bool(r['forecast'].get('exactSixRegistration')) for r in rows),'twoIDCovered':sum(k(r,'exemplar') for r in pr),'twoIDMeanWidth':avg([width(r,'exemplar') for r in pr]),'twoIDBrierStress':avg([bs(r,'exemplar') for r in pr]),'uniformNominalTwo':avg([min(1,2/len(r['forecast']['full'])) for r in pr]),'twoBuilt':len(complete),'twoBuiltCovered':sum(k(r,'completed') for r in complete),'twoBuiltMeanWidth':avg([width(r,'completed') for r in complete]),'medianMs':rd(statistics.median(t)) if t else None,'p95Ms':rd(t[math.ceil(.95*len(t))-1]) if t else None,'worstMs':rd(t[-1]) if t else None,'abstentions':dict(collections.Counter(r['forecast']['reason'] for r in rows if r['forecast']['reason']))}
def main():
    p=json.loads(gzip.decompress((here/'first.json.gz').read_bytes()));g=p['games'];rows=[dict(**r,roster=x['c']['roster'],method=x['c']['method']) for x in g for r in x.get('rows',[])];by=lambda key,values:{str(k):calc([r for r in rows if key(r)==k]) for k in values}
    s={'games':len(g),'gameFail':sum('failed' in x for x in g),'forced':sum(x.get('forced',0) for x in g),'summary':calc(rows),'bySeen':by(lambda r:len(r['forecast']['seen']) if r['forecast']['seen'] is not None else 'NA',[2,3,4,'NA']),'bySlots':by(lambda r:r['slots'],[1,2]),'byMethod':by(lambda r:r['method'],['random','core','public-type']),'byGroup':by(lambda r:r['roster'],range(12))}
    s['rosterUncertain']={str(k):calc([r for r in rows if r['roster']==k and r['forecast']['seen'] is not None and len(r['forecast']['seen'])<4]) for k in range(12)}
    z=[v for v in s['rosterUncertain'].values() if v['projected']]
    s['twoExemplarHiddenGroupCoverage']={'groupsWithHidden':len(z),'macroAvg':round(statistics.mean(v['twoIDCovered']/v['projected'] for v in z),4) if z else None,'minmax':[min(v['twoIDCovered']/v['projected'] for v in z),max(v['twoIDCovered']/v['projected'] for v in z)] if z else None}
    rates=[v['twoIDCovered']/v['projected'] for v in z]
    rng=random.Random(128993);boot=sorted(statistics.mean(rng.choices(rates,k=len(rates))) for _ in range(20000))
    s['twoExemplarHiddenGroupCoverage']['groupBootstrap95Descriptive']=[round(boot[499],4),round(boot[19499],4)]
    s['unknownIdentityOnly']=calc([r for r in rows if r['forecast']['seen'] is not None and len(r['forecast']['seen'])<4])
    s['unknownByMethod']={method:calc([r for r in rows if r['method']==method and r['forecast']['seen'] is not None and len(r['forecast']['seen'])<4]) for method in ('random','core','public-type')}
    (here/'summary.json').write_text(json.dumps(s,indent=2)+'\n');print(json.dumps({k:s[k] for k in ('games','gameFail','forced','summary','twoExemplarHiddenGroupCoverage')},indent=2))
if __name__=='__main__':main()
