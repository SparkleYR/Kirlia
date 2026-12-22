"""Report paired clock games without imputing missing or censored outcomes.

Primary: staged minus stock combined, paired by roster, seed and both seats.
A roster is included only when every declared seed has both primary arms.
Secondary results distinguish pairwise from fully matched five-arm blocks.
Roster-block bootstrap/sign tests are descriptive; suppressed below six units.
"""
import argparse
from collections import Counter, defaultdict
from itertools import combinations
import hashlib
import json
import math
from pathlib import Path
import random
import re
from statistics import mean

PROTOCOL = 'offline-clock-v1'
PRIMARY = ('combined', 'staged')
ARMS = PRIMARY + ('actor', 'search-only', 'independent')
IDENTITY = ('protocol', 'contract_sha256', 'baseline', 'panel_sha256',
            'manifest_sha256', 'model_id', 'simulator_revision', 'engine_hash',
            'policy_module_sha256', 'python_forecast_sha256', 'split',
            'deadline_ms', 'budget', 'seconds_remaining', 'adapter_timeout_ms',
            'warm_mode', 'opponent')
HASHES = ('contract_sha256', 'panel_sha256', 'manifest_sha256', 'engine_hash',
          'policy_module_sha256', 'python_forecast_sha256')


def numeric(x, label, *, integer=False, positive=False):
    if (isinstance(x, bool) or not isinstance(x, (int, float)) or not math.isfinite(x)
            or x < 0 or (positive and not x) or (integer and type(x) is not int)):
        raise ValueError(f'Invalid {label}: {x!r}')
    return x


def metadata(row):
    missing = [k for k in IDENTITY if k not in row]
    if missing:
        raise ValueError('Missing immutable identity: '+', '.join(missing))
    if row['protocol'] != PROTOCOL:
        raise ValueError('Unknown clock protocol')
    for k in HASHES + ('baseline', 'simulator_revision'):
        length = 64 if k in HASHES else 40
        if k=='contract_sha256' and row[k] is None and row['split']=='development':
            continue
        if not isinstance(row[k], str) or not re.fullmatch(f'[0-9a-f]{{{length}}}', row[k]):
            raise ValueError('Invalid checksum/revision: '+k)
    for k in ('model_id','split','warm_mode','opponent'):
        if not isinstance(row[k], str) or not row[k]:
            raise ValueError('Invalid metadata: '+k)
    for k in ('deadline_ms','budget','seconds_remaining','adapter_timeout_ms'):
        numeric(row[k],k,integer=k in ('budget','seconds_remaining'),positive=True)
    return {k:row[k] for k in IDENTITY}


def quantile(x,q):
    if not x:
        return None
    x=sorted(x)
    i=(len(x)-1)*q
    lo=int(i)
    return round(x[lo]+(x[min(lo+1,len(x)-1)]-x[lo])*(i-lo),3)


def stats(x):
    return dict(count=len(x),total=sum(x),median=quantile(x,.5),p95=quantile(x,.95),
                p99=quantile(x,.99),max=max(x,default=None))


def effect(deltas):
    n=len(deltas)
    out=dict(paired_rosters=n,mean_roster_delta=mean(deltas) if n else None,
             roster_bootstrap_95=None,exact_two_sided_sign_p=None,
             tied_rosters=sum(d==0 for d in deltas))
    if n>=6:
        rng=random.Random(91872)
        boots=[mean(rng.choices(deltas,k=n)) for _ in range(10000)]
        out['roster_bootstrap_95']=[quantile(boots,.025),quantile(boots,.975)]
        p,m=sum(d>0 for d in deltas),sum(d<0 for d in deltas)
        if p+m>=6:
            out['exact_two_sided_sign_p']=min(1.,2*sum(math.comb(p+m,k)
                  for k in range(min(p,m)+1))/2**(p+m))
    return out


