"""Static development diagnostic regression; no simulator or private models."""
import json
from pathlib import Path
import unittest

from kirlia.engine.catalog import load_catalog
from kirlia.md_live import MDField
from tools.audit_targeted_sets import make_requests, report

ROOT=Path(__file__).resolve().parents[2]
class TargetedSetStudy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src=ROOT/'tests/fixtures/engine/sources.json'
        cls.catalog=load_catalog(json.loads(src.read_text())['rules'],src)
        cls.field=MDField(cls.catalog)
    def test_public_counts_and_conditional_ranks(self):
        r=report(self.field)
        self.assertEqual(r['regidrago']['scarf'],103)
        self.assertEqual(r['regidrago']['scarf_with_farigiraf'],28)
        self.assertEqual(r['regidrago']['with_farigiraf'],100)
        self.assertEqual(r['regidrago']['initial']['matching_ranks'][0],4)
        t=r['tyranitar']
        self.assertEqual((t['high_horsepower'],t['stone'],t['stone_and_hhp']),(11,150,5))
        self.assertEqual(t['before_mega']['first_match']['item'],'assaultvest')
        self.assertEqual(t['confirmed_mega']['first_match']['item'],'tyranitarite')
        self.assertEqual(t['confirmed_mega']['matching_ranks'][0],7)
        self.assertEqual(t['confirmed_mega_and_moves']['matching_ranks'],[1,2,3,4])
    def test_only_last_hypothesis_is_replaced(self):
        for row in make_requests(self.field):
            a,b=row['baseline'],row['alternative']
            self.assertEqual(a['ledger'],b['ledger'])
            self.assertEqual(a['scenarios'][:2],b['scenarios'][:2])
            self.assertEqual(a['scenarios'][2]['own'],b['scenarios'][2]['own'])
            self.assertEqual(a['scenarios'][2]['opponent'][1],b['scenarios'][2]['opponent'][1])
            self.assertNotEqual(a['scenarios'][2]['opponent'][0],b['scenarios'][2]['opponent'][0])
            for s in a['scenarios']+b['scenarios']:
                for mon in s['own']+s['opponent']:
                    self.assertTrue(set(mon['moves'])<=set(self.catalog.species[mon['species']]['moves']))
                    self.assertLessEqual(sum(mon['evs'].values()),66)
