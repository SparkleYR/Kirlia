"""Conservative exact ordered pair gate; no combined-set or cross-group whitelist."""
import collections,gzip,hashlib,json,sys
from pathlib import Path
base=Path(sys.argv[1]);m=json.load(open(base/'manifest.json'));main=json.load(gzip.open(base/'first-attempt.json.gz','rt'));directed=json.load(open(base/'directed-first-attempt.json'));privacy=json.load(open(base/'hidden-preview-first-attempt.json'))
assert main['manifest_sha256']==directed['manifest']==privacy['manifest']==hashlib.sha256((base/'manifest.json').read_bytes()).hexdigest()
counts=collections.Counter();phases=collections.Counter();event_tags=collections.Counter();pairrows=collections.defaultdict(list);errors=[]

def record_phases(rows,kind):
 for row in rows:
  phases[kind+':phases']+=1;phases[kind+':views']+=sum(h is not None for h in row.get('view_hash',[]));phases[kind+':offered_raw']+=sum(row.get('menu_sizes',[]));phases[kind+':native_authority_only']+=sum(len(x) for x in row.get('authority_only',[]));phases[kind+':own_offer_only']+=sum(len(x) for x in row.get('own_offer_only',[]));phases[kind+':authority_exact_views']+=sum(not a and not b and n>0 for a,b,n in zip(row.get('authority_only',[]),row.get('own_offer_only',[]),row.get('menu_sizes',[])))
  for b in ('native','rust'):
   i=int(b=='rust');r=row.get('results',[None,None])[i]
   if r:
    phases[kind+':attempts:'+b]+=len(r['attempts']);phases[kind+':accepted:'+b]+=sum(x['kind']=='accepted' for x in r['attempts']);phases[kind+':unavailable:'+b]+=sum(x['kind']=='unavailable' for x in r['attempts'])
   if (not r) and row.get('errors',[None,None])[i]:
    e=row['errors'][i];ledger=e.get('attempts',[])
    phases[kind+':attempts:'+b]+=sum(map(len,ledger));phases[kind+':accepted:'+b]+=sum(x['kind']=='accepted' for rr in ledger for x in rr);phases[kind+':unavailable:'+b]+=sum(x['kind']=='unavailable' for rr in ledger for x in rr)

def events(row,kind):
 for line in row.get('terminal',{}).get('public',[]):
  for tag,needle in [('mega','|-mega|'),('commander','Commander'),('imprison','Imprison'),('protect','|move|'),('encore','Encore'),('weather','|-weather|'),('terrain','Terrain'),('tailwind','Tailwind'),('trickroom','Trick Room'),('forced_switch','|switch|')]:
   if needle in line and (tag!='protect' or '|Protect|' in line):event_tags[kind+':'+tag]+=1
for r in main['rows']:
 counts['base:'+r['status']]+=1;counts['paired:'+r['fork']['status']]+=1
 pairrows[tuple(r['team_hashes'])].append(r);record_phases(r['phases'],'base');events(r,'base')
 if r['status']!='complete':errors.append({'case':r['case'],'error':r.get('error'),'status':r['status']})
 if r['fork']['status']!='complete':errors.append({'case':r['case'],'fork_status':r['fork']['status'],'error':r['fork'].get('error')})
 for b in r['fork'].get('branches',[]):counts['candidate:'+b['status']]+=1;record_phases(b['phases'],'fork');events(b,'fork')
counts['unattempted_fork_candidates']=256-sum(v for k,v in counts.items() if k.startswith('candidate:'))
# Directed gate requires both seats and both actual (legit private update) modes;
# correct visible-disable alone isn't evidence of retry on this exact roster.
controls_ok=len(directed['rows'])==4 and all(r['status']=='complete accepted update parity' for r in directed['rows']) and len(privacy['rows'])==64 and all(r['status']=='complete' for r in privacy['rows'])
rows=[]
for p,cases in sorted(pairrows.items()):
 passed=len(cases)==2 and all(r['status']=='complete' and r['fork']['status']=='complete' and r['fork']['parent_unchanged'] for r in cases)
 rows.append({'team_hashes':p,'group':cases[0]['group'],'full_fork_complete':passed,'directed_privacy_gate':controls_ok,'eligible_for_offline_teacher_only':passed and controls_ok,'cases':[r['case'] for r in cases]})
summary={'manifest_sha256':main['manifest_sha256'],'first_attempts':dict(counts),'raw_ledger':dict(phases),'event_coverage_descriptive':dict(event_tags),'directed':dict(collections.Counter(r['status'] for r in directed['rows'])),'hidden_preview':dict(collections.Counter(r['status'] for r in privacy['rows'])),'all_controls_passed':controls_ok,'ordered_pair_scopes':len(rows),'qualified_ordered_pairs':sum(r['eligible_for_offline_teacher_only'] for r in rows),'qualified_pairs':rows,'failure_summary':errors,'wall_s':main['wall_s'],'artifacts_sha256':{f:hashlib.sha256((base/f).read_bytes()).hexdigest() for f in ('manifest.json','first-attempt.json.gz','directed-first-attempt.json','hidden-preview-first-attempt.json')}}
print(json.dumps(summary,indent=2))
