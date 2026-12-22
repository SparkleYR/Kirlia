"""Offline 2×2 strategy study reporter (stdlib only; no simulator or roster reads).

All registered blocks and incomplete trials remain in denominator accounting.
Effects use all four conditions at every registered seed and both seats per
roster, never treat correlated battles as independent uncertainty units.
"""
from collections import Counter, defaultdict
import argparse
import hashlib
import json
import math
from pathlib import Path
import random
import re
from statistics import mean

PROTOCOL = 'offline-strategy-factorial-v1'
ARMS = ('reference', 'worlds-only', 'preview-only', 'both')
CONTRASTS = {
    'worlds_vs_reference': (-1,1,0,0),
    'preview_vs_reference': (-1,0,1,0),
    'worlds_given_preview': (0,0,-1,1),
    'preview_given_worlds': (0,-1,0,1),
    'worlds_marginal': (-.5,.5,-.5,.5),
    'preview_marginal': (-.5,-.5,.5,.5),
    'interaction': (1,-1,-1,1),
    'both_vs_reference': (-1,0,0,1),
}
HEX = re.compile(r'[a-f0-9]{64}')
SEATS = (1,2)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def digest(x, label):
    if not isinstance(x, str) or not HEX.fullmatch(x):
        raise ValueError('Invalid SHA-256: '+label)
    return x


def optional_digest(x, label):
    return None if x is None else digest(x,label)


def ms(x, label):
    if x is None:
        return None
    if isinstance(x,bool) or not isinstance(x,(float,int)) or not math.isfinite(x) or x<0:
        raise ValueError('Invalid timing: '+label)
    return x


def quantile(values,q):
    if not values:
        return None
    ordered=sorted(values)
    i=(len(ordered)-1)*q; lo=int(i)
    return round(ordered[lo]+(ordered[min(lo+1,len(ordered)-1)]-ordered[lo])*(i-lo),3)


def timing(values):
    known=[v for v in values if v is not None]
    return dict(known=len(known),missing=len(values)-len(known),
                median_ms=quantile(known,.5),p95_ms=quantile(known,.95),
                max_ms=max(known,default=None))


def effect(deltas):
    # Fixed resampling seed, roster clusters equally weighted. With only six
    # roster constructions the empirical interval is descriptive, not proof.
    v=list(deltas.values()); n=len(v)
    out=dict(rosters=n,roster_deltas=deltas,mean=mean(v) if v else None,
             roster_bootstrap95=None,exact_two_sided_sign_p=None,
             leave_one_roster_out_range=None,
             positive=sum(d>0 for d in v),negative=sum(d<0 for d in v),ties=sum(d==0 for d in v))
    if n>1:
        loo=[mean(v[:i]+v[i+1:]) for i in range(n)]
        out['leave_one_roster_out_range']=[min(loo),max(loo)]
    if n>=6:
        rng=random.Random(52997)
        samples=[mean(rng.choices(v,k=n)) for _ in range(10000)]
        out['roster_bootstrap95']=[quantile(samples,.025),quantile(samples,.975)]
        p,m=out['positive'],out['negative']
        if p+m:
            out['exact_two_sided_sign_p']=min(1,2*sum(math.comb(p+m,j)
                for j in range(min(p,m)+1))/2**(p+m))
    return out


def contract_spec(c):
    if c.get('protocol')!=PROTOCOL or c.get('opponent')!='defensive':
        raise ValueError('Wrong preregistered protocol or opponent')
    if c.get('seed')!=52997 or c.get('seats')!=list(SEATS):
        raise ValueError('Wrong registered seed/seat schedule')
    if c.get('action_deadline_ms')!=5000 or c.get('preview_deadline_ms')!=5000 or c.get('budget')!=8192:
        raise ValueError('Wrong registered timing or expansion cap')
    if set(c.get('arms',[]))!=set(ARMS) or len(c['arms'])!=4:
        raise ValueError('Wrong registered arms')
    names=[]; signatures={}; arches={}
    for r in c.get('rosters',[]):
        if isinstance(r,str):
            name=r
        else:
            name=r['id']; arches[name]=r.get('archetype')
            d=r.get('roster_signature_sha256')
            if d is not None:signatures[name]=digest(d,'roster signature')
        if not isinstance(name,str) or not name or name in names:
            raise ValueError('Duplicate/empty registered roster ID')
        names.append(name)
    if len(names)!=6:
        raise ValueError('Expected six preregistered roster constructions')
    if len(set(signatures.values()))!=len(signatures):
        raise ValueError('Duplicate registered roster signatures')
    return names,arches,signatures


