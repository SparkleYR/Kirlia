"""Summarize a complete paired tournament composition endgame campaign."""
import argparse,json,statistics,hashlib
from collections import defaultdict
from itertools import product
from pathlib import Path

def report(rows,ids,c):
 groups=defaultdict(list); seen=set()
 for r in rows:
  k=r['roster'],r['seat'],r['discovery']
  if k in seen or k[0] not in ids or k[1] not in c['seats'] or k[2] not in c['discovery']:raise ValueError('Invalid trial row')
  seen.add(k);groups[k[:2]].append(r)
 if set(groups)!=set(product(ids,c['seats'])):raise ValueError('Missing seat')
 selected=[]
 for k,v in groups.items():
  expected=c['discovery'][:len(v)]
  if [r['discovery'] for r in v]!=expected:raise ValueError('Discovery order/coverage')
  found=[r for r in v if r['status']=='reached']
  if not found and len(v)!=len(c['discovery']):raise ValueError('Selective missing discovery')
  if found and (len(found)!=c['positionsPerSeat'] or v[-1] is not found[-1]):raise ValueError('Nonconforming reached positions')
  selected.extend(found)
 arms=('baseline','terminal'); cluster=defaultdict(list); metrics={}
 for r in selected:
  if [x['seed'] for x in r['outcomes']]!=c['evaluate']:raise ValueError('Incomplete held seeds')
  for a in arms:
   if r['selection'][a]['nodes']>c['cap']:raise ValueError('Node cap exceeded')
   if any(x[a] not in (-1,0,1,None) for x in r['outcomes']):raise ValueError('Invalid outcome')
  # Unknown outcomes count neither as wins nor proved losses: bounds.
  delta=[((x['terminal'] or 0)-(x['baseline'] or 0)) for x in r['outcomes']]
  cluster[r['roster']].extend(delta)
 for a in arms:
  ds=[r['selection'][a] for r in selected]; outcomes=[x[a] for r in selected for x in r['outcomes']]
  metrics[a]={'wins':outcomes.count(1),'losses':outcomes.count(-1),'draws':outcomes.count(0),'censored':outcomes.count(None),
              'ties':sum(d['tied']>1 for d in ds),'fallbacks':sum(not d['valid'] for d in ds),'cutoffs':sum(d['cutoff'] for d in ds),
              'total_nodes':sum(d['nodes'] for d in ds),'median_ms':statistics.median(d['elapsed_ms'] for d in ds) if ds else None,
              'p95_ms':sorted(d['elapsed_ms'] for d in ds)[max(0,__import__('math').ceil(.95*len(ds))-1)] if ds else None}
 return {'rosters':len(ids),'rosters_with_endgames':len(cluster),'reached':len(selected),'missing_seats':len(groups)-len(selected),
         'same_action':sum(r['selection']['baseline']['command']==r['selection']['terminal']['command'] for r in selected),
         'all_sampled_outcomes_same':sum(all(x['baseline']==x['terminal'] for x in r['outcomes']) for r in selected),
         'both_all_wins':sum(all(x['baseline']==x['terminal']==1 for x in r['outcomes']) for r in selected),
         'both_all_losses':sum(all(x['baseline']==x['terminal']==-1 for x in r['outcomes']) for r in selected),
         'paired_terminal_better':sum(x['baseline'] is not None and x['terminal'] is not None and x['terminal']>x['baseline'] for r in selected for x in r['outcomes']),
         'paired_terminal_worse':sum(x['baseline'] is not None and x['terminal'] is not None and x['terminal']<x['baseline'] for r in selected for x in r['outcomes']),
         'by_arm':metrics,'roster_mean_terminal_minus_baseline_score_missing_as_zero':{k:statistics.mean(v) for k,v in cluster.items()},
         'limits':'Open-sheet simulated positions, selected by fixed first-reached rule not by winning outcome; missing-at-random not assumed. Censored scores counted zero only in descriptive paired deltas.'}
def main():
 p=argparse.ArgumentParser();p.add_argument('rows',type=Path);p.add_argument('panel',type=Path);a=p.parse_args()
 records=[json.loads(l) for l in a.rows.read_text().splitlines()];header=records.pop(0);c=header['contract']
 if header['panel_sha256']!=hashlib.sha256(a.panel.read_bytes()).hexdigest():raise ValueError('Panel hash differs')
 if header['source_sha256']!=hashlib.sha256(Path(__file__).with_name('tournament_endgame.cjs').read_bytes()).hexdigest():raise ValueError('Runner hash differs')
 ids={x['id'] for x in json.loads(a.panel.read_text())['rosters']}
 print(json.dumps(report(records,ids,c),indent=2))
if __name__=='__main__':main()
