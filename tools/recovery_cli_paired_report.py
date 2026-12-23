"""Complete-grid, paired roster/event-cluster report for shipped offline arena runs."""
import argparse, gzip, hashlib, json, math, random, statistics
from collections import Counter, defaultdict
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
META=json.loads((ROOT/'tests/fixtures/competitive/md-recovery-panel-v1.json').read_bytes())
PIN=json.loads((ROOT/'tests/fixtures/competitive/md-postgame-entry-clock-v1.json').read_bytes())
REG=[r for r in META['rosters'] if r['primary']!='top'];IDS=[r['id'] for r in REG]
ARMS=['public-rule','public-actor','actor-first'];ROLES=['trainer','opponent'];SEEDS=[57501,57529];N=144

def canonical(x):return json.dumps(x,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
def sha(x):return hashlib.sha256(x).hexdigest()
def hexhash(x):return isinstance(x,str) and len(x)==64 and all(z in '0123456789abcdef' for z in x)
def finite(x):return type(x) in (float,int) and math.isfinite(x) and x>=0
def key(r):return tuple(r[k] for k in ('roster','seed','role','arm'))
def expected():return {(r['id'],s,role,a):(r['event'],r['orders'][(i+j)%2]) for i,r in enumerate(REG) for j,s in enumerate(SEEDS) for role in ROLES for a in ARMS}
def strict(raw):
    def unique(rows):
        out={}
        for k,v in rows:
            if k in out:raise ValueError('duplicate JSON key')
            out[k]=v
        return out
    return json.loads(raw,object_pairs_hook=unique,parse_constant=lambda x:(_ for _ in ()).throw(ValueError('nonfinite JSON')))
def archive(c,g,a):
    p={'contract':c,'games':g,'attempts':a};return {'schema':'kirlia-recovery-cli-paired-archive-v1','payload_sha256':sha(canonical(p)),'payload':p}
def load(path):
    if path.is_file():
        a=strict(gzip.decompress(path.read_bytes()));p=a['payload']
        if a['schema']!='kirlia-recovery-cli-paired-archive-v1' or sha(canonical(p))!=a['payload_sha256']:raise ValueError('payload digest')
        return p['contract'],p['games'],p['attempts']
    c=strict((path/'contract.json').read_bytes());g=[]
    for f in sorted(path.glob('recovery-*/*.json')):
        r=strict(f.read_bytes());dest=path/r['roster']/('_'.join(str(r[k]) for k in ('seed','role','arm'))+'.json')
        if f!=dest:raise ValueError('misnamed scheduled cell')
        g.append(r)
    a=[strict(l) for l in (path/'attempts.jsonl').read_bytes().splitlines()]
    return c,g,a

def check(c,games,attempts,partial=False):
    exp=expected();g={key(r):r for r in games}
    if len(exp)!=N or len(g)!=len(games) or not set(g)<=set(exp) or (not partial and set(g)!=set(exp)):raise ValueError(f'incomplete/duplicate/unregistered arena grid {len(g)}/{N}')
    assert c['schema']=='kirlia-recovery-cli-paired-v1' and c['panel_sha256']==META['sha256'] and c['simulator']==PIN['simulator'] and c['model']==PIN['model_id'] and c['model_manifest_sha256']==PIN['manifest_sha256']
    assert c['ids']==IDS and c['roles']==ROLES and c['arms']==ARMS and c['seeds']==SEEDS and c['cells']==N and c['deadline_ms']==3000 and c['native_ceiling']==480
    assert hexhash(c['database_sha256']) and all(hexhash(x) for x in c['source_hashes'].values())
    assert {'tools/offline_arena.cjs','tools/recovery_actor.cjs','tools/recovery_decision.cjs','tools/recovery_actor_policy.cjs','tools/recovery_cli_paired.cjs','tools/recovery_cli_paired_report.py'}<=set(c['source_hashes'])
    previews={};duplicate_rule={}
    for k,r in g.items():
        assert r['complete'] and r['replay_verified'] and (r['event'],r['bring'])==exp[k] and r['trainer_score'] in (0,.5,1) and r['score']==(r['trainer_score'] if r['role']=='trainer' else 1-r['trainer_score'])
        assert r['turns']>=1 and r['requests']>=2 and 0<=r['replacements']<=r['requests'] and hexhash(r['transcript_sha256'])
        assert r['validated_requests']>=len(r['decisions'])+len(r['reference_decisions'])+2 and r['validated_requests']<=2*r['requests']
        assert all(finite(r[x]) for x in ('game_ms','node_cpu_user_ms','node_cpu_system_ms','process_ms','tree_user_ms','tree_system_ms','replay_process_ms','replay_tree_user_ms','replay_tree_system_ms'))
        preview=tuple(r['preview_commands']);assert len(preview)==2 and all(x.startswith('team ') and len(x)==9 and len(set(x[5:]))==4 and set(x[5:])<=set('123456') for x in preview) and preview[1]=='team '+r['bring']
        group=k[:2]
        assert group not in previews or previews[group]==preview,'initial brings differ across role/arm';previews[group]=preview
        if r['arm']=='public-rule':
            witness=(r['trainer_score'],r['turns'],r['requests'],r['transcript_sha256']);assert group not in duplicate_rule or duplicate_rule[group]==witness,'deterministic rule repeat differs';duplicate_rule[group]=witness
            assert not r['setup']
        else:assert finite(r['setup']['total_ms']) and isinstance(r['setup']['actor'],dict)
        if r['arm']=='actor-first':assert finite(r['setup']['forecast_ms'])
        for side,ds in [('decisions',r['decisions']),('reference_decisions',r['reference_decisions'])]:
            rev=[d['revision'] for d in ds];assert rev==sorted(set(rev)) and all(type(x) is int and 0<x<r['requests'] for x in rev)
            for d in ds:
                assert hexhash(d['choice_sha256']) and d['arena_return_ms'] is None
                controller=r['arm'] if side=='decisions' else 'public-rule';assert d['controller']==controller
                if controller=='public-rule':
                    assert d['first_valid_ms'] is None and d['final_ms'] is None and d['expired'] is None and not d['generic_fallback'] and d['native_calls']==0
                else:
                    assert type(d['native_calls']) is int and 0<=d['native_calls']<=480 and d['decision_budget_ms']==3000 and d['native_ceiling']==480
                    assert finite(d['final_ms']) and (d['first_valid_ms'] is None)==bool(d['generic_fallback'])
                    assert d['first_valid_ms'] is None or finite(d['first_valid_ms']) and d['first_valid_ms']<3000 and d['first_valid_ms']<=d['final_ms']
                    assert d['fallback_kind'] in ('public-rule','first-legal') if d['generic_fallback'] else d['fallback_kind'] is None
                    assert all(finite(v) for v in d.get('phase_ms',{}).values())
                    assert d.get('actor_dispatched') in (None,True,False) and d.get('verifier_dispatched') in (None,True,False)
    by=defaultdict(list)
    for a in attempts:
        k=key(a);assert k in exp and (a['event'],a['bring'])==exp[k] and type(a['attempt']) is int and a['attempt']>=1
        rows=by[(k,a['attempt'])]
        if a['status']=='started':assert not rows
        else:assert len(rows)==1 and rows[0]['status']=='started' and a['status'] in ('complete','failed')
        rows.append(a)
    for k in set(t[0] for t in by):
        seq=sorted(t[1] for t in by if t[0]==k);assert seq==list(range(1,len(seq)+1))
        done=[z for t,z in by.items() if t[0]==k and len(z)==2 and z[1]['status']=='complete'];assert len(done)<=1 and (not done or k in g)
    assert all(any(t[0]==k and len(z)==2 and z[1]['status']=='complete' for t,z in by.items()) for k in g)
    return g,by

def lat(xs):return dict(n=len(xs),p50=round(statistics.median(xs),2),p95=round(sorted(xs)[math.ceil(.95*len(xs))-1],2)) if xs else dict(n=0,p50=None,p95=None)
def metrics(gs):
    d=[x for r in gs for x in r['decisions']];ref=[x for r in gs for x in r['reference_decisions']];model=[x for x in d if x['controller']!='public-rule'];miss=[x for x in model if x['generic_fallback']]
    phases=sorted({p for x in model for p in x.get('phase_ms',{})})
    def streak(r):
        cur=best=0
        for x in r['decisions']:cur=cur+1 if x['generic_fallback'] else 0;best=max(cur,best)
        return best
    return dict(games=len(gs),wins=sum(r['score']==1 for r in gs),losses=sum(r['score']==0 for r in gs),draws=sum(r['score']==.5 for r in gs),score=sum(r['score'] for r in gs),focus_decisions=len(d),reference_decisions=len(ref),
        timed_model_decisions=len(model),model_computed=sum(x['first_valid_ms'] is not None for x in model),model_fallback=len(miss),fallback_kind=dict(Counter(x['fallback_kind'] for x in miss)),fallback_reason=dict(Counter(x.get('reason') for x in miss)),
        zero_native_fallback=sum(x['native_calls']==0 for x in miss),longest_fallback_streak=max((streak(r) for r in gs),default=0),expired=sum(x['expired'] for x in model),controller_overrun=sum(x['final_ms']>=3000 for x in model),
        changed_from_actor=sum(bool(x.get('changed_from_actor')) for x in model),completed_comparisons=sum(x.get('completed_batches',0) for x in model),soft_stop=sum(bool(x.get('soft_stop')) for x in model),
        search_native_calls=sum(x['native_calls'] for x in model),lower_bound_decisions=sum(bool(x.get('cutoff_lower_bound')) for x in model),actor_dispatch=dict(Counter(str(x.get('actor_dispatched')) for x in model)),verifier_dispatch=dict(Counter(str(x.get('verifier_dispatched')) for x in model)),
        actor_cold=sum(bool(x.get('actor_worker_cold')) for x in model),verifier_cold=sum(bool(x.get('verifier_worker_cold')) for x in model),first_valid_ms=lat([x['first_valid_ms'] for x in model if x['first_valid_ms'] is not None]),
        controller_final_ms=lat([x['final_ms'] for x in model]),arena_postvalidation_return_ms=lat([]),rule_move_ms=lat([]),
        actor_dispatch_ms=lat([x['actor_dispatch_ms'] for x in model if finite(x.get('actor_dispatch_ms'))]),verifier_dispatch_ms=lat([x['verifier_dispatch_ms'] for x in model if finite(x.get('verifier_dispatch_ms'))]),
        actor_ready_ms=lat([x['actor_worker_ready_ms'] for x in model if finite(x.get('actor_worker_ready_ms'))]),verifier_ready_ms=lat([x['verifier_worker_ready_ms'] for x in model if finite(x.get('verifier_worker_ready_ms'))]),
        phase_ms={p:lat([x['phase_ms'][p] for x in model if p in x.get('phase_ms',{})]) for p in phases},stages=dict(Counter(x.get('stage') for x in model)),
        game_ms=lat([r['game_ms'] for r in gs]),process_ms=lat([r['process_ms'] for r in gs]),setup_ms=lat([r['setup']['total_ms'] for r in gs if 'total_ms' in r['setup']]),forecast_setup_ms=lat([r['setup']['forecast_ms'] for r in gs if 'forecast_ms' in r['setup']]),
        node_cpu_ms=lat([r['node_cpu_user_ms']+r['node_cpu_system_ms'] for r in gs]),tree_cpu_ms=lat([r['tree_user_ms']+r['tree_system_ms'] for r in gs]),replay_process_ms=lat([r['replay_process_ms'] for r in gs]),
        core_roster_scores={k:sum(r['score'] for r in gs if r['roster']==k) for k in IDS},bring_scores={k:sum(r['score'] for r in gs if r['bring']==k) for k in sorted({r['bring'] for r in gs})})
def interval(groups):
    if not groups:return None
    rng=random.Random(57577);values=list(groups.values());base=statistics.mean(v for xs in values for v in xs)
    boot=sorted(statistics.mean(v for xs in rng.choices(values,k=len(values)) for v in xs) for _ in range(20000))
    return dict(n_clusters=len(values),delta=base,lo=boot[math.ceil(.025*len(boot))-1],hi=boot[math.ceil(.975*len(boot))-1])
def paired(g,a,b,role=None):
    roster=defaultdict(list);event=defaultdict(list);diff=[]
    for k,r in g.items():
        if k[-1]!=a or (role and r['role']!=role):continue
        other=g.get((*k[:-1],b))
        if not other:continue
        d=r['score']-other['score'];diff.append(d);roster[r['roster']].append(d);event[r['event']].append(d)
    return dict(pairs=len(diff),better=sum(d>0 for d in diff),worse=sum(d<0 for d in diff),same=sum(d==0 for d in diff),roster=interval(roster),event=interval(event))
def summary(c,games,attempts,partial=False):
    g,by=check(c,games,attempts,partial);result=dict(cells=len(g),complete=len(g)==N,failed_attempts=sum(len(z)==2 and z[-1]['status']=='failed' for z in by.values()),unconfirmed_attempts=sum(len(z)==1 for z in by.values()),unique_transcripts=len({r['transcript_sha256'] for r in games}),metrics={},paired={})
    for arm in ARMS:
        for role in [*ROLES,'combined']:
            gs=[r for r in games if r['arm']==arm and (role=='combined' or role==r['role'])];result['metrics'][arm+':'+role]=metrics(gs)
    for a,b in [('public-actor','public-rule'),('actor-first','public-rule'),('actor-first','public-actor')]:
        for role in [*ROLES,'combined']:result['paired'][a+' vs '+b+':'+role]=paired(g,a,b,None if role=='combined' else role)
    return result
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('input',type=Path);p.add_argument('--partial',action='store_true');p.add_argument('--archive',type=Path)
    a=p.parse_args();c,g,b=load(a.input);r=summary(c,g,b,a.partial)
    if a.archive:
        if not r['complete']:raise ValueError('Cannot archive partial grid as complete')
        with a.archive.open('xb') as f:f.write(gzip.compress(canonical(archive(c,g,b))+b'\n',mtime=0))
    print(json.dumps(r,indent=2))
