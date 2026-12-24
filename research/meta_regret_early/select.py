"""Registration metadata only. No battle outcomes read. Freeze exclusions + event splits."""
import json,hashlib,glob,re,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
W=HERE.parents[2]
P=W/'v2-meta-prior/research/meta_only'
sha=lambda b:hashlib.sha256(b).hexdigest()
def read(path): return json.loads(path.read_text())
prior=read(P/'observed-sets.json'); registry=read(P/'registration-teams.json')['teams']
id_=lambda s:re.sub('[^a-z0-9]','',str(s).lower())
dex={id_(set_[k]):fam for fam,x in prior['species'].items() for set_ in x['sets'] for k in ('species','formOnMega') if set_[k]}
def six(ary): return '|'.join(sorted(dex.get(id_(x),id_(x)) for x in ary))
excluded_sixes=set(); excluded_accounts=set(); sha_sources={}
files=[*sorted((W/'kirlia-v2-policy-lab/research').glob('*/*panel*.json')),
       W/'v2-reserve-support/research/replacement_lab/exclusions.json',
       W/'v2-meta-validation/out/meta-replica-teams.json',W/'v2-meta-validation/out/meta-verify-teams.json',
       W/'v2-preview-breadth/research/preview_breadth/panel.json']
for f in files:
 raw=f.read_bytes(); sha_sources[str(f.relative_to(W))]=sha(raw); x=json.loads(raw)
 if isinstance(x,dict):
  records=x.get('rosters',x.get('groups',x.get('rows',[])))
  for k in ('excludedSix','historical_doc_sixes'):
   for q in (x.get(k,[]) if isinstance(x.get(k,[]),list) else []):
    if isinstance(q,str) and len(re.split('[|/]',q))==6:excluded_sixes.add(six(re.split('[|/]',q)))
 else: records=x
 for r in records:
  if isinstance(r,str):
   if len(re.split('[|/]',r))==6:excluded_sixes.add(six(re.split('[|/]',r)))
   continue
  q=r.get('six') or r.get('family')
  if isinstance(q,str) and len(re.split('[|/]',q))==6:excluded_sixes.add(six(re.split('[|/]',q)))
  elif isinstance(r.get('team'),list) and len(r['team'])==6:
   excluded_sixes.add(six([m['species'] for m in r['team']]))
  if r.get('playerKey'):excluded_accounts.add(r['playerKey'])
  u=r.get('source','')
  if isinstance(u,str) and '/player/' in u:
   player=u.split('/player/')[1].split('/')[0].lower()
   excluded_accounts.add(sha(('kirlia/limitless-account/v1/'+player).encode())[:32])
# Prior terminal held, replacement, later meta and validation preview event populations excluded ENTIRELY from prospective tactical events.
excluded_events=set('6b232b570b0fde77631dfa92 6afff40aada8eea1c94ce8cc 6b240ad7d3a8bbad6366be01 6afff3f6e0b5cca158bb96d1 6b0698daada8eea1c94d233d 6b16324a10f9412be58b7a34 6b175cf213afd1a6745467a2 6b0cc4d0e0b5cca158bc0701 6b0cca30ada8eea1c94d5c1d 6b0d71a9ada8eea1c94d5fa8 6b0e28fee0b5cca158bc15e7 6b15a32dc7486bd27a15f315 6b16c9a913afd1a674545fdf 6b17385210f9412be58b825a'.split())
eligible=sorted(set(prior['events'])-excluded_events,key=lambda e:(prior['events'][e]['date'],e))
assert len(eligible)==11
split={e:('feasibility' if i<4 else 'calibration' if i<8 else 'assessment') for i,e in enumerate(eligible)}
def family(r):return six([s['family'] for s in r['sets']])
def overlap(a,b):return len(set(a.split('|'))&set(b.split('|')))
def tags(r):
 names=set(x['family'] for x in r['sets']); rows=[prior['species'][x['family']]['sets'][x['index']] for x in r['sets']]
 moves=set(id_(m) for row in rows for m in row['moves']); abil=set(id_(row['ability']) for row in rows)
 forms=set(id_(row['formOnMega']) for row in rows); items=set(id_(row['item']) for row in rows)
 o=set()
 for tag,match in [('commander',{'dondozo','tatsugiri'}<=names),('rain','drizzle'in abil),('sun','drought'in abil or 'charizardmegay'in forms),('snow','snowwarning'in abil or 'froslassmega'in forms),('sand','sandstream'in abil),('tailwind','tailwind'in moves),('trick-room','trickroom'in moves),('screens',{'reflect','lightscreen'}<=moves or 'auroraveil'in moves),('redirect',bool({'followme','ragepowder'}&moves)),('priority',bool({'fakeout','grassyglide','aquajet','bulletpunch','suckerpunch','iceshard','extremespeed','machpunch'}&moves)),('garchomp-Z','garchompmegaz'in forms),('scarf','choicescarf'in items),('pivot',bool({'uturn','partingshot','voltswitch'}&moves)),('setup',bool({'swordsdance','calmmind','dragondance','nastyplot','irondefense','quiverdance'}&moves))]:
  if match:o.add(tag)
 return sorted(o)
