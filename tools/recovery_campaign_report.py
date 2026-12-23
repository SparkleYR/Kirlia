"""Strict complete-grid offline benchmark report and resumable sanitized checkpoints."""
from __future__ import annotations
import argparse, gzip, hashlib, json, math, random, statistics
from collections import Counter, defaultdict
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
META=json.loads((ROOT/'tests/fixtures/competitive/md-recovery-panel-v1.json').read_bytes())
PIN=json.loads((ROOT/'tests/fixtures/competitive/md-postgame-entry-clock-v1.json').read_bytes())
ARMS=('forecast-actor','lean-search','lean-actor','independent','public-actor','public-actor-first')
SEEDS=(27449,28901);REFS=('defensive','independent');CLOCKS=(3000,18000);CAP=480
IDS=[r['id'] for r in META['rosters']];N=1296
def key(g):return tuple(g[k] for k in ('roster','deadline','seed','seat','reference','arm'))
def expected():
 out={}
 for d in CLOCKS:
  for r,row in enumerate(META['rosters']):
   for j,seed in enumerate(SEEDS):
    for seat in (1,2):
     alt=(r+j+seat)%2
     for ref in REFS if d==3000 else (REFS[alt],):
      for arm in ARMS:out[(row['id'],d,seed,seat,ref,arm)]=(row['orders'][alt],('3614','1645')[alt])
 return out