def key(r):
    return r['roster_id'],r['seed'],r['seat'],r['arm']


def validate_row(r,c,contract_hash,rosters,arches):
    if (r.get('protocol'),r.get('contract_sha256'),r.get('opponent'))!=(PROTOCOL,contract_hash,c['opponent']):
        raise ValueError('Game identity does not match frozen protocol')
    if (r.get('roster_id') not in rosters or r.get('roster',r['roster_id'])!=r['roster_id']
        or type(r.get('seed')) is not int or r['seed']!=c['seed']
        or type(r.get('seat')) is not int or r['seat'] not in c['seats'] or r.get('arm') not in ARMS):
        raise ValueError('Outside registered schedule or conflicting alias')
    if arches.get(r['roster_id']) not in (None,r.get('archetype')):
        raise ValueError('Wrong roster archetype')
    for field,expected in [('action_deadline_ms',5000),('preview_deadline_ms',5000),('budget',8192)]:
        if field in r and r[field]!=expected:
            raise ValueError('Game used a different '+field)
    for field in ('base','panel_sha256','manifest_sha256','model_id','simulator_revision','engine_hash'):
        if field in c and r.get(field)!=c[field]:
            raise ValueError('Game identity differs at '+field)
    if 'sources' in c and r.get('source_hashes')!=c['sources']:
        raise ValueError('Game source hashes differ from contract')
    if r.get('split','holdout')!='holdout':
        raise ValueError('Development record in held-out study')
    if 'score' not in r or type(r.get('censored')) is not bool:
        raise ValueError('Missing score/censor status')
    score=r['score']; status=r.get('status')
    if status=='complete':
        if isinstance(score,bool) or score not in (0,.5,1) or r.get('error') or r['censored']:
            raise ValueError('Invalid complete game')
    elif status=='censored':
        if score is not None or not r['censored'] or r.get('error'):
            raise ValueError('Invalid censored game')
    elif status=='error':
        if score is not None or not r.get('error'):
            raise ValueError('Invalid failed game')
    else:
        raise ValueError('Missing terminal/explicit incomplete status')
    for phase,events in [('preview',[r['preview']] if r.get('preview') is not None else []),
                         ('actions',r.get('decisions',[]))]:
        if not isinstance(events,list) or any(not isinstance(d,dict) for d in events):
            raise ValueError('Invalid '+phase+' telemetry')
        for d in events:
            if 'deadline_ms' in d and d['deadline_ms']!=5000:
                raise ValueError('Different decision deadline')
            n=d.get('nodes')
            if n is not None and (type(n) is not int or not 0<=n<=8192):
                raise ValueError('Invalid/excessive action expansion count')
            if phase=='preview':
                ms(d.get('latency_ms'),'preview latency')
                optional_digest(d.get('context_sha256',d.get('preview_context_sha256')),'preview input')
            else:
                ms(d.get('total_ms'),'action latency')
                ms(d.get('first_valid_ms'),'first valid action')
                optional_digest(d.get('world_context_sha256'),'world context')
                optional_digest(d.get('world_variant_sha256'),'world variant')
    ids=[d['decision_id'] for d in r.get('decisions',[]) if d.get('decision_id') is not None]
    if len(ids)!=len(set(ids)):
        raise ValueError('Duplicate action opportunity in a game')


