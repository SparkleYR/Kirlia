import copy,importlib.util,json,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('progress_report',ROOT/'tools/progress_holdout_report.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
META=json.loads((ROOT/'tests/fixtures/competitive/md-progress-holdout-v1.json').read_text())
def data():
 grid=[{'id':r['id'],'seed':s,'seat':seat,'ref':ref,'arm':arm} for r in META['registrations'] for s in (31517,40231) for seat in (1,2) for ref in ('public-actor','independent') for arm in ('actor','progress')]
 def decision(c):return dict(first_valid_ms=2.,generic_fallback=False,native_calls=2,expired=False,changed_from_actor=False,completed_batches=0,stage='public-actor',elapsed_ms=3,final_ms=3,choice='move 1',context='prefix',revision=1)
 rows=[dict(**c,complete=True,replay_verified=True,attempt=1,score=1,winner='Practice',decisions=[decision(c)],reference=[decision(c)],tree_cpu_ms=1,process_ms=1,bot_setup_ms=1,transcript_sha='test') for c in grid]
 marks=[dict(cell=c,state=state,attempt=1) for c in grid for state in ('started','complete')]
 return dict(grid=grid,panel_sha=META['sha256'],candidate_freeze='fixture',source_hashes={}),rows,marks
class Audit(unittest.TestCase):
 def test_complete_paired_gate_unchanged(self):
  h,r,mk=data();o=m.analyze(h,r,mk);self.assertEqual(o['verified'],128);self.assertEqual(o['paired']['delta_pp'],0);self.assertEqual(o['paired']['roster_interval'],[0,0]);self.assertFalse(o[next(k for k in o if k.startswith('strategic_gate'))])
 def test_reject(self):
  for mal in ('missing','duplicate','unverified','late','mark','invalid_score','fake_revision'):
   h,r,mk=data()
   if mal=='missing':r.pop()
   elif mal=='duplicate':r.append(copy.deepcopy(r[-1]))
   elif mal=='unverified':r[-1]['replay_verified']=False
   elif mal=='late':r[-1]['decisions'][0]['first_valid_ms']=3000
   elif mal=='mark':mk.pop()
   elif mal=='invalid_score':r[-1]['score']=.5
   else:r[-1]['decisions'].append(copy.deepcopy(r[-1]['decisions'][0]))
   with self.subTest(mal=mal),self.assertRaises(ValueError):m.analyze(h,r,mk)
if __name__=='__main__':unittest.main()