def check(row):
    if row.get('arm') not in ARMS:
        raise ValueError('Unknown arm')
    for k in ('roster','archetype','lead'):
        if not isinstance(row.get(k),str) or not row[k]:
            raise ValueError('Missing '+k)
    numeric(row.get('seed'),'seed',integer=True)
    if type(row.get('seat')) is not int or row['seat'] not in (1,2):
        raise ValueError('Invalid seat')
    if type(row.get('swap')) is not bool or row['swap']!=(row['seat']==2):
        raise ValueError('Seat/swap mismatch')
    if type(row.get('censored')) is not bool or 'score' not in row:
        raise ValueError('Missing score/censor status')
    s=row['score']
    if s is not None:
        if isinstance(s,bool) or s not in (0,.5,1) or row['censored'] or row.get('error'):
            raise ValueError('An incomplete/error game cannot be scored')
        if 'winner' in row:
            accepted=('Practice',) if s==1 else ('Reference',) if s==0 else ('',None)
            if row['winner'] not in accepted:
                raise ValueError('Winner/score mismatch')
    elif not (row['censored'] or row.get('error')):
        raise ValueError('Missing terminal score without an explicit censor/error')
    if row.get('wall_ms') is not None or not row.get('error'):
        numeric(row.get('wall_ms'),'wall_ms')
    if not isinstance(row.get('decisions', [] if row.get('error') else None),list):
        raise ValueError('Missing decisions')
    ids=set()
    for d in row.get('decisions',[]):
        key=d.get('decision_id')
        if not isinstance(key,str) or not key or key in ids:
            raise ValueError('Missing or duplicate decision ID')
        ids.add(key)
        numeric(d.get('total_ms'),'total_ms')
        if d.get('nodes') is not None:
            if numeric(d['nodes'],'nodes',integer=True)>row['budget']:
                raise ValueError('Exceeded immutable expansion ceiling')
        if d.get('expansions') is not None:
            numeric(d['expansions'],'expansions',integer=True)


def schedule(contract,meta,rows):
    observed={(r['roster'],r['seed']) for r in rows}
    if contract is None:
        return observed,sorted(set(PRIMARY)|{r['arm'] for r in rows}),False,{}
    if (contract.get('schema')!='kirlia-clock-contract-v1' or contract.get('phase')!='holdout'
            or meta['split']!='holdout'):
        raise ValueError('Invalid preregistered contract schema/phase')
    for k in IDENTITY:
        if k in contract and contract[k]!=meta[k]:
            raise ValueError('Contract mismatch: '+k)
    declared=contract.get('rosters')
    seeds=contract.get('seeds')
    arms=contract.get('arms')
    if not isinstance(declared,list) or not declared or not isinstance(seeds,list) or not seeds:
        raise ValueError('Missing preregistered roster/seed schedule')
    if contract.get('seats')!=[1,2]:
        raise ValueError('Contract must require both seats')
    if not isinstance(arms,list) or not set(PRIMARY).issubset(arms) or set(arms)-set(ARMS) or len(set(arms))!=len(arms):
        raise ValueError('Invalid contract arm list')
    names=[r['id'] if isinstance(r,dict) else r for r in declared]
    if any(not isinstance(r,str) or not r for r in names) or len(set(names))!=len(names):
        raise ValueError('Invalid/duplicate contract roster IDs')
    for seed in seeds:
        numeric(seed,'contract seed',integer=True)
    if len(seeds)!=len(set(seeds)):
        raise ValueError('Duplicate contract seed')
    keys={(r,s) for r in names for s in seeds}
    if not observed<=keys or any(r['arm'] not in arms for r in rows):
        raise ValueError('Game outside preregistered schedule')
    arches={r['id']:r.get('archetype') for r in declared if isinstance(r,dict)}
    if any(arches.get(r['roster']) not in (None,r['archetype']) for r in rows):
        raise ValueError('Contract archetype mismatch')
    return keys,arms,True,arches


def scores(rows):
    done=[r for r in rows if r['score'] is not None]
    return dict(recorded=len(rows),completed=len(done),
                wins=sum(r['score']==1 for r in done),draws=sum(r['score']==.5 for r in done),
                losses=sum(r['score']==0 for r in done),mean_score=mean(r['score'] for r in done) if done else None,
                censored=sum(r['censored'] for r in rows),errors=sum(bool(r.get('error')) for r in rows),
                fallback_only_completed=sum(bool(r['decisions']) and all(d.get('fallback') or d.get('fallback_policy')
                    for d in r['decisions']) for r in done),
                no_verified_model_completed=sum(not any(d.get('verified_model') is True for d in r['decisions']) for r in done))


