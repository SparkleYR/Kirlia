import sys
import unittest
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from research.value_v2.fit import fit,calibrated,sigmoid,gameweights,loss
class FitControls(unittest.TestCase):
    def test_equal_game_and_cluster_weight(self):
        rows=[dict(g=g,seed=seed,seat=s,turn=t) for g,num in enumerate([1,3]) for seed in range(g*10,g*10+num) for s in [0,1] for t in range(seed%3+1)]
        w=gameweights(rows)
        self.assertAlmostEqual(sum(w),1)
        for g in [0,1]: self.assertAlmostEqual(sum(k for k,r in zip(w,rows) if r['g']==g),.5)
    def test_calibration_does_not_invert_or_use_test_labels(self):
        x=np.array([3.,2.,-1.,-2.,-5.,4.]);y=np.array([0.,0.,1.,1.,1.,0.]);cal=np.arange(len(x))<4
        a=calibrated(x,y,np.ones(4),cal)
        self.assertEqual(a[0],0.)
        y[4:]=1-y[4:];self.assertEqual(a,calibrated(x,y,np.ones(4),cal))
    def test_ties_and_swapped_seats(self):
        p=np.array([.6,.5,.2]);y=np.array([1.,.5,0.])
        for v,u in zip(loss(y,p),loss(1-y,1-p)): np.testing.assert_allclose(v,u)
        x=np.array([[1,2],[-1,-2],[.2,-.7],[-.2,.7]])
        w,b=fit(x,np.array([1,0,.5,.5]),np.ones(4),.025,False)
        self.assertEqual(b,0.);np.testing.assert_allclose(sigmoid(x@w)+sigmoid(-x@w),1.)
if __name__=='__main__':unittest.main()
