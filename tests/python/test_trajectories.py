"""Terminal rewards and start-of-turn visibility for offline M-D evaluation."""
from pathlib import Path
import json
import unittest

from kirlia.engine.trajectories import parse, review, probability, RESOURCE, FEATURES

ROOT = Path(__file__).resolve().parents[2]
LOG = (ROOT/'docs/md-turn-study.log').read_text(encoding='utf8')
MODEL = json.loads(RESOURCE.read_bytes())


class OutcomeTests(unittest.TestCase):
    def test_complete_only(self):
        for log in (LOG.split('|win|')[0], LOG.replace('Reg M-D','Reg M-C'),
                    LOG.replace('|teamsize|p1|4','|teamsize|p1|6'),LOG.replace('|turn|3','|turn|4')):
            with self.assertRaises(ValueError):
                parse(log)

    def test_terminal_does_not_enter_features(self):
        y,frames=parse(LOG)
        other,alternate=parse(LOG.replace('|win|B','|win|A'))
        self.assertEqual((y,other),(0,1))
        self.assertEqual(frames,alternate)
        self.assertEqual([t for t,_,_ in frames],list(range(2,7)))
        self.assertEqual(frames[0][1][0],0)
        self.assertEqual(frames[1][1][0],-1)
        self.assertEqual(frames[2][1][FEATURES.index('tailwind')],-1)
        for _,x,_ in frames:
            self.assertAlmostEqual(1-probability(MODEL['weights'],x),
                                   probability(MODEL['weights'],[-v for v in x]))
        self.assertEqual(parse(LOG.replace('77/100','77/100g'))[1],frames)

    def test_later_changes_do_not_rewrite_the_opening(self):
        short=LOG.split('|turn|3')[0]+'|win|B'
        self.assertEqual(parse(short)[1][0],parse(LOG)[1][0])
        result=review(LOG,MODEL)
        self.assertEqual(result['review_turn'],2)
        self.assertIn(['p2b','move','Heat Wave'],result['events'])
        with self.assertRaises(ValueError):
            review(LOG,MODEL|{'format':'stale'})

    def test_reports(self):
        report=json.loads((ROOT/'docs/md-games-evaluation.json').read_bytes())
        self.assertEqual(MODEL['training_games'],report['games']['train'])
        self.assertEqual(len(FEATURES),len(MODEL['weights']))
        for group in ['holdout','replay']:
            self.assertLess(report['value'][group]['brier'],report['material'][group]['brier'])
        for run in ['main','stress']:
            r=json.loads((ROOT/f'docs/md-box-{run}.json').read_bytes())
            self.assertEqual(r['games'],sum(v['games'] for v in r['teams'].values()))
            self.assertEqual(r['default_commands'],0)
            for key,row in r['teams'].items():
                self.assertEqual(sum(e[key] for e in r['by_event'].values()),row['wins'])
                self.assertEqual(sum(row['brought'].values()),4*row['games'])


if __name__=='__main__':
    unittest.main()
