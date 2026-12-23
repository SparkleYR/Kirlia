"""Strict portable report for fixed four-shard 192-game actual arena holdout."""
import argparse,gzip,hashlib,json,math
from pathlib import Path
from statistics import mean
from collections import defaultdict
from recovery_availability_report import stats,interval,lat,key

ROOT=Path(__file__).resolve().parents[1]
META=json.loads((ROOT/'tests/fixtures/competitive/md-recovery-panel-v1.json').read_bytes())
REG=[r for r in META['rosters'] if r['primary']!='top']
SEEDS=[14051,15331];ROLES=['trainer','opponent'];ARMS=['stock-actor','remap-actor','stock-actor-first','remap-actor-first'];CORES=[4,5,6,7]


def expected():
    return [dict(roster=r['id'],event=r['event'],seed=s,role=role,arm=ARMS[(i+j+k+q)%4],bring=r['orders'][(i+j)%2],core=CORES[i%4]) for i,r in enumerate(REG) for j,s in enumerate(SEEDS) for k,role in enumerate(ROLES) for q in range(4)]


def jsonlines(p):
    op=gzip.open if p.suffix=='.gz' else open
    with op(p,'rt',encoding='utf-8') as f:return [json.loads(l) for l in f if l.strip()]


def load(path):
    if path.is_file():
        with gzip.open(path,'rt',encoding='utf-8') as f:p=json.load(f)
        if p['schema']!='recovery-slot-holdout-archive-v1':raise ValueError('Archive schema')
        return p['headers'],p['games'],p['attempts']
    headers=[];rows=[];attempts=[]
    for c in CORES:
        p=path/f'{c}.jsonl'
        if not p.exists():continue
        h,*r=jsonlines(p);headers.append(h);rows.extend(r)
        ap=path/f'{c}.jsonl.attempts.jsonl'
        if ap.exists():attempts.extend(jsonlines(ap))
    return headers,rows,attempts


def source_check(c):
    for name,h in c['source_hashes'].items():
        p=ROOT/name;b=p.read_bytes()
        if p.suffix in ('.cjs','.js','.py','.json','.toml','.txt'):b=b.replace(b'\r\n',b'\n')
        if hashlib.sha256(b).hexdigest()!=h:raise ValueError('Frozen source mismatch: '+name)


def verify(headers,rows,attempts,partial=False,check_sources=False):
    plan=expected();exp={key(p):p for p in plan};g={key(r):r for r in rows}
    if len(exp)!=192 or len(g)!=len(rows) or not set(g)<=set(exp):raise ValueError('Invalid holdout cell grid')
    if not headers:raise ValueError('No shard headers')
    c={k:v for k,v in headers[0].items() if k!='shard'}
    if c['schema']!='recovery-slot-holdout-v1' or c['plan']!=plan or c['ids']!=[r['id'] for r in REG] or c['seeds']!=SEEDS or c['arms']!=ARMS or c['roles']!=ROLES or c['cores']!=CORES or c['deadline_ms']!=3000 or c['native_ceiling']!=480 or c['panel_sha']!=META['sha256']:raise ValueError('Changed frozen contract')
    if len({h['shard'] for h in headers})!=len(headers) or any({k:v for k,v in h.items() if k!='shard'}!=c or h['shard'] not in CORES for h in headers):raise ValueError('Different shard contract')
    if check_sources:source_check(c)
    by=defaultdict(list)
    for a in attempts:
        k=key(a)
        if k not in exp or any(a[f]!=exp[k][f] for f in exp[k]) or a['attempt']!=1:raise ValueError('Unregistered attempt or retry')
        log=by[k]
        if (a['status']=='started' and log) or (a['status']!='started' and (log!=['started'] or a['status'] not in ('complete','failed'))):raise ValueError('Invalid start/end sequence')
        log.append(a['status'])
    failed=[]
    for k,r in g.items():
        if any(r[f]!=exp[k][f] for f in exp[k]) or r['attempt']!=1 or by[k]!=['started','complete' if r['complete'] else 'failed']:raise ValueError('Result/attempt mismatch')
        if not r['complete'] or not r['replay_verified']:failed.append(r);continue
        if r['score'] not in (0,.5,1) or r['trainer_score'] not in (0,.5,1) or r['score']!=(r['trainer_score'] if r['role']=='trainer' else 1-r['trainer_score']) or len(r['preview_commands'])!=2:raise ValueError('Native outcome mismatch')
        d=r['decisions'];rev=[v['revision'] for v in d]
        if not rev or rev!=sorted(set(rev)):raise ValueError('Decision revision mismatch')
        for v in d:
            if v['decision_budget_ms']!=3000 or v['native_ceiling']!=480 or not 0<=v['native_calls']<=480 or (v['first_valid_ms'] is None)!=bool(v['generic_fallback']) or v['first_valid_ms'] is not None and not 0<=v['first_valid_ms']<3000 or v['final_ms']>=3000 and not v['expired'] or v['changed_from_actor'] and not v['completed_batches']:raise ValueError('Integrity failure')
            if v.get('slot_remap_selected') and (not v.get('slot_remap_eligible') or v['generic_fallback'] or not(v.get('slot_remap_seed_rows',0) or v.get('slot_remap_verifier_rows',0))):raise ValueError('Selected remap without mapping proof')
    if len(g)!=192 or failed or len(headers)!=4 or any(by[k]!=['started','complete'] for k in exp):
        if not partial:raise ValueError(f'Incomplete campaign: {len(g)}/192 recorded, {len(failed)} failed')
        return dict(recorded=len(g),verified_terminal=len(g)-len(failed),failed=len(failed),started=len(by),gate=False)
    return g


