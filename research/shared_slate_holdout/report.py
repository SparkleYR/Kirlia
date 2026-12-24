"""Report first attempts, not independent decision-level pseudoreplication."""
import json, math, random, statistics as st, sys, pathlib, itertools, gzip, collections
def mean(x): return st.mean(x) if x else None
def quant(x,p):
    if not x:return None
    return sorted(x)[max(0,math.ceil(p*len(x))-1)]
def per(rows):
    ok=[r for r in rows if r['status']=='complete']; ds=[d for r in ok for d in r['decisions'] if d['focal']]
    opp=[d for r in ok for d in r['decisions'] if not d['focal']]
    learning=[d['readout'] for d in ds if d['readout']]
    out={'attempted':len(rows),'complete':len(ok),'failed':len(rows)-len(ok),'W':sum(r['terminal']['winner']=='Practice' for r in ok),'D':sum(r['terminal']['winner']=='draw' for r in ok),'L':sum(r['terminal']['winner']=='Reference' for r in ok),'decisions':len(ds),'fallback':sum(d['generic_fallback'] for d in ds),'raw_deadline_breaches':sum(d['deadline_breach'] for d in ds),'actor_policy_expired':sum(d['expired'] for d in ds),'reported_focal_native_choose':sum(d['reported_native_choose'] for d in ds),'reported_focal_choose_censored':sum(d['count_lower_bound'] for d in ds),'reference_fallback':sum(d['generic_fallback'] for d in opp),'reference_decisions':len(opp),'readouts':len(learning),'overrides':sum(z['changed'] for z in learning),'unavailable_readouts':sum(z['unsupported'] for z in learning),'tardy_readouts':sum(z['tardy'] for z in learning),'first_turn_changed':sum(d['actor']!=d['cmd'] and d['turn']==1 for d in ds),'cpu_s_per_game':mean([r['cpu_ms']/1000 for r in ok])}
    for k,v in [('first_computed',[d['actor_first_ms'] for d in ds if d['actor_first_ms'] is not None]),('final_raw',[d['raw_ms'] for d in ds]),('learner',[z['ms'] for z in learning]),('setup',[r['setup_ms'] for r in ok])]:
        for n in (50,95):out[f'{k}_p{n}_ms']=quant(v,n/100)
    out['score_fraction']=(out['W']+out['D']/2)/len(ok) if ok else None
    return out
def mechanisms(t):
    # Exposure in six, not necessarily the four brought or a move used.
    moves={mv for m in t for mv in m['moves']};abilities={m['ability'] for m in t};items={m['item'] for m in t}
    return {n for n,flag in {
        'Tailwind registered':'Tailwind' in moves,'Trick Room registered':'Trick Room' in moves,
        'Rain setter registered':'Drizzle' in abilities or 'Rain Dance' in moves,
        'Sun setter or Mega-Y registered':'Drought' in abilities or 'Sunny Day' in moves or 'Charizardite Y' in items,
        'Snow setter or Mega Froslass registered':'Snow Warning' in abilities or 'Snowscape' in moves or 'Froslassite' in items,
        'Aurora Veil registered':'Aurora Veil' in moves,'Both screens registered':{'Reflect','Light Screen'}<=moves,
        'Commander registered':'Commander' in abilities and any(m['species']=='Dondozo' for m in t),
    }.items() if flag}
def cluster(vals):
    if not vals:return None
    R=random.Random(410311);v=list(vals);b=[mean(R.choices(v,k=len(v))) for _ in range(20000)]
    return {'clusters':len(v),'mean_pp':mean(v)*100,'interval95_pp':[100*quant(b,.025),100*quant(b,.975)],'leave_one_out_pp':[100*min((sum(v)-x)/(len(v)-1) for x in v),100*max((sum(v)-x)/(len(v)-1) for x in v)] if len(v)>1 else None,'twosided_exact_signflip':sum(abs(sum(s*x for s,x in zip(c,v)))>=abs(sum(v))-1e-10 for c in itertools.product([-1,1],repeat=len(v)))/2**len(v)}
