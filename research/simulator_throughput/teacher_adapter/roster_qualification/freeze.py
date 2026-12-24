"""Seal only initial feasibility exports and mechanics protocol before any game."""
import hashlib,json,sys,itertools
from pathlib import Path

HERE=Path(__file__).resolve().parent
PARENT=HERE.parent
sys.path.insert(0,str(PARENT))
from adapter import team_key, PIN, EXTENSION_SHA
from policy import POLICY_VERSION
from retry import RETRY_VERSION
EXPECTED_SHA="ac0c68e5c06f73972e7b19c40c7a81f725f5c9901cce8aeb370da95b1af89812"
IDS=("3f0c28-1","3f0c28-2","4d5c33-1","4d5c33-2","4d5d7f-1","4d5d7f-2","4d4ca6-1","4d4ca6-2")
SEEDS=(61333,64103) # no overlap with engine's prefix, teacher, actual seeds
sha=lambda x:hashlib.sha256(x).hexdigest()
p=Path(sys.argv[1]);raw=p.read_bytes();assert sha(raw)==EXPECTED_SHA
prior=json.loads(raw);assert prior['native']==PIN
sets=[];cases=[];groups=[]
for i,gid in enumerate(IDS):
 g=next(g for g in prior['groups'] if g['id']==gid);assert g['split']=='feasibility'
 group={k:g[k] for k in ('id','event','title','date','split')};groups.append(group)
 for j,t in enumerate(g['teams']):
  for v in t['variants']:
   paste=v['paste'];assert sha(paste.encode())==v['sha256']
   sets.append(dict(group=gid,registration=j,variant=v['variant'],hash=v['sha256'],key=team_key(paste),paste=paste,public_placing=t['placing'],family_six=t['six'],base_ability_assumptions=v['baseAbilityAssumptions'],canonical_form_mappings=v['canonicalFormMappings']))
 for v0,v1,order,seedidx in itertools.product(range(2),repeat=4):
  s=SEEDS[seedidx]
  vids=[v0,v1];regs=[0,1] if order==0 else [1,0]
  ss=[next(r for r in sets if r['group']==gid and r['registration']==j and r['variant']==vids[j]) for j in regs]
  # All six covered across preview layouts. Special fixed coverage bring
  # explicitly exercises Commander and Farigiraf: not a strength claim.
  preview=(['team 1234','team 1234'] if seedidx==0 else ['team 3456','team 3456'])
  if gid=='4d5c33-2' and seedidx==1:preview=['team 4635','team 4365']
  if order:preview.reverse()
  cases.append(dict(id=f'{gid}-v{v0}{v1}-seat{order}-seed{s}',group=gid,variants=[v0,v1],order=order,seed_index=seedidx,seed=[2701+i,s,129+order,(s+v0*671+v1*157+i*19)%65536],branch_seed=[4321+i,(s+3239)%65536,31+v0,(s*3+v1*127)%65536],team_hashes=[x['hash'] for x in ss],preview=preview,branch_turn=1 if seedidx==0 else 2,focus=order,policy_salt=71921+i*853+seedidx*271))
m=dict(schema='md-teacher-exact-feasibility-mechanics-v1',source_export_sha256=EXPECTED_SHA,native=PIN,extension_sha256=EXTENSION_SHA,retry=RETRY_VERSION,policy=POLICY_VERSION,scope='mechanics parity only, eight feasibility dyads, all within-dyad 2x2 hidden variants, both ordered seats, two seeds; no calibration/assessment metadata or outcomes',groups=groups,teams=sets,cases=cases,phase_limit=220,submission_cap=480,mechanics_seconds=120,paired_fork_rule='first clean ordinary root with turn>=branch_turn; same independent roll_seed two candidate raw alternatives; opposite fixed; baseline policy command and first different raw offer; unavailable root discards entire paired block, never relabel; no partial terminal labels; all actual commands, update retries, rejections recorded; no policy authority or hidden mask',directed_imprison=dict(group='4d5c33-2',variants=[0,0],both_orders=True,seed=[81,243,729,5129],preview=['team 2314','team 4312'],unrevealed_opening=[['move 4, move 4','move 1, move 3']],revealed_opening=[['move 3, move 4','move 2, move 3'],['move 4, move 4','move 1, move 3']],attempt=['move 4, move 4','move 3, move 3'],replacement='move 4, move 1',note='Whimsicott Tailwind/Heatran Protect; Farigiraf Imprison+Regieleki Protect. Root proposed choice discarded under cap; legitimate same own restrictive update may retry in ordinary full-game trajectory. Both seats, revealed and unrevealed sealed Protect.'))
# Module hashes seal exact prior protocol and separate audit program.
m['files']={str(f.relative_to(PARENT)):sha(f.read_bytes()) for f in [PARENT/'adapter.py',PARENT/'menu.py',PARENT/'public_view.py',PARENT/'retry.py',PARENT/'policy.py',PARENT/'native_retry_worker.cjs',HERE/'qualification_worker.cjs',HERE/'qualify.py',HERE/'freeze.py']}
assert len(sets)==32 and len(cases)==128 and len({t['hash'] for t in sets})==32
(HERE/'manifest.json').write_text(json.dumps(m,indent=2,ensure_ascii=False)+'\n')
print(sha((HERE/'manifest.json').read_bytes()))
