import copy
import json
from pathlib import Path
import unittest
from tools.priority_v3_report import report


class PriorityReport(unittest.TestCase):
    def test_requires_all_measured_positions_and_held_outcomes(self):
        p=Path(__file__).resolve().parents[2]/'docs/evidence/priority-allocation-v3.json'
        rows=json.loads(p.read_text())
        r=report(rows)
        self.assertEqual(8,r['n_scored'])
        self.assertEqual(96,sum(r['arms']['lean'][k] for k in ('wins','losses','ties','unknown')))
        for mutation in ['game','case','budget']:
            bad=copy.deepcopy(rows)
            if mutation=='game':bad['rows'][0]['held'].pop()
            if mutation=='case':bad['rows'][0]=bad['rows'][1]
            if mutation=='budget':bad['rows'][0]['d']['verify']['nodes']=481
            with self.assertRaises(ValueError):report(bad)
