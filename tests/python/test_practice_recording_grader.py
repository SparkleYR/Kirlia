"""Anonymous synthetic annotation scoring; no device or archived media needed."""
import sys
from pathlib import Path
from unittest import TestCase
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'))
from grade_practice_recording import score


def window(id,kind='fight',eligibility='eligible',deadline=1000,capture=100,overlay=None,complete=True):
    return dict(id=id,kind=kind,eligibility=eligibility,opened_ms=0,deadline_ms=deadline,
                capture_ms=capture,overlay=overlay or [],overlay_review_complete=complete)


class TestPracticeGrader(TestCase):
    def score(self, windows, timing_basis='synchronized_capture_overlay'):
        return score(dict(schema=1,practice_only=True,timing_basis=timing_basis,
                          sessions=[dict(id='anonymous1',complete=True,windows=windows,
                                         nickname_events=[dict(id='n1',outcome='correct'),
                                                          dict(id='n2',outcome='unresolved'),
                                                          dict(id='n3',outcome='ungradable')])]))

    def test_windows_not_frames_and_misses_count_in_denominator(self):
        result=self.score([
            window('d1',overlay=[dict(at_ms=200,state='correct'),dict(at_ms=400,state='correct')]),
            window('d2',kind='replacement',overlay=[dict(at_ms=1000,state='correct')]),
            window('d3',overlay=[dict(at_ms=200,state='incorrect')]),
            window('d4',eligibility='blocked',overlay=[dict(at_ms=100,state='conditional')]),
            window('d5',deadline=None,capture=None),
            window('d6',complete=False),
        ])
        metrics=result['overall']
        self.assertEqual((metrics['decision_windows'],metrics['eligible'],metrics['availability_gradable']),(6,5,3))
        self.assertEqual((metrics['on_time'],metrics['late'],metrics['missing'],metrics['availability_ungradable']),(1,1,1,2))
        self.assertAlmostEqual(metrics['on_time_rate_among_graded'],1/3)
        self.assertAlmostEqual(metrics['on_time_lower_bound_among_all_eligible'],1/5)
        self.assertEqual(metrics['windows_with_incorrect_before_deadline'],1)
        self.assertEqual(metrics['incorrect_check_gradable_windows'],4)
        self.assertEqual(metrics['blocked_safety_gradable_windows'],1)
        self.assertEqual(metrics['latency']['verified_samples'],1)
        self.assertEqual(metrics['latency']['median_ms'],100)
        self.assertEqual(result['by_kind']['replacement']['late'],1)
        self.assertEqual(result['nickname']['correct_rate'],.5)
        self.assertEqual(result['nickname']['independently_checked'],2)

    def test_video_availability_does_not_claim_capture_latency(self):
        result=self.score([window('d1',capture=None,overlay=[dict(at_ms=200,state='correct')])],
                          'overlay_video_only')
        self.assertEqual(result['overall']['on_time'],1)
        self.assertEqual(result['overall']['latency']['verified_samples'],0)
        self.assertIsNone(result['overall']['latency']['median_ms'])
        with self.assertRaises(ValueError):
            self.score([window('d2',overlay=[dict(at_ms=200,state='correct')])],'overlay_video_only')

    def test_invalid_and_unverifiable_onset_not_silently_zeroed(self):
        result=self.score([
            window('early',capture=300,overlay=[dict(at_ms=200,state='correct')]),
            window('gap',overlay=[dict(at_ms=250,state='correct')],complete=False),
            window('ambiguous',overlay=[dict(at_ms=120,state='ungradable')]),
        ])
        self.assertEqual(result['overall']['on_time'],2)
        self.assertEqual(result['overall']['availability_ungradable'],1)
        self.assertEqual(result['overall']['latency']['verified_samples'],0)
        self.assertEqual(result['overall']['latency']['unavailable_samples'],2)
        with self.assertRaises(ValueError):
            self.score([window('bad',eligibility='blocked',overlay=[dict(at_ms=200,state='correct')])])
        with self.assertRaises(ValueError):
            self.score([window('dup'),window('dup')])
        with self.assertRaises(ValueError):
            self.score([window('d1')],'journal_only')