def clock(rows,deadline):
    ds=[d for r in rows for d in r.get('decisions',[])]
    n=len(ds)
    frac=lambda x:x/n if n else None
    stages,reasons,policies,status=Counter(),Counter(),Counter(),Counter()
    node_values,expansions,stage_timings=[],[],defaultdict(list)
    grouped=defaultdict(list)
    parent_rejected=late=returned=over=fallback=timely=accepted=delivered=0
    candidate_counts=Counter(); raw_elapsed=[]; completed_stages=[]; restart_counts=[]
    for d in ds:
        elapsed=d['total_ms'];over+=elapsed>deadline
        late+=bool(d.get('late'))
        returned+=d.get('returned_after_deadline') is True
        rejection=d.get('parent_rejected',d.get('rejected'))
        parent_rejected+=bool(rejection)
        inc=d.get('incumbent') if isinstance(d.get('incumbent'),dict) else {}
        chosen=d.get('stage') or inc.get('stage')
        stages[str(chosen or 'unreported')]+=1
        f,p=d.get('fallback'),d.get('fallback_policy')
        if f or p:
            fallback+=1
            reasons[str(f or 'unreported')]+=1
            policies[str(p or 'unreported')]+=1
        # Accepted parent-side choice may be a timely actor incumbent even
        # while the final worker response is discarded as late.
        accepted+=bool(d.get('accepted'))
        mapped_at=inc.get('accepted_at'); cutoff=d.get('deadline_at')
        chosen_on_time=bool(inc) and not(f or p) and mapped_at is not None and cutoff is not None and mapped_at<cutoff
        timely+=chosen_on_time
        delivered+=chosen_on_time and elapsed<=deadline and not d.get('returned_after_deadline')
        for key in ('accepted','received','late','rejected'):
            if d.get(key) is not None:
                candidate_counts[key]+=int(numeric(d[key],key,integer=True))
        raw_elapsed.append({'decision_id':d['decision_id'],'total_ms':elapsed,'on_time_incumbent':chosen_on_time,
                            'returned_after_deadline':d.get('returned_after_deadline'),'stage':chosen,'fallback':f,'fallback_policy':p})
        if d.get('completed_stage_count') is not None:
            completed_stages.append(numeric(d['completed_stage_count'],'completed_stage_count',integer=True))
        if d.get('worker_restarts') is not None:
            restart_counts.append(numeric(d['worker_restarts'],'worker_restarts',integer=True))
        status[str(d.get('status') or 'unreported')]+=1
        for k,values in (('nodes',node_values),('expansions',expansions)):
            if d.get(k) is not None:values.append(d[k])
        timing=d.get('stage_timings') or d.get('stage_timings_ms') or inc.get('stage_timings') or inc.get('stage_timings_ms')
        if isinstance(timing,dict):
            for k,v in timing.items():
                if v is not None:stage_timings[k].append(numeric(v,'stage timing '+k))
        # Older development smoke rows predate explicit first/last fields.
        # Derive only from actual accepted parent-mapped event timestamps.
        accepted_mapped=[numeric(e['mapped_ms'],'accepted mapped time') for e in d.get('events',[])
            if e.get('kind')=='candidate' and e.get('accepted') is True and e.get('mapped_ms') is not None]
        if accepted_mapped and d.get('first_valid_ms') is None:
            grouped['first_valid_ms'].append(min(accepted_mapped))
        if accepted_mapped and d.get('last_valid_ms') is None:
            grouped['last_valid_ms'].append(max(accepted_mapped))
        for k in ('public_log_ms','legality_ms','view_ms','adapter_ms','python_preparation_ms',
                  'python_construction_ms','engine_ms','mapping_ms','worker_start_ms','worker_ready_ms',
                  'first_valid_ms','last_valid_ms','publication_ms','forecast_cleanup_ms','policy_cleanup_ms'):
            if d.get(k) is not None:grouped[k].append(numeric(d[k],k))
    return dict(decisions=n,accepted=accepted,accepted_reported=sum(type(d.get('accepted')) is int for d in ds),
                timely_recommendations=timely,timely_recommendation_fraction=frac(timely),
                delivered_by_deadline=delivered,delivered_by_deadline_fraction=frac(delivered),
                candidate_counts=dict(candidate_counts),raw_decision_elapsed=raw_elapsed,
                completed_stage_count=stats(completed_stages),raw_completed_stage_counts=completed_stages,
                worker_restarts=stats(restart_counts),
                deadline_exceeded=over,deadline_exceeded_fraction=frac(over),
                reported_late=late,reported_late_fraction=frac(late),
                late_reported=sum(type(d.get('late')) is int for d in ds),
                returned_after_deadline=returned,parent_rejected=parent_rejected,
                parent_rejected_fraction=frac(parent_rejected),
                parent_rejection_reported=sum('rejected' in d or 'parent_rejected' in d for d in ds),
                fallback_count=fallback,fallback_fraction=frac(fallback),fallback_reasons=dict(reasons),
                fallback_policies=dict(policies),chosen_stages=dict(stages),statuses=dict(status),
                verified_forecasts=sum(d.get('verified_model') is True for d in ds),
                all_decision_ms=stats([d['total_ms'] for d in ds]),
                accepted_decision_ms=stats([d['total_ms'] for d in ds if d.get('accepted')]),
                wall_game_ms=stats([r['wall_ms'] for r in rows if r.get('wall_ms') is not None]),
                simulated_choose_nodes=stats(node_values),raw_simulated_choose_nodes=node_values,
                expansions=stats(expansions),raw_expansions=expansions,
                completed_stage_timings_ms={k:stats(v) for k,v in sorted(stage_timings.items())},
                raw_completed_stage_timings_ms=dict(stage_timings),
                grouped_clock_ms={k:stats(v) for k,v in sorted(grouped.items())},
                warmup_ms={k:stats([r['warmup'][k] for r in rows if isinstance(r.get('warmup'),dict)
                    and r['warmup'].get(k) is not None]) for k in ('forecast_ms','policy_ms','reference_ms','final_cleanup_ms')})


