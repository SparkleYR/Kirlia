"""Post hoc first-attempt sensitivity for known co-scheduled CPU work, not an exclusive-host comparison."""
import argparse,gzip,json,importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('report',Path(__file__).resolve().parents[2]/'tools/progress_holdout_report.py')
report=importlib.util.module_from_spec(spec);spec.loader.exec_module(report)
def scheduling(x,metadata):
 starts={report.key(m['cell']):m['utc'] for m in x['marks'] if m['state']=='started'}; rows=x['rows']
 assert len(rows)==128 and len(starts)==128
 known=set()
 for r in rows:
  a=starts[report.key(r)];b=a+r['process_ms']/1000
  if any(a<=right and left<=b for g in metadata['intervals'].values() for left,right in [g[str(r['shard'])]]):known.add(report.key(r))
 paired={report.key(r)[:-1] for r in rows if not any((*report.key(r)[:-1],arm) in known for arm in ['actor','progress'])}
 return {'known_overlap_games':len(known),'overlap_by_arm':{a:sum(k[-1]==a for k in known) for a in ['actor','progress']},'pairs_neither_arm_in_known_intervals':len(paired),
 'both_clear_subset':{arm:report.per([r for r in rows if r['arm']==arm and report.key(r)[:-1] in paired],arm) for arm in ['actor','progress']} if paired else {}}
if __name__=='__main__':
 ap=argparse.ArgumentParser();ap.add_argument('bundle',type=Path);a=ap.parse_args()
 with gzip.open(a.bundle,'rt') as f:x=json.load(f)
 m=json.loads(Path(__file__).with_name('known-co-scheduling.json').read_text());print(json.dumps(scheduling(x,m),indent=2))
