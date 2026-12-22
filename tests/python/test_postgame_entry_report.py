import unittest
from tools.report_postgame_entry import summary


class TrialSummaryTests(unittest.TestCase):
    def setUp(self):
        self.c={'protocol':'test','rosters':['a','b'],'seats':[1,2],'arms':['reference','entry']}
        self.rows=[{'protocol':'test','contract':'c','source':'s','roster':r,'seat':seat,'arm':arm,'status':'complete',
                    'score':1 if (r=='a')==(arm=='entry') else 0,'decisions':[],'opportunities':0,'wall_ms':0}
                   for r in self.c['rosters'] for seat in self.c['seats'] for arm in self.c['arms']]

    def run_report(self,rows):
        return summary(rows,self.c,'c','s')

    def test_balanced_roster_level_uncertainty_not_per_decision_pseudoreplication(self):
        out=self.run_report(self.rows)
        self.assertEqual(out['paired_score_difference'],0)
        self.assertEqual(out['descriptive_paired_roster_bootstrap'],[-1,1])
        self.assertEqual(out['independent_rosters'],2)

    def test_no_partial_duplicate_changed_or_censored_win_rate(self):
        for rows in (self.rows[:-1],self.rows+[self.rows[0]],
                     [{**self.rows[0],'source':'other'},*self.rows[1:]],
                     [{**self.rows[0],'status':'censored','score':None},*self.rows[1:]]):
            with self.assertRaises(ValueError):self.run_report(rows)
