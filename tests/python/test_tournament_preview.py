import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'))
from tournament_preview_coherent import select_plan,visible_roster
from tournament_preview_trial import validate_panel


class CoherentPreviewTests(unittest.TestCase):
    def test_ninety_coherent_four_plans(self):
        own=[dict(species=f'a{i}') for i in range(6)]
        visible=[f'b{i}' for i in range(6)]
        data={'moves':{'hit':{'category':'Physical','priority':0}}}
        def resolve(a,s,m,max_offense=False):
            return dict(mon=m,moves=['hit'],stats={'spe':100},ability='')
        def damage(a,s,t,m):
            if s['mon'].startswith('a'):
                return 1 if s['mon'][-1]==t['mon'][-1] else .1
            return .2 if t['mon'][-1] in '0123' else 1
        a=SimpleNamespace(data=data)
        field=SimpleNamespace(candidates=lambda *args:[{}])
        with patch('tournament_preview_coherent.resolved',resolve),patch('tournament_preview_coherent.damage_ratio',damage):
            r=select_plan(a,field,own,visible)
        self.assertEqual(r['plans'],90)
        self.assertEqual(len(set(r['command'])),4)
        self.assertFalse(set(r['command'])-set(m['species'] for m in own))

    def test_unsupported_foe_not_invented(self):
        with patch('tournament_preview_coherent.resolved',lambda *args,**kwargs:{}):
            r=select_plan(None,SimpleNamespace(candidates=lambda *args:[]),[{'species':f'a{i}'} for i in range(6)],[f'b{i}' for i in range(6)])
        self.assertTrue(r['unsupported'])
        self.assertEqual(len(r['missing_signatures']),6)

    def test_only_sealed_roster_ids(self):
        self.assertEqual(len(visible_roster("arena7b")),6)
        for unsupported in ("custom","../anything","current-ranked-opponent"):
            with self.assertRaises(ValueError):visible_roster(unsupported)

    def test_panel_must_contain_three_distinct_legal_registrations(self):
        team=[{'species':f'm{i}'} for i in range(6)]
        rows=[{'id':str(i),'team':team,'lead':'1234'} for i in range(3)]
        self.assertEqual(validate_panel({'rosters':rows}),rows)
        with self.assertRaises(ValueError):validate_panel({'rosters':rows[:2]})
