"""Offline semantic checks + reproducible event-level coverage and recency audit."""
import argparse, collections, datetime, json, math, pathlib, random
HERE=pathlib.Path(__file__).resolve().parent

def report(p):
    es=p['events']; by_event={k:collections.Counter() for k in es}; by_top=collections.Counter()
    nsets=0; supported=0; total=0; per_event_sets=collections.Counter(); species=p['species']
    assert p['format']=='gen9championsvgc2026regmd'
    assert p['schema']=='kirlia.md.observed-sets.v1' and es
    assert len(es)==25 and p['asOf']=='2026-12-23'
    for eid,ev in es.items():
        assert ev['accepted']+sum(ev['excluded'].values())==ev['entries']
        assert ev['date']<=p['asOf'] and ev['sha256'] and ev['rulesSha256']
    for family,bucket in species.items():
        assert sum(s['count'] for s in bucket['sets'])==bucket['total']
        assert sum(s['topEight'] for s in bucket['sets'])==bucket['topEight']
        prev=set()
        for s in bucket['sets']:
            assert len(s['moves'])==len(set(s['moves']))==4 and s['sp'] is None
            assert s['species'] and s['ability'] and s['item'] and s['nature']
            assert sum(s['events'].values())==s['count'] and 0<=s['topEight']<=s['count']
            assert set(s['events'])<=es.keys() and all(n>0 for n in s['events'].values())
            signature=tuple([s['species'],s['item'],s['ability'],s['nature'], *s['moves']])
            assert signature not in prev;prev.add(signature);nsets+=1
            total+=s['count']
            if len(s['events'])>=2: supported+=s['count']
            for e,n in s['events'].items():
                per_event_sets[e]+=n
                if family=='garchomp':by_event[e][s['item']]+=n
            if family=='garchomp': by_top[s['item']]+=s['topEight']
    assert total==6*p['acceptedTeams'] and all(per_event_sets[e]==6*ev['accepted'] for e,ev in es.items())
    assert p['topEightTeams']==sum(ev['topEight'] for ev in es.values())
    pooled=sum(by_event.values(),collections.Counter())
    assert sum(pooled.values())==species['garchomp']['total']
    z='Garchompite Z'; dates={}; event_rows=[]; by_org=collections.defaultdict(collections.Counter)
    for e, ev in sorted(es.items(),key=lambda t:(t[1]['date'],t[0])):
        day=int(ev['date'][-2:]);week='Dec 2–8' if day<=8 else 'Dec 9–15' if day<=15 else 'Dec 16–23'
        tally=by_event[e]; n=sum(tally.values()); zi=tally[z]
        dates.setdefault(week,[]).append((zi,n))
        by_org[ev['organizer']].update(tally)
        # Descriptive sample size flag only; not confidence in an unseen opponent.
        event_rows.append(dict(id=e,date=ev['date'],sourceAgeDays=(datetime.date.fromisoformat(p['asOf'])-datetime.date.fromisoformat(ev['date'])).days,
                               garchompRegistrations=n,z=zi,share=round(zi/n,4) if n else None,
                               support='fewer than 10 Garchomp' if n<10 else '10+ Garchomp (single event)'))
    def cluster(rows):
        rng=random.Random(240122); samples=[]
        for _ in range(10000):
            take=rng.choices(rows,k=len(rows));den=sum(sum(x.values()) for x in take)
            if den: samples.append(sum(x[z] for x in take)/den)
        samples.sort()
        return [round(samples[math.floor((len(samples)-1)*q)],4) for q in [.025,.975]]
    return {'schema':'kirlia.md.prior-audit.v1','familyCount':len(species),'uniqueJointSets':nsets,
            'acceptedTeams':p['acceptedTeams'],'registeredPokemon':total,'topEightTeams':p['topEightTeams'],
            'garchompItems':dict(pooled.most_common()),'garchompItemsTopEight':dict(by_top.most_common()),
            'garchompByPeriod':{k:{'z':sum(z for z,n in v),'n':sum(n for z,n in v),'events':len(v)} for k,v in dates.items()},
            'garchompByEvent':event_rows,'resampling':{'metric':'share of observed Garchomp registrations carrying Garchompite Z; descriptive sensitivity only, not a random-sample ladder interval',
            'replicates':10000,'seed':240122,'eventClusters':len(es),'eventPercentile95':cluster(list(by_event.values())),
            'organizerClusters':len(by_org),'organizerPercentile95':cluster(list(by_org.values()))},
            'leaveOneEventOut':{'exactJointRegistrationAlsoSeenInAnotherEvent':supported,'registeredPokemon':total,
            'share':round(supported/total,4),'meaning':'Retrospective exact-build support across events; excludes SP absent from all sheets. Recurring players/teams and future dates can overlap; not prospective or win-rate validation.'}}

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--write',action='store_true');args=ap.parse_args()
    p=json.loads((HERE/'observed-sets.json').read_text());a=report(p);dest=HERE/'audit.json'
    if args.write:dest.write_text(json.dumps(a,ensure_ascii=False,indent=2)+'\n')
    elif json.loads(dest.read_text())!=a:raise ValueError('audit differs')
    print('Offline prior OK:',a['registeredPokemon'],'registrations;',a['uniqueJointSets'],'joint sets;',a['leaveOneEventOut']['share'],'cross-event exact coverage')
if __name__=='__main__': main()
