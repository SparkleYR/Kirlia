"""Offline variant-selection development tests; no private model or battles."""
import json
from pathlib import Path
from types import SimpleNamespace
from copy import deepcopy
import unittest

from kirlia.advisor import LiveAdvisor
from kirlia.engine.catalog import load_catalog
from kirlia.md_live import MDField
from tools.bench_risk_worlds import select_world,speed,risk

ROOT=Path(__file__).resolve().parents[2]
DB=ROOT/'out/champions-md.db'
def mon(species,moves,item,ability,nature='Serious',evs=None):
    return dict(species=species,moves=moves,item=item,ability=ability,nature=nature,evs=evs or {},move_pp={})
class Field:
    def __init__(self,rows):self.rows=rows
    def candidates(self,mon,*args,**kwargs):return self.rows.get(mon,[])
def candidate(row):return {**row,'weight':10,'md':True}

@unittest.skipUnless(DB.exists(),'Pinned public catalog required')
class RiskWorldTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        src=ROOT/'tests/fixtures/engine/sources.json'
        cls.catalog=load_catalog(json.loads(src.read_text())['rules'],src)
    def setUp(self):
        self.a=LiveAdvisor(DB)
        self.a.catalog=self.catalog
    def setup_worlds(self,opponent,own,alternative):
        self.a.opponent_team=[opponent['species'],'pelipper','arcanine','sneasler','garchomp','rillaboom']
        self.a.known['opponent']={}
        self.a.planner=SimpleNamespace(tournaments=Field({opponent['species']:[candidate(alternative)]}))
        world=dict(own=[own],opponent=[opponent],bench={'own':[],'opponent':[]})
        ledger={'turn':1,'pokemon':{'own':{own['species']:{'hp':1}},'opponent':{opponent['species']:{'hp':1}}}}
        return {'scenarios':[deepcopy(world) for _ in range(3)],'ledger':ledger}
    def test_order_flip_changes_only_last_world_not_facts(self):
        # Different generic species than the motivating recorded case:
        # Modest Gardevoir can outrun a neutral Garchomp only with Scarf.
        foe=mon('gardevoir',['moonblast','psychic','protect','shadowball'],'lifeorb','trace','Modest',{'spe':32})
        own=mon('garchomp',['dragonclaw','earthquake','protect','rockslide'],'leftovers','roughskin','Serious',{'spe':16})
        alt={**foe,'item':'choicescarf'}
        request=self.setup_worlds(foe,own,alt)
        before=deepcopy(self.a.known)
        result,meta=select_world(self.a,request)
        self.assertEqual(meta['kind'],'scarf_order_flip')
        self.assertEqual(result['scenarios'][:2],request['scenarios'][:2])
        self.assertEqual(result['scenarios'][-1]['opponent'][0]['item'],'choicescarf')
        self.assertEqual(request['scenarios'][-1]['opponent'][0]['item'],'lifeorb')
        self.assertEqual(before,self.a.known)
        original=speed(self.a,foe,'opponent',request['ledger'])
        opponent=speed(self.a,own,'own',request['ledger'])
        scarf=speed(self.a,alt,'opponent',request['ledger'])
        self.assertLess(original,opponent);self.assertLess(opponent,scarf)
    def test_already_faster_or_revealed_item_no_change(self):
        foe=mon('gardevoir',['moonblast','psychic','protect','shadowball'],'lifeorb','trace','Modest',{'spe':32})
        own=mon('torkoal',['eruption','protect','heatwave','earthpower'],'charcoal','drought')
        alt={**foe,'item':'choicescarf'}
        request=self.setup_worlds(foe,own,alt)
        self.assertIs(select_world(self.a,request)[0],request)
        request['scenarios'][0]['own'][0]['species']='garchomp'
        request['scenarios'][1]['own'][0]['species']='garchomp'
        request['scenarios'][2]['own'][0]['species']='garchomp'
        self.a.known['opponent']['gardevoir']={'item':'lifeorb'}
        self.assertIs(select_world(self.a,request)[0],request)
    def test_high_impact_coverage_and_known_move_constraints(self):
        foe=mon('garchomp',['dragonclaw','earthquake','rockslide','protect'],'leftovers','roughskin','Adamant',{'atk':32})
        own=mon('primarina',['moonblast','hypervoice','protect','haze'],'leftovers','liquidvoice')
        alt={**foe,'moves':['dragonclaw','earthquake','poisonjab','protect']}
        request=self.setup_worlds(foe,own,alt)
        result,meta=select_world(self.a,request)
        self.assertEqual(meta['kind'],'unrepresented_coverage')
        self.assertIn('poisonjab',result['scenarios'][-1]['opponent'][0]['moves'])
        self.a.known['opponent']['garchomp']={'moves':['rockslide']}
        self.assertIs(select_world(self.a,request)[0],request)
    def test_item_clause_and_consumed_item(self):
        foe=mon('gardevoir',['moonblast','psychic','protect','shadowball'],'lifeorb','trace','Modest',{'spe':32})
        own=mon('garchomp',['dragonclaw','earthquake','protect','rockslide'],'leftovers','roughskin','Serious',{'spe':16})
        request=self.setup_worlds(foe,own,{**foe,'item':'choicescarf'})
        self.a.known['opponent']['pelipper']={'item':'choicescarf'}
        self.assertIs(select_world(self.a,request)[0],request)
        self.a.known['opponent'].clear()
        request['ledger']['pokemon']['opponent']['gardevoir']['item_active']=False
        self.assertIs(select_world(self.a,request)[0],request)
    def test_public_field_candidate_on_actual_correlated_registration(self):
        # Real public M-D field signatures, no private model.
        field=MDField(self.catalog)
        own=mon('heatran',['heatwave','earthpower','flashcannon','protect'],'shucaberry','flashfire')
        opp='tyranitarmega'
        preview=['tyranitar','garchomp','sneasler','rillaboom','farigiraf','torkoal']
        self.a.opponent_team=preview
        rec={'item':'tyranitarite','moves':['knockoff'],'ability':'sandstream'}
        candidates=field.candidates('tyranitar',rec,self.a.opponent_team,form=opp)
        self.assertGreaterEqual(len(candidates),3)
        first=mon(opp,list(candidates[0]['moves']),'tyranitarite','sandstream',evs={'atk':32})
        request=self.setup_worlds(first,own,{**first})
        self.a.opponent_team=preview
        self.a.known['opponent'][opp]=rec
        self.a.planner=SimpleNamespace(tournaments=field)
        for w,c in zip(request['scenarios'],candidates):
            w['opponent'][0].update(moves=list(c['moves']),nature=c['nature'])
        result,meta=select_world(self.a,request)
        self.assertEqual(meta['status'],'replaced')
        candidate_set=result['scenarios'][-1]['opponent'][0]
        self.assertEqual(candidate_set['item'],'tyranitarite')
        self.assertEqual(candidate_set['ability'],'sandstream')
        self.assertIn('knockoff',candidate_set['moves'])
        candidates=field.candidates('tyranitar',rec,self.a.opponent_team,form=opp)
        self.assertTrue(any(c['item']==candidate_set['item'] and set(c['moves'])==set(candidate_set['moves']) for c in candidates))

    def test_non_three_world_or_identity_uncertainty_unchanged(self):
        self.assertEqual(select_world(self.a,{'scenarios':[]})[1]['status'],'unchanged_non_three_worlds')
        request={'scenarios':[{'opponent':[{'species':m}]} for m in ['gardevoir','gardevoir','garchomp']]}
        self.assertEqual(select_world(self.a,request)[1]['status'],'unchanged_identity_uncertainty')
