"""Outcome and time boundaries for completed-phone-journal recovery, no device required."""
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

from kirlia.live_learning import completed_executions
from test_completed_opponent_moves import DATA, X, Y, line, menu, replay


class CompletedExecutionIntegrityTests(unittest.TestCase):
    start = {'kind':'match_start','regulation':'M-D','source':'manual'}
    result = {'kind':'result_screen','outcome':'loss','ocr':{'text':'You lost!'}}
    end = {'kind':'match_end','status':'completed_manual','outcome':'loss'}

    def recover(self, rows, *, compressed=False, permit=True):
        advisor = SimpleNamespace(data=DATA, legal_moves=lambda mon, moves: moves if permit else [])
        with TemporaryDirectory() as tmp:
            path = Path(tmp)/('trace.jsonl.gz' if compressed else 'trace.jsonl')
            blob = ''.join(json.dumps(row)+'\n' for row in rows).encode()
            path.write_bytes(gzip.compress(blob) if compressed else blob)
            return completed_executions(advisor,path)

    def test_closed_confirmed_manual_only_once(self):
        events = [menu(1,1),line(X,2),line(Y,3),menu(2,4),menu(3,5)]
        rows = [self.start,*events,self.result,self.end]
        for compressed in (True, False):
            self.assertEqual(self.recover(rows,compressed=compressed),{('starmie','surf')})
        self.assertFalse(self.recover(rows,permit=False))

    def test_no_unfinished_conflicted_or_cross_match_evidence(self):
        events = [menu(1,1),line(X,2),line(Y,3),menu(2,4)]
        for start in ([],[dict(self.start, regulation='unverified')],[dict(self.start,source='autoplay')]):
            with self.assertRaises(ValueError):
                self.recover([*start,*events,self.result,self.end])
        for tail in ([],[self.result], [self.end], [self.result,dict(self.end,outcome='win')],
                     [self.result,dict(self.end,status='left_match')],
                     [dict(self.result,ocr={'text':'Continue battling?'}),self.end],
                     [self.result,self.end,events[0]], [self.start,self.result,self.end],
                     [self.result,dict(self.result,outcome='win',ocr={'text':'You won!'}),self.end]):
            with self.subTest(tail=tail),self.assertRaises(ValueError):
                self.recover([self.start,*events,*tail])

    def test_ignore_announcements_after_the_result(self):
        self.assertFalse(self.recover([self.start,menu(1,1),self.result,line(X,2),line(Y,3),
                                      menu(2,4),self.end]))

    def test_future_frames_never_resurface_under_an_old_board(self):
        for t in (4,8):
            with self.subTest(t=t):
                self.assertFalse(replay(menu(1,1),line(X,2),line(Y,t),menu(2,4),menu(3,10)))

    def test_recognition_error_breaks_vote_continuity(self):
        self.assertFalse(replay(menu(1,1),line(X,2),{'kind':'recognition_error'},
                                line(Y,3),menu(2,4)))
