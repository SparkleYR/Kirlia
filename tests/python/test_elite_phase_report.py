import itertools
import unittest
from tools.elite_phase_report import IDS, SEEDS, ARMS, summary


def fixture():
    d = dict(turn=1, first_valid_ms=10., total_ms=25., nodes=3,
             lower_bound_nodes=False, fallback=False, clock_expired=False)
    return [dict(opponent=r, seed=s, seat=i, arm=a, outcome='win', status='complete',
                 deadline_ms=5000, budget=8192, decisions=[d], reference_decisions=[d],
                 opponent_policy=('independent' if (IDS.index(r)+SEEDS.index(s)+i)%2 else 'defensive'),
                 foe_order=['3456','5612'][(SEEDS.index(s)+i)%2])
            for r,s,i,a in itertools.product(IDS, SEEDS, (1,2), ARMS)]


class TournamentReport(unittest.TestCase):
    def test_only_complete_unambiguous_matched_games(self):
        rows = fixture()
        full = summary(rows)
        self.assertEqual(full['arms']['lean']['wins'], 16)
        self.assertEqual(full['descriptive_roster_bootstrap'], [0., 0.])
        for invalid in (rows[:-1], rows+[rows[0]], [dict(rows[0], budget=10)]+rows[1:],
                        [dict(rows[0], opponent_policy='other')]+rows[1:],
                        [dict(rows[0], status='censored')]+rows[1:]):
            with self.assertRaises(ValueError): summary(invalid)