def finite(x):return type(x) in (int,float) and math.isfinite(x) and x>=0
def hexhash(x):return isinstance(x,str) and len(x)==64 and all(c in '0123456789abcdef' for c in x)
def canonical(x):return json.dumps(x,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
def strict(raw):
 def unique(rows):
  out={}
  for k,v in rows:
   if k in out:raise ValueError('duplicate JSON key')
   out[k]=v
  return out
 return json.loads(raw,object_pairs_hook=unique,parse_constant=lambda x:(_ for _ in ()).throw(ValueError('nonfinite JSON')))
def archive(c,g,a):
 p={'contract':c,'games':g,'attempts':a};return {'schema':'kirlia-recovery-clock-archive-v1','payload_sha256':hashlib.sha256(canonical(p)).hexdigest(),'payload':p}
def load(path):
 if path.is_file():
  a=strict(gzip.decompress(path.read_bytes()));p=a['payload']
  if a['schema']!='kirlia-recovery-clock-archive-v1' or hashlib.sha256(canonical(p)).hexdigest()!=a['payload_sha256']:raise ValueError('payload digest')
  return p['contract'],p['games'],p['attempts']
 c=strict((path/'contract.json').read_bytes());games=[];attempts=[]
 for f in sorted(path.glob('*/*.json')):
  g=strict(f.read_bytes());dest=path/g['roster']/('_'.join(str(g[k]) for k in ('deadline','seed','seat','reference','arm'))+'.json')
  if f!=dest:raise ValueError('misnamed scheduled row')
  games.append(g)
 for i in range(4):
  f=path/f'attempts-{i}.jsonl'
  if f.exists():
   for line in f.read_bytes().splitlines():
    a=strict(line)
    if IDS.index(a['roster'])%4!=i:raise ValueError('wrong CPU shard')
    attempts.append(a)
 return c,games,attempts
def check(c,games,attempts,partial=False):
 exp=expected();g={key(x):x for x in games}
 if len(exp)!=N or len(g)!=len(games) or not set(g)<=set(exp) or not partial and set(g)!=set(exp):raise ValueError(f'incomplete, duplicate or unregistered terminal grid: {len(g)}/{N}')
 assert c['schema']=='kirlia-recovery-clock-v1' and c['panel_sha256']==META['sha256'] and c['model']==PIN['model_id'] and c['simulator']==PIN['simulator'] and c['model_manifest_sha256']==PIN['manifest_sha256']
 assert c['cells']==N and c['cap']==CAP and tuple(c['seeds'])==SEEDS and tuple(c['clocks'])==CLOCKS and tuple(c['arms'])==ARMS and tuple(c['refs'])==REFS
 assert hexhash(c['database_sha256']) and all(hexhash(x) for x in c['source_hashes'].values())
 assert {'tools/recovery_campaign.cjs','tools/recovery_campaign_policy.cjs','tools/recovery_decision.cjs','tools/recovery_actor_policy.cjs','tools/recovery_projection.cjs','tools/recovery_actions.cjs'}<=set(c['source_hashes'])
 for k,row in g.items():
  assert row['complete'] and row['replay_verified'] and (row['lead'],row['own_order'])==exp[k] and row['score'] in (0,.5,1) and row['turns']>=1 and row['requests']>=2 and hexhash(row['transcript_sha256'])
  assert len(row['replacements'])==2 and all(type(x) is int and x>=0 for x in row['replacements'])
  assert all(finite(row[x]) for x in ('wall_ms','replay_ms','node_cpu_ms')) and all(finite(v) for v in row['setup'].values())
  for ds in (row['decisions'],row['reference_decisions']):
   rev=[d['revision'] for d in ds];assert rev==sorted(set(rev)) and all(0<r<row['requests'] for r in rev)
   for d in ds:
    assert type(d['native_calls']) is int and 0<=d['native_calls']<=CAP and hexhash(d['context_sha256']) and hexhash(d['choice_sha256'])
    assert all(finite(d[x]) for x in ('final_ms','controller_return_ms','retirement_ms'))
    assert (d['first_valid_ms'] is None)==bool(d['generic_fallback'])
    assert d['first_valid_ms'] is None or finite(d['first_valid_ms']) and d['first_valid_ms']<row['deadline']
    assert d['fallback_kind'] in ('public-rule','first-legal') if d['generic_fallback'] else d['fallback_kind'] is None
    assert d.get('deadline_ms',d.get('decision_budget_ms'))==row['deadline']
    assert all(finite(v) for v in d.get('phase_ms',{}).values())
  assert len(row['decisions'])+row['replacements'][row['seat']-1]<=row['requests']-1
  assert len(row['reference_decisions'])+row['replacements'][2-row['seat']]<=row['requests']-1
 by=defaultdict(list)
 for a in attempts:
  k=key(a);assert k in exp and (a['lead'],a['own_order'])==exp[k] and type(a['attempt']) is int and a['attempt']>=1
  z=by[(k,a['attempt'])]
  if a['status']=='started':assert not z
  else:assert len(z)==1 and z[0]['status']=='started' and a['status'] in ('complete','failed')
  z.append(a)
 for k in set(t[0] for t in by):
  n=sorted(t[1] for t in by if t[0]==k);assert n==list(range(1,len(n)+1))
  done=[z for t,z in by.items() if t[0]==k and len(z)==2 and z[1]['status']=='complete'];assert len(done)<=1
  if done:assert k in g
 assert all(any(t[0]==k and len(z)==2 and z[1]['status']=='complete' for t,z in by.items()) for k in g)
 return g,by
def lat(x):return {'n':len(x),'p50':round(statistics.median(x),2),'p95':round(sorted(x)[math.ceil(.95*len(x))-1],2)} if x else {'n':0,'p50':None,'p95':None}
def metrics(gs,side='decisions'):
 ds=[d for g in gs for d in g[side]];miss=[d for d in ds if d['generic_fallback']];first=[d['first_valid_ms'] for d in ds if d['first_valid_ms'] is not None]
 deadline=gs[0]['deadline']
 def streak(g):
  a=b=0
  for d in g[side]:a=a+1 if d['generic_fallback'] else 0;b=max(a,b)
  return b
 phases=sorted({k for d in ds for k in d.get('phase_ms',{})})
 return dict(games=len(gs),wins=sum(g['score']==(1 if side=='decisions' else 0) for g in gs),losses=sum(g['score']==(0 if side=='decisions' else 1) for g in gs),draws=sum(g['score']==.5 for g in gs),score=sum(g['score'] if side=='decisions' else 1-g['score'] for g in gs),decisions=len(ds),computed=len(first),fallback=len(miss),fallback_kind=dict(Counter(d['fallback_kind'] for d in miss)),fallback_reason=dict(Counter(d.get('reason') for d in miss)),
 zero_native_fallback=sum(d['native_calls']==0 for d in miss),longest_miss_streak=max(streak(g) for g in gs),first_ms=lat(first),final_ms=lat([d['final_ms'] for d in ds]),return_ms=lat([d['controller_return_ms'] for d in ds]),retirement_ms=lat([d['retirement_ms'] for d in ds]),service={str(t):sum(x<t for x in first) for t in sorted(set((250,500,1000,2000,3000,deadline)))},
 late_return=sum(d['controller_return_ms']>=deadline for d in ds),expired=sum(bool(d['expired']) for d in ds),native_calls=sum(d['native_calls'] for d in ds),native_lower_bounds=sum(bool(d.get('count_lower_bound',d.get('cutoff_lower_bound'))) for d in ds),stage=dict(Counter(d.get('stage') for d in ds)),changes=sum(bool(d.get('changed_from_actor')) for d in ds),batches=sum(d.get('completed_batches',0) for d in ds),phase_ms={k:lat([d['phase_ms'][k] for d in ds if k in d.get('phase_ms',{})]) for k in phases},setup_ms=lat([g['setup']['total_ms'] for g in gs]),node_cpu_ms=lat([g['node_cpu_ms'] for g in gs]),wall_ms=lat([g['wall_ms'] for g in gs]))
def ci(values,cluster):
 # Cluster by independently selected registration and organizer, not turn.
 items=list(cluster.values());rng=random.Random(27449);sums=[sum(values[k] for k in group) for group in items];sizes=[len(x) for x in items];draws=[]
 for _ in range(6000):
  a=rng.choices(range(len(items)),k=len(items));draws.append(100*sum(sums[i] for i in a)/sum(sizes[i] for i in a))
 draws.sort();return [round(draws[149],2),round(draws[5849],2)]
def paired(g,deadline,old,new):
 vals=defaultdict(list);event={r['id']:r['event'] for r in META['rosters']};changes=common=0;better=worse=equal=0
 for k,a in g.items():
  if k[1]!=deadline or k[-1]!=old:continue
  b=g[(*k[:-1],new)];delta=b['score']-a['score'];vals[k[0]].append(delta);better+=delta>0;worse+=delta<0;equal+=delta==0
  x={d['context_sha256']:d['choice_sha256'] for d in a['decisions']};y={d['context_sha256']:d['choice_sha256'] for d in b['decisions']};over=set(x)&set(y);common+=len(over);changes+=sum(x[h]!=y[h] for h in over)
 v={k:statistics.mean(x) for k,x in vals.items()};clusters=defaultdict(list)
 for k in v:clusters[event[k]].append(k)
 return dict(pairs=better+worse+equal,better=better,worse=worse,equal=equal,delta_pp=100*statistics.mean(v.values()),roster95_pp=ci(v,{x:[x] for x in v}),event95_pp=ci(v,clusters),roster_delta_pp={k:100*x for k,x in v.items()},same_context_decisions=common,changed_same_context_actions=changes)
def report(c,games,attempts,partial=False):
 g,by=check(c,games,attempts,partial=partial)
 r={'complete':len(g)==N,'terminal_rows':len(g),'expected':N,'attempts':dict(Counter(z[-1]['status'] if len(z)==2 else 'interrupted' for z in by.values()))}
 if len(g)!=N:return r # no efficacy statistics from incomplete campaigns
 r['by_budget']={}
 for d in CLOCKS:
  rows=[x for x in games if x['deadline']==d];arm_rows=lambda a:[x for x in rows if x['arm']==a]
  pairs=[('forecast-actor',a) for a in ARMS if a!='forecast-actor']+[('lean-search','lean-actor'),('public-actor','public-actor-first')]
  groups={'all':{a:metrics(arm_rows(a)) for a in ARMS},'reference':{a:metrics(arm_rows(a),'reference_decisions') for a in ARMS},'paired':{a+'->'+b:paired(g,d,a,b) for a,b in pairs}}
  for tag in sorted(set(t for r in META['rosters'] for t in r['tags'])):
   ids={r['id'] for r in META['rosters'] if tag in r['tags']};groups['tag:'+tag]={a:metrics([x for x in arm_rows(a) if x['roster'] in ids]) for a in ARMS}
  for ref in REFS:groups['ref:'+ref]={a:metrics([x for x in arm_rows(a) if x['reference']==ref]) for a in ARMS}
  for seat in (1,2):groups['seat:'+str(seat)]={a:metrics([x for x in arm_rows(a) if x['seat']==seat]) for a in ARMS}
  r['by_budget'][str(d)]=groups
 return r
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('source',type=Path);p.add_argument('--pack',type=Path);p.add_argument('--partial',action='store_true');a=p.parse_args();c,g,t=load(a.source);r=report(c,g,t,a.partial)
 if a.pack:
  with a.pack.open('xb') as f:f.write(gzip.compress(canonical(archive(c,g,t)),mtime=0))
 print(json.dumps(r,indent=2,allow_nan=False))
