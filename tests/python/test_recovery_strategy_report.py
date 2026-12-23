"""Portable evidence checks: completeness before aggregate scoring."""
import copy
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from recovery_strategy_report import read, preview, priority, eligible


class RecoveryStrategyEvidence(unittest.TestCase):
    def load(self, name):
        return read(ROOT / 'docs/evidence' / f'recovery-strategy-{name}-v1.jsonl.gz')

    def test_complete_priority_grid_and_terminal_rows(self):
        header, rows = self.load('priority')
        result = priority(header, rows)
        self.assertEqual(result['boards'], 36)
        self.assertEqual(result['exhaustive']['boards'], 32)
        self.assertEqual(result['exhaustive']['cells'], 11595)
        self.assertEqual(result['arms']['base']['wins'], 87)
        self.assertEqual(result['arms']['priority']['wins'], 87)
        with self.assertRaises(ValueError):
            priority(header, rows[:-1])
        damaged = copy.deepcopy(rows)
        damaged[0]['held'][0]['base']['score'] = None
        with self.assertRaises(ValueError):
            priority(header, damaged)

    def test_opportunity_conditioning_keeps_negative_attempts(self):
        header, rows = self.load('priority-eligible')
        result = eligible(header, rows)
        self.assertEqual((result['attempted'], result['eligible']), (36, 17))
        self.assertEqual(result['arms']['base']['wins'], 47)
        with self.assertRaises(ValueError):
            eligible(header, [r for r in rows if r['sampled']['info'] is not None])

    def test_preview_rejects_duplicate_and_censored_cells(self):
        header, rows = self.load('preview')
        result = preview(header, rows)
        self.assertEqual(result['arms']['stock']['wins'], 187)
        self.assertEqual(result['arms']['challenger']['wins'], 204)
        altered = copy.deepcopy(rows)
        altered[0]['games'][0] = altered[0]['games'][1]
        with self.assertRaises(ValueError):
            preview(header, altered)
        altered = copy.deepcopy(rows)
        altered[0]['games'][0]['score'] = None
        with self.assertRaises(ValueError):
            preview(header, altered)


if __name__ == '__main__':
    unittest.main()
