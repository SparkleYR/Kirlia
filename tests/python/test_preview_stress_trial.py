"""Small analytic controls for the experimental offline preview stress diagnostic."""
import importlib.util
from pathlib import Path
import unittest
from types import SimpleNamespace

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('preview_stress_trial',ROOT/'tools/preview_stress_trial.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class PreviewStressTrialTest(unittest.TestCase):
    def setUp(self):
        self.a=SimpleNamespace(data={'moves':{'spread':dict(type='Dragon',basePower=150,category='Special',
            target='allAdjacentFoes',priority=0)},
            'type_chart':{'dragon':dict(damage_taken={'Dragon':1}),'grass':dict(damage_taken={'Dragon':0}),
                         'fairy':dict(damage_taken={'Dragon':3})}})
        def profile(types,speed,ability='',moves=()):
            return dict(types=types,stats={'hp':180,'spa':150,'spd':110,'spe':speed},ability=ability,item='',moves=moves)
        self.attack=profile(['Dragon'],210,'dragonsmaw',['spread'])
        self.weak=profile(['Dragon'],190)
        self.neutral=profile(['Grass'],110)
        self.immune=profile(['Fairy'],80)
        self.support=profile(['Grass'],110,moves=['helpinghand'])
    def test_immune_active_and_support(self):
        self.assertEqual(m.damage_ratio(self.a,self.attack,self.immune,'spread',True),0)
        self.assertGreater(m.damage_ratio(self.a,self.attack,self.neutral,'spread',True),
                           m.damage_ratio(self.a,self.attack,self.neutral,'spread',False))
        self.assertGreater(m.early_pressure(self.a,self.attack,[self.weak,self.neutral],self.support),
                           m.early_pressure(self.a,self.attack,[self.immune,self.neutral],self.support))
    def test_speed_order(self):
        self.attack['stats']['spe']=80
        self.assertEqual(m.early_pressure(self.a,self.attack,[self.weak,self.neutral],self.support),0)
    def test_supported_signature_diversity(self):
        rows=[dict(item='lifeorb',nature=str(i),moves=['spread']) for i in range(3)]
        scarf=dict(item='choicescarf',moves=['spread']); hh=dict(item='berry',moves=['helpinghand'])
        self.assertEqual(m.select_signatures(rows+[scarf,hh]),rows+[scarf,hh])
        self.assertEqual(m.select_signatures(rows),rows)
if __name__=='__main__':unittest.main()