def summarize(rows):
    x=stats(rows);ds=[d for r in rows for d in r['decisions']]
    x.update(remap_eligible=sum(bool(d.get('slot_remap_eligible')) for d in ds),remap_selected=sum(bool(d.get('slot_remap_selected')) for d in ds),
             remap_seed_rows=sum(d.get('slot_remap_seed_rows',0) for d in ds),remap_verifier_rows=sum(d.get('slot_remap_verifier_rows',0) for d in ds),inverse_rows=sum(d.get('slot_inverse_rows',0) for d in ds),inverse_rejected=sum(bool(d.get('slot_inverse_rejected')) for d in ds))
    return x


def summary(g):
    if not isinstance(g,dict) or not all(isinstance(k,tuple) for k in g):return g
    rows=list(g.values());arms={a:summarize([r for r in rows if r['arm']==a]) for a in ARMS};paired={}
    for mode in ('actor','actor-first'):
        a,b='stock-'+mode,'remap-'+mode;dr=defaultdict(list);de=defaultdict(list);sr=defaultdict(list);se=defaultdict(list);diff=[];opened=transcripts=0
        for r in rows:
            if r['arm']!=a:continue
            s=g[key({**r,'arm':b})]
            if r['preview_commands']!=s['preview_commands']:raise ValueError('Different paired brings')
            delta=s['score']-r['score'];diff.append(delta);dr[r['roster']].append(delta);de[r['event']].append(delta)
            service=lambda q:mean(not v['generic_fallback'] for v in q['decisions']);d=service(s)-service(r);sr[r['roster']].append(d);se[r['event']].append(d)
            opened+=r['decisions'][0]['command_sha']!=s['decisions'][0]['command_sha'];transcripts+=r['transcript_sha']==s['transcript_sha']
        x,y=arms[a],arms[b]
        gate=y['remap_selected']>0 and y['fallback']<x['fallback'] and y['wins']>=x['wins'] and not y['late_unmarked']
        paired[mode]=dict(gate_met=gate,availability_only=True,strategic_promotion=False,better=sum(v>0 for v in diff),worse=sum(v<0 for v in diff),equal=sum(v==0 for v in diff),
                          roster_delta_ci=interval(dr),event_delta_ci=interval(de),roster_service_ci=interval(sr),event_service_ci=interval(se),first_command_changes=opened,identical_transcripts=transcripts)
    return dict(recorded=192,verified_terminal=192,failed=0,arms=arms,paired=paired,
                by_roster={r['id']:{a:summarize([t for t in rows if t['roster']==r['id'] and t['arm']==a]) for a in ARMS} for r in REG},
                by_role={role:{a:summarize([t for t in rows if t['role']==role and t['arm']==a]) for a in ARMS} for role in ROLES},
                by_core={core:{a:summarize([t for t in rows if t['core']==core and t['arm']==a]) for a in ARMS} for core in CORES})


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('input',type=Path);p.add_argument('--partial',action='store_true');p.add_argument('--check-sources',action='store_true');p.add_argument('--archive',type=Path);a=p.parse_args()
    headers,rows,attempts=load(a.input);g=verify(headers,rows,attempts,a.partial,a.check_sources);out=summary(g)
    if a.archive:
        if out.get('verified_terminal')!=192:raise ValueError('Do not archive incomplete release evidence')
        content=json.dumps(dict(schema='recovery-slot-holdout-archive-v1',headers=headers,games=rows,attempts=attempts),separators=(',',':'),allow_nan=False).encode()
        with a.archive.open('xb') as f:f.write(gzip.compress(content,mtime=0))
    print(json.dumps(out,indent=2))
