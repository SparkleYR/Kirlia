import unittest,gzip
from copy import deepcopy
from tools import recovery_campaign_report as r
def fixture():
 h='a'*64
 c=dict(schema='kirlia-recovery-clock-v1',panel_sha256=r.META['sha256'],model=r.PIN['model_id'],simulator=r.PIN['simulator'],model_manifest_sha256=r.PIN['manifest_sha256'],cells=r.N,cap=r.CAP,seeds=list(r.SEEDS),clocks=list(r.CLOCKS),arms=list(r.ARMS),refs=list(r.REFS),database_sha256=h,source_hashes={f'tools/{x}.cjs':h for x in ('recovery_campaign','recovery_campaign_policy','recovery_decision','recovery_actor_policy','recovery_projection','recovery_actions')})
 g=[];attempt=[]
 for k,(lead,own) in r.expected().items():
  roster,deadline,seed,seat,reference,arm=k
  cell=dict(roster=roster,deadline=deadline,seed=seed,seat=seat,reference=reference,arm=arm,lead=lead,own_order=own)
  d=dict(revision=1,turn=1,native_calls=2,context_sha256=h,choice_sha256=h,final_ms=101,controller_return_ms=102,retirement_ms=0,first_valid_ms=100,generic_fallback=False,fallback_kind=None,deadline_ms=deadline,expired=False,count_lower_bound=False,stage='actor',reason='complete')
  g.append(dict(**cell,complete=True,replay_verified=True,score=int(arm=='public-actor'),turns=1,requests=2,replacements=[0,0],transcript_sha256=h,wall_ms=200,replay_ms=10,node_cpu_ms=100,setup={'total_ms':10},decisions=[dict(d)],reference_decisions=[dict(d)]))
  attempt.extend([dict(**cell,attempt=1,status='started'),dict(**cell,attempt=1,status='complete')])
 return c,g,attempt
class Campaign(unittest.TestCase):
 def test_grid_and_archive(self):
  c,g,a=fixture();self.assertEqual(len(r.check(c,g,a)[0]),1296)
  with self.assertRaises(ValueError):r.check(c,g[:-1],a)
  with self.assertRaises(ValueError):r.check(c,g[:-1]+[g[0]],a)
  x=r.archive(c,g,a);self.assertEqual(len(x['payload']['games']),1296)
  self.assertEqual(r.report(c,g[:1],a[:2],partial=True)['terminal_rows'],1)
 def test_late_and_wrong_bring_rejected(self):
  c,g,a=fixture();g[0]['decisions'][0]['first_valid_ms']=g[0]['deadline']
  with self.assertRaises(AssertionError):r.check(c,g,a)
  c,g,a=fixture();g[0]['lead']='6543'
  with self.assertRaises(AssertionError):r.check(c,g,a)
 def test_paired_role_outcome(self):
  c,g,a=fixture();k,_=r.check(c,g,a);q=r.paired(k,3000,'forecast-actor','public-actor');self.assertEqual(q['pairs'],144);self.assertEqual(q['delta_pp'],100)
  z=r.metrics([v for v in g if v['deadline']==3000 and v['arm']=='public-actor'],'reference_decisions');self.assertEqual(z['wins'],0)
if __name__=='__main__':unittest.main()
