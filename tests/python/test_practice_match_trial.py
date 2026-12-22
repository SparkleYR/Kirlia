from copy import deepcopy
import unittest
from tools.practice_match_trial import schedule, summary


class PracticeReplyTrialTests(unittest.TestCase):
    def setUp(self):
        self.c=dict(rosters=['x','y'],seeds=[11,12],deadline_ms=5000,budget=8192)
        self.rows=[dict(opponent=r,seed=s,seat=seat,experimental_replies=a,experimental_worlds=False,
            deadline_ms=5000,budget=8192,status='complete',outcome='win' if a and r=='x' else 'loss',
            decisions=[dict(first_valid_ms=None,clock_expired=True,fallback=True,total_ms=5010,nodes=0,lower_bound_nodes=False)])
            for r,s,seat,a in schedule(self.c)]
    def test_all_fallbacks_count_and_roster_is_inference_unit(self):
        out=summary(self.rows,self.c)
        self.assertEqual(out['arms']['challenger']['wins'],4)
        self.assertEqual(out['arms']['challenger']['fallbacks'],8)
        self.assertIsNone(out['arms']['challenger']['first_valid_p95_ms'])
        self.assertEqual(out['descriptive_roster_interval'],[0,1])
    def test_partial_and_changed_worlds_deadlines_and_budget_are_not_comparable(self):
        for field,value in [('status','censored'),('experimental_worlds',True),('budget',99),('deadline_ms',99)]:
            rows=deepcopy(self.rows);rows[0][field]=value
            with self.assertRaises(ValueError):summary(rows,self.c)
        for rows in [self.rows[1:],self.rows+self.rows[:1]]:
            with self.assertRaises(ValueError):summary(rows,self.c)
