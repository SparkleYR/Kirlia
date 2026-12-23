"""Produce the prospective report; refuse partial, duplicate, unverified or unregistered results."""
import argparse, collections, hashlib, json, math, random, statistics, sys, gzip
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def ordered(o):return json.dumps(o,sort_keys=True,separators=(',',':'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def ok(x,msg):
 if not x:raise ValueError(msg)
def pct(xs,q):return sorted(xs)[max(0,math.ceil(q*len(xs))-1)] if xs else None
def key(v):return (v['id'],v['seed'],v['seat'],v['ref'],v['arm'])
def ci(u,seed=40321):
 vals=[statistics.mean(u[k]) for k in sorted(u)]
 # Stratified comparison has equal game weight per roster; resample clusters and retain all rows.
 rng=random.Random(seed);v=[]
 for _ in range(10000):
  sel=rng.choices(sorted(u),k=len(u));n=sum(len(u[k]) for k in sel)
  v.append(sum(sum(u[k]) for k in sel)/n)
 return [round(100*pct(v,q),2) for q in (.025,.975)]
def capture(d):
 n=len(d);v=lambda field:[r[field] for r in d if r.get(field) is not None]
 return {'requested':n,'fallback':sum(r['generic_fallback'] for r in d),'fallback_zero_native':sum(r['generic_fallback'] and r['native_calls']==0 for r in d),
  'expire':sum(r['expired'] for r in d),'native_calls':sum(v('native_calls')),'native_lower_bound':sum(bool(r.get('cutoff_lower_bound') or r.get('count_lower_bound')) for r in d),
  'first_ms_p50_p95':[round(pct(v('first_valid_ms'),q),1) if v('first_valid_ms') else None for q in (.5,.95)],
  'final_ms_p50_p95':[round(pct(v('final_ms'),q),1) for q in (.5,.95)],'return_ms_p95':round(pct(v('elapsed_ms'),.95),1),'returns_ge_deadline':sum(t>=3000 for t in v('elapsed_ms')),
  'completed_grids':sum(r['stage']=='progress-grid' for r in d),'changed_from_actor':sum(r['changed_from_actor'] for r in d)}
def per(rows,which):
 ds=[d for r in rows for d in r["decisions"]]
 return {'games':len(rows),'wins':sum(r['score']==1 for r in rows),'losses':sum(r['score']==0 for r in rows),'draws':sum(r['score']==.5 for r in rows),'score':sum(r['score'] for r in rows),'win_pct':round(100*sum(r['score']==1 for r in rows)/len(rows),2),
        'policy':capture(ds),'reference':capture([d for r in rows for d in r['reference']]),'cpu_game_p50_p95_ms':[round(pct([r['tree_cpu_ms'] for r in rows],q),1) for q in (.5,.95)],
        'wall_game_p50_p95_ms':[round(pct([r['process_ms'] for r in rows],q),1) for q in (.5,.95)],'boot_p50_p95_ms':[round(pct([r['bot_setup_ms'] for r in rows],q),1) for q in (.5,.95)]}
def checked_sources(header,allow_public_generator=False):
 # The sealed panel and ALL runtime files must match byte for byte. The
 # publication-only rewrite replaced the generator's private exclusion strings
 # by equivalent five-species signatures. It is never loaded by a decision.
 offline_generator='tools/progress_holdout_panel.cjs'
 for p,h in header['source_hashes'].items():
  actual=sha(ROOT/p)
  if allow_public_generator and p==offline_generator and h=='208afb05a0e5e697495c517de89eff674d08347d86baadb39d96f168ec033f49' and actual=='945c472bdc467f64935b9038efc931b6cd29e0040d3f22d9bdf717b476777f6a':continue
  ok(actual==h,'Measured bytes changed: '+p)
def analyze(header,rows,marks,strict_sources=False):
 m=json.loads((ROOT/'tests/fixtures/competitive/md-progress-holdout-v1.json').read_text()); rosters={r['id']:r for r in m['registrations']};grid=header['grid']
 expected={(i,seed,seat,ref,arm) for i in rosters for seed in (31517,40231) for seat in (1,2) for ref in ('public-actor','independent') for arm in ('actor','progress')}
 ok({key(c) for c in grid}==expected and len(grid)==len(expected),'invalid factorial grid');ok(header['panel_sha']==m['sha256'] and len(set(r['family'] for r in m['registrations']))==len(rosters),'roster integrity')
 if strict_sources:checked_sources(header,allow_public_generator=strict_sources=='runtime')
 planned={key(c):c for c in grid};seen=set()
 for r in rows:
  k=key(r);ok(k not in seen and k in planned,'Duplicate/unplanned result');seen.add(k)
  ok(r['complete'] and r.get('replay_verified') and r['attempt']==1,'Incomplete or unverified match')
  ok(all(r[n]==v for n,v in planned[k].items()) and r['score'] in [0,.5,1] and r['winner']=={0:'Reference',.5:'draw',1:'Practice'}[r['score']],'Cell terminal mismatch')
  for role in ('decisions','reference'):
   d=r[role];ok(d and len(d)==len({z['revision'] for z in d}),'Empty or duplicate journal')
   for z in d:
    ok(z['generic_fallback']==(z['first_valid_ms'] is None) and (z['first_valid_ms'] is None or 0<=z['first_valid_ms']<3000 and z['first_valid_ms']<=z['final_ms']) and 0<=z['native_calls']<=480,'Clock or cap')
    if z.get('changed_from_actor'):ok(z.get('completed_batches',0)>0,'Change without a finished grid')
    ok(z['elapsed_ms']>=0 and z['final_ms']>=0,'Invalid elapsed')
 ok(seen==expected,f'Incomplete campaign {len(seen)} / {len(expected)}; no win-rate report')
 for k in expected:
  mk=[x for x in marks if key(x['cell'])==k]
  ok(len(mk)==2 and [v['state'] for v in mk]==['started','complete'] and all(v['attempt']==1 for v in mk),'Attempt ledger mismatch')
 ok(len(marks)==2*len(expected),'Extra attempt')
 rmap={key(r):r for r in rows}; pairs=[(r,rmap[(*key(r)[:-1],'progress')]) for r in rows if r['arm']=='actor']
 er=collections.defaultdict(list);rr=collections.defaultdict(list);matched=changed=firstopen=full=0
 for old,new in pairs:
  delta=new['score']-old['score'];rr[old['id']].append(delta);er[rosters[old['id']]['event']].append(delta)
  om={d['context']:d for d in old['decisions']};nm={d['context']:d for d in new['decisions']};common=om.keys() & nm.keys()
  matched+=len(common);changed+=sum(om[k]['choice']!=nm[k]['choice'] for k in common);firstopen+=old['decisions'][0]['choice']!=new['decisions'][0]['choice']
  full+=old['transcript_sha']==new['transcript_sha']
 aggregate={a:per([v for v in rows if v['arm']==a],a) for a in ['actor','progress']};delta=100*statistics.mean(n['score']-b['score'] for b,n in pairs)
 def split(f):
  g=collections.defaultdict(list)
  for b,n in pairs:
   for k in f(b):g[str(k)].append([b['score'],n['score']])
  return {k:{'per_arm':len(p),'baseline_score':sum(a for a,b in p),'challenger_score':sum(b for a,b in p),'better':sum(b>a for a,b in p),'worse':sum(b<a for a,b in p)} for k,p in sorted(g.items())}
 ref=split(lambda r:[r['ref']]);ci_roster,ci_event=ci(rr),ci(er)
 # Prospectively sealed analysis retains all eight; separate post-seal historical-source sensitivity.
 extra=json.loads((ROOT/'research/progress/published-overlap.json').read_text())
 strict_ids={v['id'] for v in extra['checks'] if v['maximum']<5};sp=[(a,b) for a,b in pairs if a['id'] in strict_ids];sr=collections.defaultdict(list);se=collections.defaultdict(list)
 for a,b in sp:sr[a['id']].append(b['score']-a['score']);se[rosters[a['id']]['event']].append(b['score']-a['score'])
 sensitivity={'rosters':len(strict_ids),'pairs':len(sp),'baseline_score':sum(a['score'] for a,b in sp),'challenger_score':sum(b['score'] for a,b in sp),'delta_pp':round(100*statistics.mean(b['score']-a['score'] for a,b in sp),2),'roster_interval':ci(sr),'event_interval':ci(se),'excluded_post_seal':[r for r in rosters if r not in strict_ids]}
 return {'schema':'offline-tactical-progress-result-v1','verified':len(rows),'panel_sha':m['sha256'],'candidate_freeze':header['candidate_freeze'],'source_manifest_sha':hashlib.sha256(ordered(header['source_hashes']).encode()).hexdigest(),'arms':aggregate,
 'paired':{'pairs':len(pairs),'delta_pp':round(delta,2),'better':sum(n['score']>b['score'] for b,n in pairs),'worse':sum(n['score']<b['score'] for b,n in pairs),'equal':sum(n['score']==b['score'] for b,n in pairs),'roster_interval':ci_roster,'event_interval':ci_event,'changed_same_context':changed,'comparable':matched,'opening_changed':firstopen,'same_transcript':full},
 'historical_sensitivity_not_primary':sensitivity,'by_roster':split(lambda r:[r['id']]),'by_event':split(lambda r:[rosters[r['id']]['event']]),'by_seat':split(lambda r:[r['seat']]),'by_reference':ref,'by_tag_overlapping':split(lambda r:rosters[r['id']]['tags']),
 'strategic_gate_all_lower_bounds_positive_and_no_strata_regression_and_no_service_regression':bool(ci_roster[0]>0 and ci_event[0]>0 and all(v['challenger_score']>=v['baseline_score'] for v in ref.values()) and aggregate['progress']['policy']['fallback']/aggregate['progress']['policy']['requested']<=aggregate['actor']['policy']['fallback']/aggregate['actor']['policy']['requested'])}
def read(dir):
 heads=[];rows=[];marks=[]
 for i in range(4):
  with (dir/f'{i}.jsonl').open() as f:h=json.loads(next(f));rows.extend(map(json.loads,f));heads.append(h)
  with (dir/f'{i}.attempts.jsonl').open() as f:marks.extend(map(json.loads,f))
  ok(h['shard']==i and h['cpus']==[i],'Incorrect CPU affinity')
 ok(len({ordered({k:v for k,v in h.items() if k not in ['shard','cpus']}) for h in heads})==1,'Nonidentical contracts')
 return heads[0],rows,marks
def main():
 p=argparse.ArgumentParser();p.add_argument('path',type=Path);g=p.add_mutually_exclusive_group();g.add_argument('--strict-sources',action='store_true');g.add_argument('--verify-runtime-sources',action='store_true');p.add_argument('--bundle',type=Path);a=p.parse_args()
 if a.path.is_dir():h,r,m=read(a.path)
 else:
  with gzip.open(a.path,'rt') as f:x=json.load(f);h,r,m=x['header'],x['rows'],x['marks']
 summary=analyze(h,r,m,'runtime' if a.verify_runtime_sources else a.strict_sources)
 if a.bundle:
  with a.bundle.open('xb') as out:out.write(gzip.compress((ordered({'header':h,'rows':r,'marks':m})+'\n').encode(),mtime=0))
 print(json.dumps(summary,indent=2,allow_nan=False))
if __name__=='__main__':main()
