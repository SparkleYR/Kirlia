"""Accuracy regressions from real use, public-data boundaries and engine checks."""
from copy import deepcopy
import json
from pathlib import Path
import unittest

from kirlia.advisor import LiveAdvisor
from kirlia.battle_state import BattleLedger
from kirlia.live_planner import LivePlanner
from kirlia.metagame import Metagame
from kirlia.simulator import SimulatorClient, FORMAT
from kirlia.data import build_database

ROOT = Path(__file__).resolve().parents[2]
READY = (ROOT/'out/showdown/simulator/kirlia-runtime.json').is_file()


def ocr(rows):
    return {'width':1000, 'height':500, 'text':' '.join(row[0] for row in rows),
        'lines':[{'text':text,'words':[{'text':text,'x':x*1000,'y':y*500,'width':75,'height':12}]} for text,x,y in rows]}


@unittest.skipUnless(READY, 'Install the resolved Champions runtime')
class TestOwnershipAndLedger(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not (ROOT/'out/champions.db').is_file():
            build_database(ROOT/'out/champions.db')

    def setUp(self):
        self.advisor = LiveAdvisor(ROOT/'out/champions.db')

    def test_primarina_cannot_acquire_kleavor_menu_from_single_nameplate(self):
        self.advisor.configure({'own_team':['Kleavor','Primarina'], 'opponent_team':['Venusaur','Gyarados']})
        view = self.advisor.observe(ocr([('Primarina',.284,.9),('Venusaur',.65,.05),('Gyarados',.82,.05),
            ('X-Scissor',.73,.51),('U-turn',.73,.62),('Battle Info',.7,.3)]))
        self.assertIsNone(view['selecting'])
        self.assertEqual(view['suggestions'],[])
        self.assertEqual(self.advisor.known['own'].get('primarina',{}).get('moves',[]),[])

    def test_illegal_import_is_atomic_and_poisoned_record_cannot_be_suggested(self):
        self.advisor.configure({'own_team':['Primarina']})
        with self.assertRaisesRegex(ValueError,'cannot learn'):
            self.advisor.configure({'own_team':[{'species':'Primarina','moves':['X-Scissor','U-turn']}]})
        self.assertEqual(self.advisor.own_team,['primarina'])
        self.advisor.note('primarina',moves=['xscissor','uturn','hypervoice'])
        self.assertEqual(self.advisor.known['own']['primarina']['moves'],['hypervoice'])

    def test_partial_menu_does_not_erase_previously_read_moves(self):
        self.advisor.configure({'own_team':[{'species':'Corviknight','moves':['Roost','Iron Defense']}], 'opponent_team':['Venusaur']})
        self.advisor.observe(ocr([('Corviknight',.285,.9),('Venusaur',.65,.05),('Iron Head',.7,.5),('Body Press',.7,.6),('Move Info',.7,.35)]))
        self.assertEqual(set(self.advisor.known['own']['corviknight']['moves']),{'roost','irondefense','ironhead','bodypress'})

    def test_names_outside_confirmed_roster_are_not_fuzzily_adopted(self):
        self.assertEqual(self.advisor.nameplate('Sylveon',['venusaur','gyarados']),[])
        self.assertEqual(self.advisor.nameplate('Haw/ucha',['hawlucha','victreebel'])[0]['id'],'hawlucha')

    def test_joined_ocr_nameplates_are_split_by_slot(self):
        frame=ocr([('Communicating',.4,.5),('Venusaur',.65,.05)])
        frame['lines'].append({'text':'Kleavor Primarina', 'words':[
            {'text':'Kleavor','x':118,'y':450,'width':65,'height':15},
            {'text':'Primarina','x':284,'y':450,'width':75,'height':15}]})
        view=self.advisor.observe(frame)
        self.assertEqual([row['species'] for row in view['active']['own']],['kleavor','primarina'])

    def test_mega_form_requires_explicit_evolution_and_preserves_boosts(self):
        self.advisor.configure({'own_team':[{'species':'Scizor','moves':['Bullet Punch','Protect'],'item':'Scizorite'}]})
        self.advisor.ledger.mon('own','scizor')['boosts']={'atk':2}
        self.feed('Scizor has Mega Evolved into Mega Scizor!')
        self.assertEqual(self.advisor.ledger.forms['own']['scizor'],'scizormega')
        self.assertEqual(self.advisor.ledger.mon('own','scizormega')['boosts'],{'atk':2})
        self.assertEqual(self.advisor.describe('scizormega')['item'],'Scizorite')

    def test_item_consumption_is_recorded_without_claiming_item_still_active(self):
        self.advisor.configure({'own_team':['Corviknight']})
        self.feed('Corviknight ate its Sitrus Berry!')
        self.assertFalse(self.advisor.ledger.mon('own','corviknight')['item_active'])
        self.assertEqual(self.advisor.describe('corviknight')['item'],'Sitrus Berry')

    def test_new_match_retains_explicit_own_import_but_clears_temporary_effects(self):
        self.advisor.configure({'own_team':[{'species':'Corviknight','moves':['Roost','Body Press'],'status':'slp'}], 'opponent_team':[{'species':'Gyarados','moves':['Dragon Dance']}]})
        self.advisor.reset()
        self.assertEqual(self.advisor.describe('corviknight')['moves'],['Roost','Body Press'])
        self.assertEqual(self.advisor.opponent_team,[])
        self.assertIsNone(self.advisor.ledger.mon('own','corviknight')['status'])

    def test_opponent_icons_need_two_consistent_preview_frames(self):
        class Icons:
            def preview(self,*args,**kwargs):
                return [{'species':mon} for mon in ('lucario','venusaur','charizard','gyarados','raichu','sylveon')]
        self.advisor.icons=Icons()
        frame=json.loads((ROOT/'tests/fixtures/champions-preview-ocr.json').read_text(encoding='utf-8'))
        first=self.advisor.observe(frame, image='unused.png')
        self.assertEqual(first['opponent_team'],[])
        second=self.advisor.observe(frame, image='unused.png')
        self.assertEqual(len(second['opponent_team']),6)

    def test_status_boost_and_item_corrections_validate_before_mutation(self):
        self.advisor.configure({'own_team':[{'species':'Corviknight','status':'slp','boosts':{'def':2},'nature':'Impish','evs':{'hp':32,'def':32,'spd':2}}]})
        record = self.advisor.ledger.mon('own','corviknight')
        self.assertEqual(record['status'],'slp'); self.assertEqual(record['boosts'],{'def':2})
        with self.assertRaises(ValueError):
            self.advisor.configure({'own_team':[{'species':'Primarina','evs':{'spa':252}}]})
        self.assertEqual(self.advisor.own_team,['corviknight'])

    def feed(self, text, decision=False):
        frame=ocr([(text,.1,.65)])
        self.advisor.ledger.ingest(self.advisor.lines(frame),'movetime' if decision else text.lower().replace(' ',''),self.advisor)

    def test_observed_sleep_persists_until_explicit_cure(self):
        self.advisor.configure({'own_team':['Corviknight']})
        self.feed('Corviknight fell asleep!')
        self.feed('An unrelated animation')
        self.assertEqual(self.advisor.ledger.mon('own','corviknight')['status'],'slp')
        self.feed('Corviknight woke up!')
        self.assertIsNone(self.advisor.ledger.mon('own','corviknight')['status'])

    def test_repeated_ocr_does_not_stack_boosts_and_next_turn_can(self):
        self.advisor.configure({'opponent_team':['Gyarados']})
        self.feed('Move Time',True)
        self.feed("The opposing Gyarados's Attack rose!")
        self.feed("The opposing Gyarados's Attack rose!")
        record=self.advisor.ledger.mon('opponent','gyarados')
        self.assertEqual(record['boosts']['atk'],1)
        self.feed('The opposing Gyarados used Dragon Dance!')
        self.feed('Move Time',True)
        self.feed("The opposing Gyarados's Attack rose!")
        self.assertEqual(record['boosts']['atk'],2)

    def test_ranked_setup_message_survives_cropped_name_and_repeat(self):
        self.advisor.configure({'own_team':['Rillaboom','Gyarados','Primarina'],
                                'opponent_team':['Corviknight','Primarina']})
        for name in ('orviknight','Corviknight'):
            self.feed(f"The opposing {name}'s Defense rose sharply!")
        self.assertEqual(self.advisor.ledger.mon('opponent','corviknight')['boosts'],{'def':2})
        self.feed("Gyarados's Defense and Sp. Def fell!")
        self.assertEqual(self.advisor.ledger.mon('own','gyarados')['boosts'],{'def':-1,'spd':-1})
        self.feed('Primarina protected itself!')
        self.assertEqual(self.advisor.ledger.mon('own','primarina')['protect_chain'],1)
        self.feed('Rillaboom became confused!')
        self.feed('Killaboom sna ed out of its confusion!')
        self.assertNotIn('confusion',self.advisor.ledger.mon('own','rillaboom')['volatiles'])

    def test_switch_resets_boosts_but_retains_major_status(self):
        ledger=BattleLedger()
        ledger.update_active({'own':[{'species':'corviknight','x':.12}],'opponent':[]})
        ledger.mon('own','corviknight').update(boosts={'def':4},status='slp')
        ledger.update_active({'own':[{'species':'primarina','x':.12}],'opponent':[]})
        self.assertEqual(ledger.mon('own','corviknight')['boosts'],{})
        self.assertEqual(ledger.mon('own','corviknight')['status'],'slp')

    def test_lone_survivor_keeps_setup_when_portrait_moves_left(self):
        ledger=BattleLedger()
        ledger.update_active({'opponent':[{'species':'wyrdeer','x':.65},{'species':'corviknight','x':.84}]})
        ledger.mon('opponent','corviknight').update(boosts={'def':2},active_turns=3)
        ledger.update_active({'opponent':[{'species':'corviknight','x':.65}]})
        self.assertEqual(ledger.slots['opponent'],{0:'corviknight'})
        self.assertEqual(ledger.mon('opponent','corviknight')['boosts'],{'def':2})

    def test_tailwind_trick_room_and_weather_have_observed_lifecycles(self):
        self.feed('Move Time',True)
        self.feed('The Tailwind blew from behind your team!')
        self.feed('The opposing Gyarados twisted the dimensions!')
        self.feed('The sunlight turned harsh!')
        ledger=self.advisor.ledger
        self.assertIsNotNone(ledger.sides['own']['tailwind'])
        self.assertIsNotNone(ledger.field['trickroom'])
        self.assertEqual(ledger.field['weather']['id'],'sunnyday')
        self.feed('The twisted dimensions returned to normal!')
        self.feed('The Tailwind petered out behind your team!')
        self.assertIsNone(ledger.field['trickroom']);self.assertIsNone(ledger.sides['own']['tailwind'])

    def test_meta_is_current_format_and_status_moves_have_measured_frequencies(self):
        meta=Metagame()
        self.assertEqual(meta.snapshot['format'],FORMAT)
        self.assertEqual(meta.snapshot['month'],'2026-09')
        self.assertEqual(meta.snapshot['battles'],1631943)
        self.assertGreater(dict(meta.ranked('venusaur','moves'))['sleeppowder'],.1)
        self.assertIn('not next-action',meta.snapshot['limitations'])
        self.assertNotIn('boomburst',meta.profile('rillaboom')['moves'])


    def test_fast_message_stream_does_not_reapply_boosts_in_full_frame(self):
        self.advisor.configure({'own_team':['Corviknight']})
        self.advisor.ledger.advance(1,'test')
        self.advisor.ledger.update_active({'own':[{'species':'corviknight','x':.1}]})
        message=ocr([("Corviknight's Defense rose sharply!",.1,.7)])
        self.assertTrue(self.advisor.observe_events(message))
        self.assertFalse(self.advisor.observe_events(message))
        self.advisor.observe_stream(message)
        self.advisor.ledger.advance(2,'inferred test cycle')
        self.advisor.observe_events(message)  # The same visible text survives a decision boundary.
        self.assertEqual(self.advisor.ledger.mon('own','corviknight')['boosts']['def'],2)
        self.advisor.observe_events(ocr([]))
        self.advisor.observe_events(message)  # A genuinely new occurrence can raise again.
        self.assertEqual(self.advisor.ledger.mon('own','corviknight')['boosts']['def'],4)


@unittest.skipUnless(READY, 'Install the resolved Champions runtime')
class TestCounterfactualEngine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not (ROOT/'out/champions.db').is_file():
            build_database(ROOT/'out/champions.db')
        cls.client=SimulatorClient()

    @classmethod
    def tearDownClass(cls):
        cls.client.close()

    def setUp(self):
        self.scenario={'own':[{'species':'corviknight','moves':['bodypress','ironhead','irondefense','roost'],'ability':'pressure','nature':'Impish','evs':{'hp':32,'def':32},'item':'leftovers'}],
            'opponent':[{'species':'tyranitar','moves':['crunch','rockslide','protect','dragondance'],'ability':'sandstream','nature':'Adamant','evs':{'hp':32,'atk':32},'item':'sitrusberry'}]}

    def analyze(self, scenario=None, ledger=None, joint=False):
        return self.client.request('live-model',scenarios=[scenario or self.scenario],ledger=ledger or {},joint=joint)

    @staticmethod
    def cell(model, move, side=0):
        return next(row for row in model['scenarios'][0]['damage'] if row['move']==move and row['side']==side)

    def test_body_press_uses_observed_defense_boost(self):
        normal=self.cell(self.analyze(),'bodypress')['max']
        boosted=self.cell(self.analyze(ledger={'pokemon':{'own':{'corviknight':{'boosts':{'def':2}}}}}),'bodypress')['max']
        self.assertGreater(boosted,normal*1.8)

    def test_solo_corviknight_has_one_target_and_no_immune_ground_recommendation(self):
        scenario={'own':[{'species':'rillaboom','moves':['highhorsepower','grassyglide','woodhammer']}],
                  'opponent':self.scenario['own'],'known_four':{'own':True,'opponent':True}}
        state={'pokemon':{'own':{'rillaboom':{'hp':.2}},'opponent':{'corviknight':{'hp':.83,'boosts':{'def':2}}}}}
        result=self.analyze(scenario,state,joint=True)
        moves=[rec['actions'][0]['move'] for rec in result['recommendations']]
        self.assertEqual(set(moves),{'grassyglide','woodhammer'})
        self.assertEqual(len(moves),len(set(moves)))

    def test_faster_ground_ko_changes_paired_plan_and_exposes_risk(self):
        from kirlia.simulator.client import MD_FORMAT
        client=SimulatorClient(format=MD_FORMAT)
        self.addCleanup(client.close)
        scenario={'own':[{'species':'heatran','moves':['earthpower','protect']},
                         {'species':'terrakion','moves':['closecombat'],'item':'focussash'}],
                  'opponent':[{'species':'excadrill','moves':['earthquake'],'nature':'Jolly','evs':{'spe':32,'atk':32}}]}
        state={'pokemon':{'own':{'heatran':{'hp':.35}},'opponent':{'excadrill':{'hp':.3}}}}
        result=client.request('live-model',scenarios=[scenario],ledger=state,joint=True)
        self.assertEqual(result['recommendations'][0]['actions'][0]['move'],'protect')
        attack=next(rec for rec in result['recommendations'] if rec['actions'][0]['move']=='earthpower')
        self.assertTrue(any(hit['actor']=='excadrill' and hit['move']=='earthquake' and hit['target']=='heatran'
                            and hit['foe_speed']>hit['own_speed'] and hit['min']>=hit['hp'] for hit in attack['incoming']))
        state['field']={'trickroom':{'id':'trickroom'}}
        result=client.request('live-model',scenarios=[scenario],ledger=state,joint=True)
        attack=next(rec for rec in result['recommendations'] if rec['actions'][0]['move']=='earthpower' and
                    rec['actions'][0]['target_side']=='foe')
        self.assertFalse(any(hit['actor']=='excadrill' and hit['target']=='heatran' for hit in attack['incoming']))

    def test_burn_reduces_physical_damage(self):
        normal=self.cell(self.analyze(),'ironhead')['max']
        burned=self.cell(self.analyze(ledger={'pokemon':{'own':{'corviknight':{'status':'brn'}}}}),'ironhead')['max']
        self.assertLess(burned,normal*.6)

    def test_liquid_voice_and_wise_glasses_affect_damage(self):
        scenario=deepcopy(self.scenario)
        scenario['own']=[{'species':'primarina','moves':['hypervoice','moonblast','calmmind','protect'],'ability':'liquidvoice','item':'wiseglasses'}]
        first=self.cell(self.analyze(scenario),'hypervoice')
        self.assertEqual(first['type'],'Water')
        scenario['own'][0]['item']=None
        self.assertGreater(first['max'],self.cell(self.analyze(scenario),'hypervoice')['max'])

    def test_flash_fire_blocks_fire_damage(self):
        scenario={'own':[{'species':'charizard','moves':['flamethrower','protect'],'ability':'blaze'}],
            'opponent':[{'species':'armarouge','moves':['psychic','protect'],'ability':'flashfire'}]}
        self.assertEqual(self.cell(self.analyze(scenario),'flamethrower')['max'],0)

    def test_tailwind_paralysis_and_trick_room_change_speed(self):
        normal=self.analyze()['scenarios'][0]['speeds'][0]['speed']
        state={'sides':{'own':{'tailwind':{'id':'tailwind'}}},'pokemon':{'own':{'corviknight':{'status':'par'}}},'field':{'trickroom':{'id':'trickroom'}}}
        adjusted=self.analyze(ledger=state)['scenarios'][0]['speeds'][0]
        self.assertLessEqual(abs(adjusted['speed']-normal),1)
        self.assertLess(adjusted['action_speed'],0)

    def test_illegal_live_move_fails_independent_engine_validation(self):
        scenario=deepcopy(self.scenario);scenario['own'][0].update(species='primarina',moves=['xscissor'])
        with self.assertRaisesRegex(Exception,'learnset'):
            self.analyze(scenario)

    def test_consumed_item_does_not_still_modify_damage(self):
        scenario=deepcopy(self.scenario);scenario['own'][0]['item']='lifeorb'
        active=self.cell(self.analyze(scenario),'ironhead')['max']
        consumed=self.cell(self.analyze(scenario,{'pokemon':{'own':{'corviknight':{'item_active':False}}}}),'ironhead')['max']
        self.assertGreater(active,consumed*1.2)

    def test_rollouts_include_status_moves_without_advancing_research_sessions(self):
        result=self.analyze(joint=True)
        self.assertTrue(result['recommendations'])
        self.assertTrue(all(row['scenarios']==1 for row in result['recommendations']))
        self.assertTrue(any(action['move'] in ('protect','dragondance') for response in result['scenarios'][0]['responses'] for action in response['actions']))

    def test_zero_pp_moves_are_not_available_in_rollout_choices(self):
        scenario=deepcopy(self.scenario)
        scenario['own'][0]['move_pp']={'bodypress':0}
        result=self.analyze(scenario,joint=True)
        self.assertTrue(all(action['move']!='bodypress' for row in result['recommendations'] for action in row['actions']))

    def test_repeated_guard_cannot_be_refined_from_only_one_lucky_roll(self):
        state={'turn':4,'pokemon':{'opponent':{'tyranitar':{'protected_turn':3,'protect_chain':1}}}}
        model=self.analyze(ledger=state,joint=True)
        self.assertGreater(model['search']['refinement_samples'],2)
        self.assertEqual(model['search']['root_samples'],model['search']['refinement_samples'])

    def test_choice_lock_prevents_changing_to_status_move(self):
        scenario=deepcopy(self.scenario);scenario['own'][0]['item']='choicescarf'
        result=self.analyze(scenario,{'pokemon':{'own':{'corviknight':{'last_move':'ironhead'}}}},joint=True)
        self.assertTrue(all(action['move']=='ironhead' for row in result['recommendations'] for action in row['actions']))

    def test_mega_responses_are_modeled_when_stone_is_a_hypothesis(self):
        scenario=deepcopy(self.scenario)
        scenario['opponent'][0]['item']='tyranitarite'
        scenario['allow_mega']={'own':False,'opponent':True}
        result=self.analyze(scenario)
        self.assertTrue(any(action.get('mega') for row in result['scenarios'][0]['responses'] for action in row['actions']))

    def test_unavailable_champions_item_is_rejected(self):
        scenario=deepcopy(self.scenario);scenario['own'][0]['item']='choiceband'
        with self.assertRaisesRegex(Exception,'Unavailable Champions'):
            self.analyze(scenario)

    def test_planner_uses_assumptions_and_never_reveals_prior_as_fact(self):
        advisor=LiveAdvisor(ROOT/'out/champions.db')
        advisor.configure({'own_team':[{'species':'Corviknight','moves':['Body Press','Iron Head','Iron Defense','Roost']}], 'opponent_team':['Tyranitar']})
        planner=LivePlanner(self.client,advisor.meta)
        scenarios,assumptions=planner.scenarios(advisor,{'own':[{'species':'corviknight'}],'opponent':[{'species':'tyranitar'}]})
        self.assertTrue(assumptions);self.assertTrue(scenarios)
        self.assertIsNone(advisor.describe('tyranitar','opponent')['item'])
        self.assertEqual(advisor.describe('tyranitar','opponent')['moves'],[])

    def test_preview_does_not_prove_bench_and_active_history_does(self):
        advisor=LiveAdvisor(ROOT/'out/champions.db')
        advisor.configure({'own_team':[{'species':'Corviknight','moves':['Body Press','Iron Head','Iron Defense','Roost']},
            {'species':'Primarina','moves':['Hyper Voice','Moonblast','Calm Mind','Protect']}]})
        planner=LivePlanner(self.client,advisor.meta)
        active={'own':[{'species':'corviknight','hp':1}], 'opponent':[{'species':'tyranitar','hp':1}]}
        self.assertEqual(planner.confirmed_bench(advisor,active,'own'),[])
        advisor.ledger.update_active({'own':[{'species':'primarina','hp':.7,'x':.1}]})
        advisor.ledger.update_active({'own':[{'species':'corviknight','hp':1,'x':.1}]})
        scenarios,_=planner.scenarios(advisor,active)
        self.assertEqual(scenarios[0]['bench']['own'][0]['species'],'primarina')
        self.assertEqual(advisor.ledger.mon('own','primarina')['hp'],.7)

    def test_switch_responses_survive_screening(self):
        scenario=deepcopy(self.scenario)
        scenario['bench']={'own':[], 'opponent':[{'species':'incineroar','moves':['fakeout','flareblitz','protect','partingshot'],'ability':'intimidate'}]}
        result=self.analyze(scenario)
        self.assertTrue(any(action.get('switch_to')=='incineroar' for response in result['scenarios'][0]['responses'] for action in response['actions']))

    def test_tournament_set_hypotheses_preserve_revealed_moves_and_items(self):
        advisor=LiveAdvisor(ROOT/'out/champions.db')
        planner=LivePlanner(self.client,advisor.meta)
        # Exercise set compatibility against the frozen training fixture independently of today's date.
        planner.tournaments.model=json.loads((ROOT/'src/python/kirlia/resources/tournament-model.json').read_text(encoding='utf-8'))
        profile=planner.tournaments.model['profiles']['venusaur']['sets'][0]
        advisor.configure({'opponent_team':['Venusaur']})
        advisor.note('venusaur',side='opponent',moves=[profile['moves'][0]],item=profile['item'])
        before=deepcopy(advisor.known)
        scenarios,assumptions=planner.scenarios(advisor,{'own':[{'species':'corviknight'}],'opponent':[{'species':'venusaur'}]})
        self.assertTrue(any('correlated tournament set' in row for row in assumptions))
        self.assertTrue(all(row['opponent'][0]['item']==profile['item'] and profile['moves'][0] in row['opponent'][0]['moves'] for row in scenarios))
        self.assertEqual(advisor.known,before)

    def test_two_turn_refinement_is_bounded_reproducible_and_can_be_disabled(self):
        result=self.analyze(joint=True)
        self.assertGreater(result['search']['second_turn_positions'],0)
        self.assertGreater(result['search']['continuation_nodes'],0)
        self.assertLessEqual(result['search']['continuation_nodes'],96)
        self.assertEqual(result,self.analyze(joint=True))
        shallow=self.client.request('live-model',scenarios=[self.scenario],joint=True,depth=1)
        self.assertEqual(shallow['search']['continuation_nodes'],0)

    def test_forced_replacement_and_semantic_move_order(self):
        scenario = deepcopy(self.scenario)
        scenario['own'][0]['moves'] = ['bodypress','ironhead']
        scenario['opponent'][0]['moves'] = ['crunch']
        scenario['bench'] = {'own': [], 'opponent':[{'species':'primarina','moves':['protect']}]}
        other = deepcopy(scenario)
        other['own'][0]['moves'].reverse()
        model = self.client.request('live-model', scenarios=[scenario,other], joint=True,
            ledger={'pokemon':{'opponent':{'tyranitar':{'hp':.01}}}})
        self.assertGreater(model['search']['replacement_positions'], 0)
        self.assertTrue(model['recommendations'])
        for row in model['recommendations']:
            self.assertEqual(row['scenarios'],2)
            self.assertTrue(row['adverse_reply'])

    def test_missing_current_own_hp_cannot_produce_a_paired_plan(self):
        advisor=LiveAdvisor(ROOT/'out/champions.db')
        advisor.configure({'own_team':[{'species':'Corviknight','moves':['Body Press','Roost']},
            {'species':'Primarina','moves':['Hyper Voice','Calm Mind']}], 'opponent_team':['Venusaur','Gyarados']})
        active={side:[{'species':mon,'name':advisor.data['species'][mon]['name'],'types':advisor.data['species'][mon]['types']} for mon in mons]
                for side,mons in (('own',['corviknight','primarina']),('opponent',['venusaur','gyarados']))}
        view={'active':active,'phase':'move_selection','selecting':'corviknight','visible_moves':['bodypress','roost'],'warnings':[],'suggestions':[]}
        LivePlanner(self.client,advisor.meta).analyze(advisor,view)
        self.assertEqual(view['analysis']['status'],'conditional')
        self.assertEqual(view['analysis']['reason_code'],'own_hp_unread')
        self.assertTrue(view['damage_estimates'])
        self.assertTrue(any('Current own HP is unreadable' in row['text'] for row in view['warnings']))
        self.assertFalse(any(len(row.get('actions',[]))>1 for row in view['suggestions']))


if __name__=='__main__':
    unittest.main()
