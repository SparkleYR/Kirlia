import sys,unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'))
from robust_preview_score import PLANS,PAIRS,SWAP,STAY,pressure,payoff,select_robust
from robust_preview_worker import visible_roster


class RobustPreviewTests(unittest.TestCase):
    def test_all_partitions_and_stationary_slot(self):
        self.assertEqual(len(set(PLANS)),90)
        for row,(lead,res) in enumerate(PLANS):
            self.assertFalse(set(lead)&set(res))
            for k in range(4):
                swapped=PAIRS[SWAP[row,k]]
                self.assertEqual(swapped[STAY[row,k]],lead[1-k//2])
                self.assertIn(res[k%2],swapped)

    def test_capped_concentrated_damage_and_balanced_zero(self):
        a=np.array([[.9,0],[.9,0]])
        self.assertEqual(pressure(a),1)
        x=np.zeros((15,15,2,2))
        profiles=[{'moves':['protect']} for _ in range(6)]
        table=payoff(x,x,profiles,profiles)
        self.assertEqual(table.shape,(90,90))
        self.assertTrue(np.all(table==0))

    def test_adverse_reserve_is_not_ignored(self):
        x=np.zeros((15,15,2,2));y=np.zeros_like(x)
        x[:,:]=.7
        # Specific opposing reserve pair absorbs the own attacks then threatens.
        absorbing=PAIRS.index((0,4));x[:,absorbing]=0;y[absorbing]=1
        profiles=[{'moves':[]} for _ in range(6)]
        table=payoff(x,y,profiles,profiles)
        own=PLANS.index(((0,1),(2,3)))
        one=PLANS.index(((0,2),(4,5)));two=PLANS.index(((0,2),(3,5)))
        self.assertLess(table[own,one],table[own,two])

    def test_world_count_and_unsupported_abstention(self):
        own=[dict(species=f'a{i}',moves=['hit']) for i in range(6)]
        visible=[f'b{i}' for i in range(6)]
        a=SimpleNamespace(data={'moves':{'hit':{'category':'Physical','priority':0}}})
        field=SimpleNamespace(candidates=lambda *args:[{}])
        def resolve(a,s,m,max_offense=False):return dict(mon=m,moves=['hit'],stats={'spe':100},ability='',item='')
        with patch('robust_preview_score.resolved',resolve),patch('robust_preview_score.damage_ratio',lambda *args:.3):
            r=select_robust(a,field,own,visible)
            self.assertEqual(r['scored_cells'],24300);self.assertEqual(r['distinct_worlds'],1)
            self.assertEqual(len(set(r['command'])),4)
            field.candidates=lambda *args:[]
            self.assertTrue(select_robust(a,field,own,visible)['unsupported'])

    def test_canned_ids_only(self):
        self.assertEqual(len(visible_roster('chateau')),6)
        with self.assertRaises(ValueError):visible_roster('current-ranked-opponent')
