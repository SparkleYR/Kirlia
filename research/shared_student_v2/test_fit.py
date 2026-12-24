import copy,unittest
import numpy as np
from research.shared_student_v2.fit import fit, decision, validate, calibrate, summarize, grouped_targets

def rec(g,split='train'):
    def w(z):return [dict(n=16,net=8*z,robust=.5*z),dict(n=16,net=7*z,robust=.45*z)]
    return dict(id=str(g),split=split,group=g,legal_count=10,commands=['anchor','positive','negative','missing'],x=[[0,0],[1,.1],[-1,.1],[500,500]],y=[w(0),w(1),w(-1),None])
class TestFit(unittest.TestCase):
    def test_group_leaks(self):
        d=dict(schema='shared-public-prepared-2',names=['a','b'],records=[rec(1),dict(rec(1,'calibrate'),id='distinct')])
        with self.assertRaisesRegex(ValueError,'leakage'): validate(d)
        with self.assertRaises(ValueError): grouped_targets([rec(1,'calibrate')])
        d['records']=[rec(1,'evaluate')]
        with self.assertRaises(ValueError):validate(d)
    def test_unknown_ignored_balancing(self):
        rows=[rec(g) for g in range(12)]; a=fit(rows)
        copyrows=copy.deepcopy(rows)
        for r in copyrows:r['x'][3]=[-1e10,1e10]
        # Oversampling multiple identical turns within one roster cannot dominate the fit.
        copyrows.extend([dict(copy.deepcopy(rows[0]),id='extra'+str(i)) for i in range(9)])
        np.testing.assert_array_almost_equal(a,fit(copyrows),decimal=11)
        self.assertEqual(summarize(rows)['matched_nonanchor'],24)
        self.assertTrue(np.isfinite(a).all())
    def test_unknown_proposals_and_calibration_gate(self):
        rows=[rec(i,'calibrate') for i in range(12)]; a=fit([rec(i) for i in range(28)])
        s=calibrate(rows,a,.025);self.assertGreater(s['unknown'],0);self.assertFalse(s['qualifies'])
        for r in rows:r['x'][3]=[0,0]
        s=calibrate(rows,a,.025);self.assertTrue(s['qualifies']);self.assertGreater(s['bootstrap_lower_0125'],0)
        self.assertEqual(decision(np.zeros((3,2)),a,.025)[0],0)
