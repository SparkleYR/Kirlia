import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'))
from report_live_controllers import ARMS,summarize


class PairedReporting(unittest.TestCase):
    def test_missing_arm_or_seat_is_not_a_loss(self):
        base=dict(roster='x',archetype='test',seed=42,score=1,decisions=[])
        rows=[dict(base,arm=a,swap=s) for a in ARMS for s in [False,True]]
        self.assertEqual(summarize(rows[:-1])['paired_blocks'],0)
        report=summarize(rows)
        self.assertEqual(report['per_arm_paired_only']['combined']['wins'],2)
        self.assertIsNone(report['roster_level_comparison']['actor']['roster_bootstrap_95'])

    def test_duplicates_refused(self):
        r=dict(roster='a',seed=1,swap=False,arm='actor',score=1,archetype='a')
        with self.assertRaises(ValueError):
            summarize([r,r])