def report(rows,man,lock):
    c=lambda r:r['c']; S=lambda r:1 if r['terminal']['winner']=='Practice' else 0 if r['terminal']['winner']=='Reference' else .5
    arms={a:per([r for r in rows if c(r)['arm']==a]) for a in ['actor','student']}
    col=collections.defaultdict(dict)
    for r in rows:
        k=c(r); key=(k['r'],k['ref'],k['seat'],k['seed']);assert k['arm'] not in col[key];col[key][k['arm']]=r
    assert all(set(g)==set(arms) for g in col.values())
    metric=lambda vals:{a:per([r for r in vals if c(r)['arm']==a]) for a in arms}
    win_deltas=collections.defaultdict(list);paired=[];same_trace=0
    for k,g in col.items():
        if all(r['status']=='complete' for r in g.values()):
            d=S(g['student'])-S(g['actor']);win_deltas[k[0]].append(d); paired.append(d);same_trace+=g['actor']['terminal']['sha']==g['student']['terminal']['sha']
    rr=[mean(win_deltas[i]) for i in sorted(win_deltas)]
    by_org=collections.defaultdict(list)
    for i in sorted(win_deltas):by_org[man['rosters'][i]['organizer']].append(mean(win_deltas[i]))
    ci=cluster(rr);prereg=lock['calibration_gate'] and len(paired)==len(col) and ci['mean_pp']>=5 and ci['interval95_pp'][0]>0
    for k in ('fallback','raw_deadline_breaches'):
        prereg=prereg and arms['student'][k]/max(1,arms['student']['decisions'])-arms['actor'][k]/max(1,arms['actor']['decisions'])<=.01
    prereg=bool(prereg and arms['student']['final_raw_p95_ms']-arms['actor']['final_raw_p95_ms']<=250)
    def summaries(keys,p):
        return {str(k):metric([r for r in rows if p(r,k)]) for k in keys}
    miss=len(col)-len(paired)
    return {'lock':{'calibration_gate':lock['calibration_gate'],'diagnostic':lock['diagnostic'],'model_sha256':lock['model_sha256'],'margin':lock['margin']},'arms':arms,'paired':{'intended':len(col),'complete':len(paired),'improved':sum(d>0 for d in paired),'worsened':sum(d<0 for d in paired),'same':sum(d==0 for d in paired),'same_public_transcript':same_trace,'complete_campaign_delta_bounds_pp':[(sum(paired)-miss)*100/len(col),(sum(paired)+miss)*100/len(col)]},'equal_roster_delta':ci,'equal_organizer_delta':cluster([mean(v) for v in by_org.values()]),'by_registration':summaries([r['id'] for r in man['rosters']],lambda r,k:c(r)['id']==k),'by_overlapping_tag':summaries(sorted({t for x in man['rosters'] for t in x['tags']}),lambda r,k:k in man['rosters'][c(r)['r']]['tags']),'by_registered_mechanism':summaries(sorted({t for x in man['rosters'] for t in mechanisms(x['team'])}),lambda r,k:k in mechanisms(man['rosters'][c(r)['r']]['team'])),'by_reference':summaries(['actor','independent'],lambda r,k:c(r)['ref']==k),'by_seat':summaries([0,1],lambda r,k:c(r)['seat']==k),'by_seed':summaries(sorted({c(r)['seed'] for r in rows}),lambda r,k:c(r)['seed']==k),'promotion_gate':prereg,'failed_cells':[{'c':c(r),'reason':r['reason']} for r in rows if r['status']!='complete']}
if __name__=='__main__':
    p,m,s,o=sys.argv[1:];rows=json.load(gzip.open(p)) if p.endswith('.gz') else [json.load(open(f)) for f in sorted(pathlib.Path(p).glob('[0-9][0-9][0-9].json'))];json.dump(report(rows,json.load(open(m)),json.load(open(s))),open(o,'x'),indent=2)
