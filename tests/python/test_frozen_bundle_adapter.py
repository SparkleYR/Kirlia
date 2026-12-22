"""Leakage and dispatch checks, deliberately without research/private weights."""
from copy import deepcopy
import json
from pathlib import Path
from subprocess import TimeoutExpired
import unittest

from kirlia.advisor import LiveAdvisor
from kirlia.engine.catalog import load_catalog
from tools.bench_frozen_bundle import evaluate, hydrate

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT/'out/champions-md.db'
SKIP = unittest.skipUnless(DB.is_file(), 'pinned M-D database required')


class StubPlanner:
    """Not a model: check capture interception and dispatch only."""
    cache_key = None
    experimental_first_entry_coverage = False

    def evaluate_position(self, scenarios, ledger, joint, depth=2):
        return {'stub': True}

    def analyze(self, advisor, result):
        worlds = [deepcopy(advisor.known)]
        self.evaluate_position(worlds, advisor.ledger.snapshot(), True, 1)
        result['analysis'] = {'status':'stub'}


def fixture():
    own = ['garchomp','charizard','arcanine','rillaboom','sneasler','primarina']
    opponent = ['pelipper','archaludon','salamence','incineroar','heatran','whimsicott']
    own_seen = {m:{'hp': .8,'active_turns':1} for m in own[:4]}
    opp_seen = {'pelipper': {'hp':.9,'was_active':True,'moves':['tailwind'],'ability':'drizzle'},
                'archaludon': {'hp':.65,'was_active':True,'moves':['dracometeor'],'item':'assaultvest'}}
    return {'id':'synthetic','own_team':[{'species':m} for m in own],
            'opponent_preview': opponent, 'ledger':{'turn':2,'pokemon':{'own':own_seen,'opponent':opp_seen}},
            'scenario':{'own':[{'species':m} for m in own[:2]],'bench':{'own':[{'species':m} for m in own[2:4]]},
                        'opponent':[{'species':m,'item':'focussash','moves':['protect'],
                                     'ability':'unrelated_guess','nature':'Timid','evs':{'spe':32}} for m in opponent[:2]]}}


@SKIP
class FrozenAdapterTests(unittest.TestCase):
    def setUp(self):
        self.advisor=LiveAdvisor(DB,planner=StubPlanner())
        self.advisor.model={'model_id':'stub-no-execution-weights'}

    def test_synthetic_enemy_sets_never_reach_planner(self):
        payload=fixture()
        first=evaluate(self.advisor,payload,scenarios_only=True)
        payload['scenario']['opponent'][0].update(item='choiceband',moves=['tackle'],nature='Hardy',evs={'atk':32})
        payload['scenario']['bench']['opponent']=[{'species':'heatran','moves':['protect']}]
        second=evaluate(self.advisor,payload,scenarios_only=True)
        self.assertEqual(first['request'],second['request'])
        self.assertEqual(first['status'],'scenarios_only')
        self.assertIs(first['experimental_first_entry_coverage'],False)
        self.assertIsNone(first['results'])
        known=first['request']['scenarios'][0]['opponent']
        self.assertEqual(known['pelipper']['moves'],['tailwind'])
        self.assertNotIn('item',known['pelipper'])
        self.assertNotIn('nature',known['pelipper'])
        self.assertEqual(known['archaludon']['item'],'assaultvest')
        self.assertEqual(known['heatran']['moves'], [])  # preview identity only
        self.assertFalse(known['heatran']['item'])
        self.assertNotIn('heatran', first['request']['ledger']['pokemon']['opponent'])

    def test_no_active_identity_without_observation(self):
        payload=fixture()
        payload['scenario']['opponent'][0]['species']='heatran'
        with self.assertRaises(ValueError):
            hydrate(self.advisor,payload)

    def test_confirmed_stretchy_mega_maps_to_stretchy_preview_and_rejects_wrong_style(self):
        source=ROOT/'tests/fixtures/engine/sources.json'
        self.advisor.catalog=load_catalog(json.loads(source.read_text())['rules'],source)
        sample=fixture()
        sample['opponent_preview'][:2]=['tatsugiristretchy','dondozo']
        sample['ledger']['pokemon']['opponent']={
            'tatsugiristretchymega':{'hp':.7,'was_active':True,'moves':['muddywater'],'item':'tatsugirinite'},
            'dondozo':{'hp':.8,'was_active':True,'moves':['protect']}}
        sample['scenario']['opponent']=[{'species':'tatsugiristretchymega'},{'species':'dondozo'}]
        hydrate(self.advisor,sample)
        self.assertEqual(self.advisor.ledger.forms['opponent'],{'tatsugiristretchy':'tatsugiristretchymega'})
        sample['opponent_preview'][0]='tatsugiridroopy'
        with self.assertRaises(ValueError):
            hydrate(self.advisor,sample)

    def test_full_dispatch_uses_wrapped_evaluator_and_restores_method(self):
        original=self.advisor.planner.evaluate_position
        result=evaluate(self.advisor,fixture())
        self.assertEqual(result['status'],'stub')
        self.assertEqual(result['request']['depth'],1)
        self.assertIsNotNone(result['elapsed']['simulator_rpc_s'])
        self.assertEqual(self.advisor.planner.evaluate_position,original)


    def test_reap_timeout_is_an_explicit_censored_result(self):
        def timed_out(*_):
            raise TimeoutExpired('simulator', 3)
        self.advisor.planner.evaluate_position=timed_out
        result=evaluate(self.advisor,fixture())
        self.assertEqual(result['status'],'timeout')
        self.assertEqual(result['results']['suggestions'],[])
        self.assertIsNotNone(result['elapsed']['simulator_rpc_s'])
        self.assertIs(self.advisor.planner.evaluate_position,timed_out)


if __name__=='__main__':
    unittest.main()