def summarize(rows,contract=None):
    if not rows:raise ValueError('No game rows')
    meta=metadata(rows[0]); by={}; arches={}; leads={}
    for r in rows:
        check(r)
        other=metadata(r)
        mismatch=[k for k in IDENTITY if meta[k]!=other[k]]
        if mismatch:raise ValueError('Mixed experiment identity: '+', '.join(mismatch))
        key=(r['roster'],r['seed'],r['seat'],r['arm'])
        if key in by:raise ValueError('Duplicate game '+str(key))
        by[key]=r
        if arches.setdefault(r['roster'],r['archetype'])!=r['archetype']:raise ValueError('Inconsistent archetype')
        if leads.setdefault(key[:2],r['lead'])!=r['lead']:raise ValueError('Inconsistent lead in paired block')
    keys,arms,prereg,declared=schedule(contract,meta,rows)
    arches={**declared,**arches}
    roster_keys=defaultdict(set)
    for r,s in keys:roster_keys[r].add(s)
    def complete(r,s,selected):
        return all(by.get((r,s,seat,a),{}).get('score') is not None for seat in (1,2) for a in selected)
    def roster_complete(selected):
        return sorted(r for r,ss in roster_keys.items() if all(complete(r,s,selected) for s in ss))
    primary_rosters=roster_complete(PRIMARY);matched_rosters=roster_complete(arms)
    def delta(roster,a,b):
        return mean(by[(roster,s,seat,b)]['score']-by[(roster,s,seat,a)]['score']
                    for s in roster_keys[roster] for seat in (1,2))
    primary_deltas={r:delta(r,*PRIMARY) for r in primary_rosters}
    blocks=[]
    for roster,seed in sorted(keys):
        seats={}
        for seat in (1,2):
            cells={}
            for a in arms:
                game=by.get((roster,seed,seat,a))
                cells[a]={'score':game['score'] if game else None,
                          'status':'missing' if game is None else 'completed' if game['score'] is not None
                          else 'error' if game.get('error') else 'censored'}
            seats[str(seat)]=cells
        blocks.append(dict(roster=roster,archetype=arches.get(roster),seed=seed,seats=seats,
                           primary_complete=complete(roster,seed,PRIMARY),
                           fully_matched=complete(roster,seed,arms)))
    primary_rows=[r for r in rows if r['roster'] in primary_rosters and r['arm'] in PRIMARY]
    matched_rows=[r for r in rows if r['roster'] in matched_rosters]
    contrasts={}
    for a,b in combinations(arms,2):
        pair=roster_complete((a,b))
        contrasts[b+' minus '+a]=dict(pairwise=effect([delta(r,a,b) for r in pair]),
                 fully_matched=effect([delta(r,a,b) for r in matched_rosters]))
    per_arch={}
    for arch in sorted({v for v in arches.values() if v is not None}):
        subset=[r for r in rows if r['archetype']==arch]
        per_arch[arch]=dict(
            all_recorded={a:scores([r for r in subset if r['arm']==a]) for a in arms},
            primary_paired={a:scores([r for r in primary_rows if r['archetype']==arch and r['arm']==a]) for a in PRIMARY},
            primary_effect=effect([d for r,d in primary_deltas.items() if arches[r]==arch]),
            fully_matched={a:scores([r for r in matched_rows if r['archetype']==arch and r['arm']==a]) for a in arms},
            latency={a:clock([r for r in subset if r['arm']==a],meta['deadline_ms']) for a in arms})
    return dict(identity=meta,preregistered_schedule_verified=prereg,
               schedule_note='Declared matrix verified' if prereg else 'Observed keys only: entirely unplayed blocks unknown. Descriptive only.',
               expected_primary_games=4*len(keys),expected_all_arm_games=2*len(arms)*len(keys),
               recorded_games=len(rows),completed_games=sum(r['score'] is not None for r in rows),
               primary_complete_blocks=sum(b['primary_complete'] for b in blocks),
               fully_matched_blocks=sum(b['fully_matched'] for b in blocks),
               complete_primary_schedule=prereg and len(primary_rosters)==len(roster_keys),
               roster_effective_n=len(primary_rosters),complete_rosters=primary_rosters,
               incomplete_rosters=sorted(set(roster_keys)-set(primary_rosters)),
               fully_matched_rosters=matched_rosters,paired_blocks=blocks,per_roster_deltas=primary_deltas,
               primary_effect=effect(list(primary_deltas.values())),
               primary_scores={a:scores([r for r in primary_rows if r['arm']==a]) for a in PRIMARY},
               fully_matched_scores={a:scores([r for r in matched_rows if r['arm']==a]) for a in arms},
               contrasts=contrasts,per_archetype=per_arch,
               all_recorded_by_arm={a:scores([r for r in rows if r['arm']==a]) for a in arms},
               latency_by_arm={a:clock([r for r in rows if r['arm']==a],meta['deadline_ms']) for a in arms},
               reference_latency_by_arm={a:clock([dict(r,decisions=r.get('referenceDecisions',[]))
                    for r in rows if r['arm']==a],meta['deadline_ms']) for a in arms},
               limitation='Incomplete blocks never contribute scores; roster-level intervals describe this synthetic panel, not a population win rate.')


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('logs',type=Path,nargs='+')
    ap.add_argument('--contract',type=Path)
    args=ap.parse_args()
    rows=[json.loads(line) for f in args.logs for line in f.read_text(encoding='utf-8').splitlines() if line.strip()]
    if not rows:ap.error('No game rows')
    contract=None
    if args.contract:
        raw=args.contract.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=metadata(rows[0])['contract_sha256']:
            raise ValueError('Contract hash mismatch')
        contract=json.loads(raw)
    print(json.dumps(summarize(rows,contract),indent=2,allow_nan=False))


if __name__=='__main__':
    main()
