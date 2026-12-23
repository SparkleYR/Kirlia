import sys
import unittest
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from research.distillation_v2.fit import fit,score_rows
class PublicFit(unittest.TestCase):
    def test_mask_unknown_feature_rows_not_supervision(self):
        rs=[dict(id=str(i),group=i,split='train',mask=[0,1],targets=[.15,.85],strong=[0,1],inc=0,weight=1.,
                 commands=['anchor','good','unknown'],keys=['a','b','c'],x=[[0.,0.],[1.,0.],[0.,100.]]) for i in range(3)]
        w=fit(rs);self.assertGreater(w[0],0.);self.assertAlmostEqual(w[1],0.)
        for r in rs:r['x'][2]=[100000.,300000.]
        np.testing.assert_array_equal(fit(rs),w)
        result=score_rows(rs,w,.1)
        self.assertEqual(result['unknown'],3) # full legal proposal, no false negative supervision
        self.assertEqual(result['confirmed_positive'],0)
if __name__=='__main__':unittest.main()
