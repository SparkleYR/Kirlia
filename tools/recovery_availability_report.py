"""All-attempt paired offline route acceptance report, strict completeness guard."""
import argparse,gzip,json,math,random
from pathlib import Path
from statistics import mean,median


def read(p):
    op=gzip.open if p.suffix=='.gz' else open
    with op(p,'rt',encoding='utf-8') as f:
        rows=[json.loads(line) for line in f if line.strip()]
    return rows[0],rows[1:]


def key(r):return tuple(r[k] for k in ('roster','seed','role','arm'))
def lat(xs):return [median(xs),sorted(xs)[math.ceil(len(xs)*.95)-1]] if xs else [None,None]


def interval(groups):
    rng=random.Random(34721)
    values=list(groups.values())
    bs=sorted(mean(x for group in rng.choices(values,k=len(values)) for x in group) for _ in range(10000))
    return [mean(x for group in values for x in group),bs[249],bs[9749]]


def stats(rows):
    d=[d for r in rows for d in r['decisions']]
    n=len(d);miss=[v for v in d if v['generic_fallback']];zero=[v for v in miss if v['native_calls']==0]
    count=lambda k:sum(bool(v.get(k)) for v in d)
    rates=dict(games=len(rows),wins=sum(r['score']==1 for r in rows),draws=sum(r['score']==.5 for r in rows),score=mean(r['score'] for r in rows),
               decisions=n,computed=n-len(miss),service=(n-len(miss))/n,fallback=len(miss),zero_miss=len(zero),zero_miss_rate=len(zero)/n,
               first_ms=lat([v['first_valid_ms'] for v in d if v['first_valid_ms'] is not None]),final_ms=lat([v['final_ms'] for v in d]),
               game_ms=lat([r['game_ms'] for r in rows]),process_ms=lat([r['process_ms'] for r in rows]),setup_ms=lat([r['setup']['total_ms'] for r in rows]),
               forecast_setup_ms=lat([r['setup']['forecast_ms'] for r in rows if 'forecast_ms' in r['setup']]),
               close_ms=lat([r['setup']['close_ms'] for r in rows if 'close_ms' in r['setup']]),
               cpu_ms=lat([r['tree_user_ms']+r['tree_system_ms'] for r in rows]),native_calls=sum(v['native_calls'] for v in d),lower_bound=count('cutoff_lower_bound'),
               expire=count('expired'),late_returns=sum(v['final_ms']>=3000 for v in d),late_unmarked=sum(v['final_ms']>=3000 and not v['expired'] for v in d),
               completed_grid=sum(v['completed_batches']>0 for v in d),revised=count('changed_from_actor'),soft_stop=count('soft_stop'),
               zero_no_actor_dispatch=sum(v.get('actor_dispatched') is not True for v in zero),zero_actor_dispatch=sum(v.get('actor_dispatched') is True for v in zero),
               zero_cold=sum(v.get('actor_worker_cold') is True for v in zero),actor_cold=count('actor_worker_cold'),verifier_cold=count('verifier_worker_cold'))
    for k in ('reason','stage','quality_scope','actor_exit','verifier_exit'):
        labels={str(v.get(k)) for v in d};rates[k]={label:sum(str(v.get(k))==label for v in d) for label in sorted(labels)}
    if rows[0]['arm']=='stable':
        for tag in ('actor','verifier'):
            for k in ('input_posted','dispatch_attempted','predispatch_timeout','preserved_cold','preserved_undispatched','running_retired','other_slot_retiring'):
                rates[tag+'_'+k]=count(tag+'_'+k)
            rates[tag+'_workers_total']=sum(max([v.get(tag+'_workers_started') or 0 for v in r['decisions']]+[1]) for r in rows)
            rates[tag+'_setup_timeouts_total']=sum(max([v.get(tag+'_setup_timeouts') or 0 for v in r['decisions']]+[0]) for r in rows)
            rates[tag+'_close_waited_cold']=sum(r['setup'][tag+'_close']['waited_cold'] is True for r in rows)
            rates[tag+'_close_cold_wait_ms']=lat([r['setup'][tag+'_close']['cold_wait_ms'] for r in rows])
        rates['zero_exact_actor_predispatch']=sum(v.get('actor_predispatch_timeout') is True for v in zero)
        rates['zero_exact_actor_posted']=sum(v.get('actor_input_posted') is True for v in zero)
    return rates


