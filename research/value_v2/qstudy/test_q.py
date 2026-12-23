import sys
import unittest
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
from research.value_v2.qstudy.fit_q import cells,fit_q,calibrate,score_grid
class Case(unittest.TestCase):
    @staticmethod
    def example():
        return [dict(group=i,seat=0,grid=[[dict(x=[-1.,0.])],[dict(x=[1.,0.])]],labels=[[[{'y':0.}]],[[{'y':1.}]]]) for i in range(3)]
    def test_pair_target_and_known_outcome_direction(self):
        rows=self.example();x,y,w=cells(rows,True);self.assertTrue(np.all(y==0));self.assertTrue(np.all(x[:,0]==-2));self.assertAlmostEqual(w.sum(),1.)
        for p in [.0,.5,1.]:
            weights,b=fit_q(rows,p,.05);self.assertGreater(weights[0],0.)
    def test_minimum_reply_matters(self):
        s=score_grid(np.array([[.99,.01],[.6,.6]]))
        self.assertGreater(s[1],s[0])
if __name__=='__main__':unittest.main()
