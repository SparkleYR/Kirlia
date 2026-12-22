import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from tournament_results import PANEL, ROSTERS, SEEDS, report


class TournamentComparisonTests(unittest.TestCase):
    def test_cluster_vs_turn_and_complete_two_seeds(self):
        arms = ["baseline","expanded","lean"]
        c = dict(rosters=ROSTERS,seeds=list(SEEDS),seats=[1,2],arms=arms,deadline_ms=5000,budget=8192,panel_sha256=PANEL)
        rows = []
        for i,r in enumerate(ROSTERS):
            for s in SEEDS:
                for t in c["seats"]:
                    for a in arms:
                        d = dict(first_valid_ms=40,total_ms=1000,stage="screened",clock_expired=False,fallback=False,nodes=11,lower_bound_nodes=False)
                        rows.append(dict(cell=json.dumps([r,s,t,a]),opponent=r,arm=a,seat=t,seed=s,status="complete",
                                         outcome="win" if a=="lean" and i==0 else "loss",deadline_ms=5000,budget=8192,decisions=[d]*(i+1)))
        result = report(c,rows)
        self.assertEqual(result["complete"],36)
        self.assertAlmostEqual(result["lean_minus_expanded"]["paired_score_delta"],1/3)
        self.assertEqual(result["lean_minus_expanded"]["descriptive_roster_bootstrap"],[0,1])
        for broken in [rows[:-1], rows + [rows[0]]]:
            with self.assertRaises(ValueError):
                report(c,broken)
        changed = copy.deepcopy(rows)
        changed[0]["status"] = "censored"
        with self.assertRaises(ValueError):
            report(c,changed)