def report(header,rows,allow_incomplete=False):
    if header['schema']!='recovery-availability-v1' or header['deadline_ms']!=3000 or header['native_ceiling']!=480 or len(header['plan'])!=48:
        raise ValueError('Changed contract')
    planned={key(p):p for p in header['plan']}
    if len(planned)!=48 or len({key(r) for r in rows})!=len(rows) or any(key(r) not in planned or r['bring']!=planned[key(r)]['bring'] or r['event']!=planned[key(r)]['event'] for r in rows):
        raise ValueError('Invalid/duplicate cell')
    failures=[r for r in rows if not r['complete'] or not r['replay_verified']]
    if len(rows)!=48 or failures:
        if not allow_incomplete:raise ValueError(f'Incomplete campaign: {len(rows)}/48 recorded, {len(failures)} failed')
        return dict(recorded=len(rows),complete=len(rows)-len(failures),failed=len(failures),promotion_gate=False,failures=failures)
    for r in rows:
        if r['score'] not in (0,.5,1) or r['trainer_score'] not in (0,.5,1) or r['score']!=(r['trainer_score'] if r['role']=='trainer' else 1-r['trainer_score']) or len(r['preview_commands'])!=2:
            raise ValueError('Invalid native outcome')
        revisions=[d['revision'] for d in r['decisions']]
        if not revisions or revisions!=sorted(set(revisions)):raise ValueError('Missing/duplicate decisions')
        for d in r['decisions']:
            if d['native_calls']>480 or d['native_calls']<0 or d['decision_budget_ms']!=3000 or d['native_ceiling']!=480 or (d['first_valid_ms'] is None)!=bool(d['generic_fallback']) or (d['first_valid_ms'] is not None and not 0<=d['first_valid_ms']<3000) or d['final_ms']>=3000 and not d['expired']:
                raise ValueError('Integrity failure in decision')
            if r['arm']=='stable' and d['native_calls']!=(d.get('actor_native_calls',0)+d.get('verifier_native_calls',0)):
                raise ValueError('Stable native ledger changed')
        if r['arm']=='stable' and not (r['setup']['close_verified'] and r['setup']['actor_close']['verified'] and r['setup']['verifier_close']['verified']):raise ValueError('Retirement unverified')
    arms={k:stats([r for r in rows if r['arm']==k]) for k in header['arms']}
    by={key(r):r for r in rows};diffs=[];rosters={};events={};service_diffs={};event_service_diffs={};same_open=0;same_transcript=0
    for p in header['plan']:
        if p['arm']!='stock':continue
        a=by[key(p)];b=by[key({**p,'arm':'stable'})]
        if a['preview_commands']!=b['preview_commands']:raise ValueError('Different paired opening selection')
        same_open+=1;same_transcript+=a['transcript_sha']==b['transcript_sha']
        delta=b['score']-a['score'];diffs.append(delta)
        rosters.setdefault(p['roster'],[]).append(delta);events.setdefault(p['event'],[]).append(delta)
        service=lambda r:mean(not d['generic_fallback'] for d in r['decisions'])
        sd=service(b)-service(a);service_diffs.setdefault(p['roster'],[]).append(sd);event_service_diffs.setdefault(p['event'],[]).append(sd)
    stock,stable=arms['stock'],arms['stable'];ds=stable['service']-stock['service'];ratio=stable['zero_miss_rate']/stock['zero_miss_rate'] if stock['zero_miss_rate'] else None
    # Rate of zero-native misses per submitted decision (also report raw counts).
    # Gate is necessary, never sufficient for automatic promotion.
    gate=(ds>=.1-1e-12 or (ratio is not None and ratio<=.5 and ds>=-1e-12)) and stable['wins']>=stock['wins'] and not stable['late_unmarked']
    return dict(recorded=48,complete=48,failed=0,arms=arms,service_delta=ds,zero_miss_rate_ratio=ratio,gate_met=gate,automatic_promotion=False,
                paired_better=sum(x>0 for x in diffs),paired_worse=sum(x<0 for x in diffs),paired_equal=sum(x==0 for x in diffs),
                roster_win_delta_ci=interval(rosters),event_win_delta_ci=interval(events),
                roster_matched_game_service_delta_ci=interval(service_diffs),event_matched_game_service_delta_ci=interval(event_service_diffs),
                identical_preview_pairs=same_open,identical_transcript_pairs=same_transcript,
                by_roster={k:{a:stats([r for r in rows if r['roster']==k and r['arm']==a]) for a in header['arms']} for k in header['ids']},
                by_role={k:{a:stats([r for r in rows if r['role']==k and r['arm']==a]) for a in header['arms']} for k in header['roles']})


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('file',type=Path);p.add_argument('--allow-incomplete',action='store_true');a=p.parse_args()
    print(json.dumps(report(*read(a.file),allow_incomplete=a.allow_incomplete),indent=2))