def event_summary(events,phase):
    counts=Counter(); lat=[]; first=[]; nodes=[]; cleanup=[]; wall=[]
    for d in events:
        if d is None:
            counts['unreported']+=1;lat.append(None)
            continue
        elapsed=ms(d.get('latency_ms' if phase=='preview' else 'total_ms'),phase)
        lat.append(elapsed)
        cleanup_value=d.get('cleanup_ms') if phase=='preview' else (
            sum(d.get(k) or 0 for k in ('forecast_cleanup_ms','policy_cleanup_ms'))
            if any(d.get(k) is not None for k in ('forecast_cleanup_ms','policy_cleanup_ms')) else None)
        cleanup.append(ms(cleanup_value,'cleanup'))
        wall.append(elapsed+cleanup_value if elapsed is not None and cleanup_value is not None else None)
        if phase=='actions':
            first.append(ms(d.get('first_valid_ms'),'first valid'))
            counts['first_valid_by_deadline']+=bool(first[-1] is not None and first[-1]<=5000)
        fallback=bool(d.get('fallback') or d.get('fallback_policy'))
        counts['fallback']+=fallback
        counts['fallback_by_deadline']+=bool(fallback and elapsed is not None and elapsed<=5000)
        counts['clock_expired']+=bool(d.get('clock_expired'))
        counts['reported_late_candidates']+=int(d.get('late') or 0)
        counts['reported_error']+=bool(d.get('error'))
        if d.get('nodes') is not None:nodes.append(d['nodes'])
        # These are end-to-end elapsed bounds, not acceptance of a candidate;
        # a timely incumbent with slow cleanup is counted over deadline.
        if elapsed is None:
            counts['unreported']+=1
        elif elapsed>5000 or d.get('returned_after_deadline') or d.get('status')=='late':
            counts['over_deadline']+=1
        elif d.get('status') in ('missing','error','missed') or d.get('delivered') is False:
            counts['explicit_missed']+=1
        elif fallback:
            counts['on_time_fallback']+=1
        elif phase=='preview' and len(d.get('selected_four') or [])==4:
            counts['on_time_selection']+=1
        elif phase=='actions' and (d.get('delivered') is True or d.get('accepted') or d.get('first_valid_ms') is not None):
            counts['on_time_selection']+=1
        else:
            counts['timing_known_delivery_unverified']+=1
    return dict(opportunities=len(events),counts=dict(counts),elapsed=timing(lat),
                first_valid=timing(first) if phase=='actions' else None,cleanup=timing(cleanup),decision_plus_cleanup=timing(wall),
                node_samples=len(nodes),max_nodes=max(nodes,default=None))


def preview_context(p):
    return p.get('context_sha256',p.get('preview_context_sha256'))


def ordered_four(p):
    four=p.get('selected_four')
    if not isinstance(four,list) or len(four)!=4 or not all(isinstance(s,str) and s for s in four) or len(set(four))!=4:
        return None
    # selected_four is already ordered; order/lead fields further distinguish
    # any representation which stores base four separately from deployment.
    lead=p.get('selected_lead')
    if isinstance(lead,list):lead=tuple(lead)
    return tuple(four),str(p.get('order','')),lead


def variants(row):
    contexts=defaultdict(list)
    for d in row.get('decisions',[]):
        context=d.get('world_context_sha256')
        if context is not None:contexts[context].append(d.get('world_variant_sha256'))
    return contexts


def exposure(a,b,phase):
    # Compare like input contexts only. A diverging game trajectory cannot
    # establish a same-input no-op, and repeated contexts are not matched by
    # opportunistically picking a favorable occurrence.
    if phase=='preview':
        x,y=a.get('preview') or {},b.get('preview') or {}
        hx,hy=preview_context(x),preview_context(y)
        if not hx or not hy:return Counter(missing_context=1)
        if hx!=hy:return Counter(unmatched_context=1)
        u,v=ordered_four(x),ordered_four(y)
        if u is None or v is None:return Counter(missing_variant=1)
        return Counter({'changed' if u!=v else 'same':1})
    x,y=variants(a),variants(b)
    out=Counter(
        missing_context=sum(d.get('world_context_sha256') is None for r in (a,b) for d in r.get('decisions',[])),
        unmatched_context=sum(len(x[h]) for h in x.keys()-y.keys())+sum(len(y[h]) for h in y.keys()-x.keys()))
    for h in x.keys()&y.keys():
        if len(x[h])!=1 or len(y[h])!=1:
            out['ambiguous_repeated_context']+=len(x[h])+len(y[h])
        elif x[h][0] is None or y[h][0] is None:out['missing_variant']+=1
        else:out['changed' if x[h][0]!=y[h][0] else 'same']+=1
    return out


