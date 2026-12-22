import unittest
from itertools import product
import json
from tools.report_practice_lean_trial import summarize


class LeanReport(unittest.TestCase):
    def fixture(self):
        c = dict(rosters=['x','y'], seeds=[1], seats=[1,2],
                 arms=['baseline','expanded','lean'], deadline_ms=5000,budget=8192)
        rows=[]
        for r,s,t,a in product(c['rosters'],c['seeds'],c['seats'],c['arms']):
            rows.append(dict(cell=json.dumps([r,s,t,a]),status='complete',opponent=r,seed=s,
                             seat=t,arm=a,deadline_ms=5000,budget=8192,outcome='win' if a=='lean' else 'loss',
                             decisions=[dict(first_valid_ms=10,total_ms=100,nodes=33,lower_bound_nodes=False,
                                             stage='refined',fallback=False,clock_expired=False)]))
        return c,rows

    def test_pairs_and_measured_latency(self):
        c,rows=self.fixture()
        report=summarize(c,rows)
        self.assertEqual(report['complete'],12)
        self.assertEqual(report['contrast_vs_baseline']['lean']['paired_score_delta'],1)
        self.assertEqual(report['by_arm']['baseline']['first_valid_count'],4)
        self.assertEqual(report['by_arm']['lean']['total_p95_ms'],100)

    def test_refuse_incomplete_or_duplicate_or_different_ceiling(self):
        c,rows=self.fixture()
        for changed in (rows[:-1],rows+[rows[0]],
                        [{**rows[0],'status':'censored'},*rows[1:]],
                        [{**rows[0],'deadline_ms':9000},*rows[1:]]):
            with self.assertRaises(ValueError):
                summarize(c,changed)
