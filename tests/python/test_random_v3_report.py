import itertools, unittest
from tools.random_v3_report import ARMS, SEEDS, summary

class RandomV3Report(unittest.TestCase):
    def test_rejects_missing_and_late_incumbents(self):
        rosters=['a','b','c','d'];contract=dict(rosters=rosters,arms=list(ARMS),seeds=list(SEEDS),deadline=3000,cap=480)
        d=dict(nodes=6,first=42,ms=43,fallback=False,expiry=False,lower=False,choice='0101')
        gs=[dict(roster=r,arm=a,seed=n,seat=s,complete=True,score=1,deadline=3000,cap=480,
                 foeOrder=['3412','5634'][(SEEDS.index(n)+s)%2],decisions=[d],reference=[d])
            for r,a,n,s in itertools.product(rosters,ARMS,SEEDS,[1,2])]
        self.assertEqual(summary(contract,gs)['paired_actor_delta'],0)
        for bad in [gs[:-1],gs+[gs[0]],[dict(gs[0],complete=False)]+gs[1:],
                    [dict(gs[0],decisions=[dict(d,first=3000)])]+gs[1:]]:
            with self.assertRaises(ValueError):summary(contract,bad)