# Deterministic selection: highest placement from each event, second diverse
# via roster mechanic tags; ties by placing/account. No battle-derived criteria.
# Run chronological, no accounts reused, exclude exact prior six and near-copy
# five-of-six of prior/selected. If eligible <2 event unavailable, no replacement.
past=set(excluded_sixes); used_accounts=set(excluded_accounts); groups=[]; audit=[]; coverage={}
for e in eligible:
 pool=[r for r in registry if r['event']==e and r['placing'] is not None and r['placing']<=8]
 keep=[]; rejections={}
 for r in pool:
  key=family(r)
  why='account' if r['playerKey'] in used_accounts else 'past six >=5 overlap' if any(overlap(key,x)>=5 for x in past) else None
  if why:rejections[why]=rejections.get(why,0)+1
  else:keep.append(r)
 picked=[]
 for i in range(4):
  valid=[r for r in keep if r['playerKey'] not in used_accounts and not any(overlap(family(r),x)>=5 for x in past)]
  if not valid:break
  # First best placement; thereafter prefer new primary core mechanics within
  # partition, not low-frequency arbitrary substitutes.
  weight=lambda r:sum(1/(1+coverage.get((split[e],t),0)) for t in tags(r) if t not in ('priority','pivot','setup'))
  r=min(valid,key=lambda r:(r['placing'],r['playerKey'])) if i==0 else min(valid,key=lambda r:(-weight(r),r['placing'],r['playerKey']))
  picked.append(r);past.add(family(r));used_accounts.add(r['playerKey'])
  for t in tags(r):coverage[(split[e],t)]=coverage.get((split[e],t),0)+1
 audit.append({'event':e,'date':prior['events'][e]['date'],'title':prior['events'][e]['title'],'split':split[e],'eligibleTop8':len(pool),'passes':len(keep),'picked':len(picked),'rejections':rejections})
 for i in range(0,len(picked)-1,2):
  dyad=[]
  for r in picked[i:i+2]:
   rows=[prior['species'][x['family']]['sets'][x['index']] for x in r['sets']]
   dyad.append({'playerKey':r['playerKey'],'placing':r['placing'],'six':family(r),'refs':r['sets'],'tags':tags(r),'sourceSets':[{k:m[k] for k in ['species','item','ability','nature','moves','formOnMega','sp']} for m in rows]})
  groups.append({'id':e[-6:]+'-'+str(i//2+1),'event':e,'title':prior['events'][e]['title'],'date':prior['events'][e]['date'],'split':split[e],'teams':dyad,'source':prior['events'][e]['standings']})
# Fixed data-only prior: non-tactical events <= Dec10, selected preview accounts
# and old evaluated near-six exclusions. No algorithm outcome record included.
source=[]
for r in registry:
 if r['event'] in eligible or prior['events'][r['event']]['date']>'2026-12-10':continue
 if r['playerKey'] in used_accounts or any(overlap(family(r),x)>=5 for x in past):continue
 source.append(r)
out={'schema':'md-early-regret-top8-declared-v1','scope':'offline M-D evaluation only. Actual registered team fields; not actual observed outcomes or builds. Group selection metadata only.', 'excludedEvents':sorted(excluded_events),'exclusionSix':sorted(excluded_sixes),'exclusionAccounts':sorted(excluded_accounts),'exclusionArtifactSha256':sha_sources,'eventAudit':audit,'groups':groups,'sourcePrior':{'cutoff':'2026-12-10','events':sorted(set(r['event'] for r in source)),'n':len(source),'rows':source},'seedPlan':{'prefix':[27109,34019],'teacher':[15121,17389,19427,21601],'actual':[51031,53047,55073,57077]}}
Path(sys.argv[1]).write_text(json.dumps(out,separators=(',',':'))+'\n')
print('prior rows',len(source),'groups',len(groups),'excluded six',len(excluded_sixes))
for a in audit:print(a['split'],a['date'],a['title'],a['passes'],a['picked'])
for g in groups:print(g['split'],g['id'],[(t['placing'],t['tags']) for t in g['teams']])