def report(c,contract_hash,rows):
    names,arches,signatures=contract_spec(c)
    digest(contract_hash,'contract')
    table={}; observed_signatures={}
    for r in rows:
        validate_row(r,c,contract_hash,names,arches)
        k=key(r)
        if k in table:raise ValueError('Duplicate scheduled game identity')
        if signatures.get(k[0]) and r.get('roster_signature_sha256',signatures[k[0]])!=signatures[k[0]]:
            raise ValueError('Roster signature differs from declaration')
        sig=optional_digest(r.get('roster_signature_sha256'),'game roster signature')
        if sig is not None:
            prior=observed_signatures.setdefault(k[0],sig)
            if prior!=sig:raise ValueError('Same roster ID has inconsistent signatures')
        table[k]=r
    if len(set(observed_signatures.values()))!=len(observed_signatures):
        raise ValueError('Different roster IDs share an observed roster signature')
    def get(n,s,seat,arm):return table.get((n,s,seat,arm))
    def score(row):
        return row['score'] if row is not None and row['status']=='complete' else None
    allblocks=[(n,c['seed'],seat) for n in names for seat in c['seats']]
    complete=[b for b in allblocks if all(score(get(*b,a)) is not None for a in ARMS)]
    paired_rosters=[n for n in names if all(b in complete for b in allblocks if b[0]==n)]
    report=dict(protocol=PROTOCOL,contract_sha256=contract_hash,
        scheduled_games=len(allblocks)*len(ARMS),recorded_games=len(table),
        full_factorial_seat_blocks=len(complete),complete_rosters=paired_rosters,
        by_arm={},per_roster={},contrasts={},exposure={},scope=(
        'Synthetic fixed-defender outcomes; one seed and both seats per roster. '
        'Point estimates use complete roster blocks; worst-case bounds include every registered game. '
        'Intervals and sign tests are descriptive, multiple contrasts are not confirmatory, '
        'and no outcome alone authorizes promotion without independent replication.'))
    def outcomes(rr):
        sc=[score(r) for r in rr]
        done=[v for v in sc if v is not None]; n=len(rr)
        return dict(scheduled=n,recorded=sum(r is not None for r in rr),
            completed=len(done),wins=done.count(1),draws=done.count(.5),losses=done.count(0),
            censored=sum(r is not None and r['status']=='censored' for r in rr),
            error=sum(r is not None and r['status']=='error' for r in rr),
            missing=sum(r is None for r in rr),completed_mean=mean(done) if done else None,
            all_schedule_score_bounds=[sum(done)/n,(sum(done)+n-len(done))/n],
            fallback_games=sum(r is not None and (bool((r.get('preview') or {}).get('fallback'))
                or any(d.get('fallback') or d.get('fallback_policy') for d in r.get('decisions',[]))) for r in rr))
    for arm in ARMS:
        rr=[get(*b,arm) for b in allblocks]
        ar=outcomes(rr)
        ar['preview']=event_summary([r.get('preview') if r is not None else None for r in rr],'preview')
        actions=[d for r in rr if r is not None for d in r.get('decisions',[])]
        ar['actions']=event_summary(actions,'actions')
        ar['world_selection_status']=dict(Counter(d.get('risk_world_status') or 'unreported' for d in actions))
        ar['world_selection_kind']=dict(Counter(d.get('risk_world_kind') or 'unreported' for d in actions))
        ar['world_selection_latency']=timing([ms(d.get('risk_world_selection_ms'),'risk-world selection') for d in actions])
        ar['reference_actions']=event_summary([d for r in rr if r is not None for d in r.get('referenceDecisions',[])],'actions')
        ar['action_games_without_telemetry']=sum(r is not None and not r.get('decisions') for r in rr)
        ar['missing_games_action_opportunities_unknown']=ar['missing']
        replacement_count=sum((r.get('replacements') or {}).get('practice',0) for r in rr if r is not None)
        replacement_events=[d for r in rr if r is not None for d in r.get('replacement_events',[]) if d.get('side')=='practice']
        if len(replacement_events)>replacement_count:
            raise ValueError('Replacement telemetry exceeds opportunity count')
        ar['replacements']=event_summary(replacement_events+[None]*(replacement_count-len(replacement_events)),'actions')
        ar['replacements']['policy']='First legal forced replacement, separate from ordinary recommendations'
        report['by_arm'][arm]=ar
    for n in names:
        report['per_roster'][n]={a:outcomes([get(*b,a) for b in allblocks if b[0]==n]) for a in ARMS}
    for cname,coeff in CONTRASTS.items():
        deltas={}
        lo=[]; hi=[]
        for b in allblocks:
            values=[score(get(*b,a)) for a in ARMS]
            lo.append(sum(v*w if v is not None else min(0,w) for v,w in zip(values,coeff)))
            hi.append(sum(v*w if v is not None else max(0,w) for v,w in zip(values,coeff)))
        for n in paired_rosters:
            ds=[sum(score(get(*b,a))*w for a,w in zip(ARMS,coeff)) for b in complete if b[0]==n]
            deltas[n]=mean(ds)
        report['contrasts'][cname]={**effect(deltas),'all_schedule_identification_bounds':[mean(lo),mean(hi)]}

    for phase,pairs in [('preview',[('reference','preview-only'),('worlds-only','both')]),
                        ('worlds',[('reference','worlds-only'),('preview-only','both')])]:
        for left,right in pairs:
            counts=Counter()
            for b in allblocks:
                x,y=get(*b,left),get(*b,right)
                if x is None or y is None:counts['missing_game_pair']+=1
                else:counts.update(exposure(x,y,phase))
            report['exposure'][left+'__'+right]={'phase':phase,**dict(counts)}

    # Equal input hashes across different arms in the same paired block are
    # expected, not leakage. Report cross-roster/seat hashes without disclosing
    # any actual selections, inferred sets, roster rows, or human identities.
    preview_contexts=defaultdict(set); world_contexts=defaultdict(set)
    for r in rows:
        block=key(r)[:3]
        h=preview_context(r.get('preview') or {})
        if h:preview_contexts[h].add(block)
        for h in variants(r):world_contexts[h].add(block)
    def overlaps(contexts):
        return dict(unique_contexts=len(contexts),
            shared_across_rosters=sum(len({b[0] for b in blocks})>1 for blocks in contexts.values()),
            shared_across_seats=sum(len({b[2] for b in blocks})>1 for blocks in contexts.values()))
    report['input_integrity']={'duplicate_job_rows':0,'registered_signatures_reported':len(signatures),'observed_roster_signatures_reported':len(observed_signatures),
        'preview_contexts':overlaps(preview_contexts),'world_contexts':overlaps(world_contexts),
        'note':'Cross-block equality is a warning to investigate, not proof of leakage. Absent signatures cannot prove disjoint roster composition.'}
    return report


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--contract',required=True,type=Path)
    p.add_argument('--rows',required=True,type=Path,nargs='+',help='Explicit JSONL sources; no implicit scans')
    a=p.parse_args()
    blob=a.contract.read_bytes()
    c=json.loads(blob)
    rows=[]
    for path in a.rows:
        for line in path.read_text(encoding='utf8').splitlines():
            if line.strip():rows.append(json.loads(line))
    print(json.dumps(report(c,sha(blob),rows),indent=2,allow_nan=False))

if __name__=='__main__':main()
