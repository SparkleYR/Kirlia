import json
import unittest
from copy import deepcopy
from hashlib import sha256
from tools.practice_plan_trial_run import schedule,CONTRACT
from tools.practice_plan_trial_report import summarize,public


class PracticePlanTrialTest(unittest.TestCase):
    def setUp(self):
        raw=CONTRACT.read_bytes();self.c=json.loads(raw);self.h=sha256(raw).hexdigest()
        self.rows=[]
        keys=('protocol','deadline_ms','preview_deadline_ms','action_deadline_ms','budget','model_id','engine_hash','panel_sha256','manifest_sha256','simulator_revision')
        for r,s,t,a in schedule(self.c):
            self.rows.append(dict(roster=r,seed=s,seat=t,arm=a,contract_sha256=self.h,status='complete',score=int(a=='preview-only'),wall_ms=10,preview={'latency_ms':3,'fallback':None,'private':'do-not-export'},decisions=[dict(fallback=None,clock_expired=False,first_valid_ms=2,total_ms=4,nodes=100,nodes_lower_bound=False,private='do-not-export')],**{k:self.c[k] for k in keys}))

    def test_exact_pairs_and_cluster_results(self):
        self.assertEqual(len(set(schedule(self.c))),16)
        r=summarize(self.rows,self.c,self.h)
        self.assertEqual(r['paired_score_delta'],1)
        self.assertEqual(r['by_arm']['preview-only']['wins'],8)
        self.assertNotIn('do-not-export',json.dumps(public(self.rows[0])))
        self.assertEqual(summarize([public(x) for x in self.rows],self.c,self.h),r)

    def test_no_partial_or_changed_deadline_results(self):
        for rows in (self.rows[:-1],self.rows+[self.rows[0]]):
            with self.assertRaises(ValueError):summarize(rows,self.c,self.h)
        rows=deepcopy(self.rows);rows[0]['deadline_ms']=1000
        with self.assertRaises(ValueError):summarize(rows,self.c,self.h)
        rows=deepcopy(self.rows);rows[0]['status']='censored'
        with self.assertRaises(ValueError):summarize(rows,self.c,self.h)
