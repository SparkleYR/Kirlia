"""A partial/mismatched run cannot be silently reused as a played game."""
import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'))
from clock_trial import schedule, validate, source_hash, spec
import tempfile


class ClockTrialTests(unittest.TestCase):
    def test_registered_seats_and_order_balancing(self):
        c=spec(5000)
        jobs=list(schedule(c))
        self.assertEqual((len(jobs),len(set(jobs))),(60,60))
        for r in c['rosters']:
            self.assertEqual({j[1:] for j in jobs if j[0]==r['id']},
                             {(62311,s,a) for s in (1,2) for a in c['arms']})
        self.assertNotEqual(jobs[0][3],jobs[5][3])

    def test_censor_not_loss_and_cross_contract_rejected(self):
        c=spec(5000);job=next(schedule(c));digest='a'*64
        row={k:c[k] for k in ('panel_sha256','model_id','deadline_ms','budget','manifest_sha256')}
        row.update(roster=job[0],seed=job[1],swap=job[2]==2,arm=job[3],contract_sha256=digest,censored=True,score=None)
        validate(row,job,c,digest)
        with self.assertRaises(ValueError):validate(dict(row,score=0),job,c,digest)
        with self.assertRaises(ValueError):validate(dict(row,deadline_ms=18000),job,c,digest)
        with self.assertRaises(ValueError):validate(dict(row,contract_sha256='b'*64),job,c,digest)

    def test_source_canonicalization_does_not_change_significant_bytes(self):
        with tempfile.TemporaryDirectory() as d:
            f=Path(d)/'test';f.write_bytes(b'a\r\nb');x=source_hash(f)
            f.write_bytes(b'a\nb');self.assertEqual(x,source_hash(f))
            f.write_bytes(b'c\nb');self.assertNotEqual(x,source_hash(f))
