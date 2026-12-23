"""Exploratory paired attribution only. Match identical native public-state hashes, not turn number."""
from collections import Counter, defaultdict
from pathlib import Path
import json,sys,gzip
x=json.loads(gzip.decompress(Path(sys.argv[1]).read_bytes()))
key=lambda c:(c['id'],c['seat'],c['seed'],c['ref'])
games=defaultdict(dict)
for r in x['matches']:games[key(r['c'])][r['c']['arm']]=r
def score(g):return {'Practice':1,'Reference':0,'draw':.5}[g['terminal']['winner']]
def tag(a):
 return sorted(set(['switch' if c.strip().startswith('switch ') else 'mega' if 'mega' in c else 'move' if c.strip().startswith('move ') else c.strip() for c in a.split(',')]))
def pair(q1,q2):
 K=Counter();byround=defaultdict(Counter);types=Counter();margin=Counter();paired_public=Counter()
 for cell,rs in games.items():
  a,b=rs[q1],rs[q2];K['games']+=1;lookup={d['context']:d for d in a['decisions']};scores=[]
  for d in b['decisions']:
   ref=lookup.get(d['context'])
   if not ref:continue
   paired_public['identical_context']+=1
   if d['actual']!=ref['actual']:
    paired_public['different_command']+=1;scores.append(d)
  if not scores:K['no_disagreement_in_identical_context']+=1;continue
  d=scores[0];K['has_root_disagreement']+=1
  label='improved' if score(b)>score(a) else 'regressed' if score(b)<score(a) else 'unchanged';K[label]+=1
  byround['T1-2' if d['turn']<=2 else 'T3-5' if d['turn']<=5 else 'T6+'][label]+=1
  ref=lookup[d['context']];types[str(tag(ref['actual']))+' -> '+str(tag(d['actual']))]+=1
  n=d['oracle'].get('completed_blocks',0);margin[str(n if n<10 else '10+')]+=1
 return {'game_counts':dict(K),'first_disagreement_by_phase':dict(byround),'first_disagreement_command_form':dict(types),'complete_blocks_at_first_disagreement':dict(margin),'all_shared_contexts':dict(paired_public)}
result={'method':'A first divergent command at an otherwise identical observed public decision is descriptive. Later policy changes and subsequent RNG/event divergence prevent assigning sole causal credit to that move. No claim these are human expert decisions.','vs_actor':{a:pair('actor',a) for a in ['empirical','robust','generous']},'robust_vs_empirical':pair('empirical','robust'),'generous_vs_robust':pair('robust','generous')}
if len(sys.argv)>2: Path(sys.argv[2]).write_text(json.dumps(result,indent=2)+'\n')
else:print(json.dumps(result,indent=2))
