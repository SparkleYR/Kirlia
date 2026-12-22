"""Independent evidence and battle-state checks for M-D doubles."""
import json
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase, skipUnless

from kirlia.advisor import LiveAdvisor
from kirlia.engine.catalog import load_catalog
from kirlia.md_live import MDAdvisor, MDField
from kirlia.server import practice_sheet
from kirlia.simulator.client import MD_FORMAT, SimulatorClient
from test_manual_session import screen

ROOT=Path(__file__).resolve().parents[2]
DB=ROOT/'out/champions-md.db'
SOURCES=ROOT/'tests/fixtures/engine/sources.json'


@skipUnless(DB.exists(),'M-D database required')
class EvidenceTests(TestCase):
    def setUp(self):
        self.a=LiveAdvisor(DB)
        self.a.configure(dict(own_team=['Heatran','Primarina','Rillaboom','Salamence','Incineroar','Sneasler'],
                              opponent_team=['Archaludon','Pelipper','Regice','Heatran','Tatsugiri','Dondozo']))
        self.a.ledger.advance(2,'test')
        self.a.ledger.slots['opponent']={0:'archaludon',1:'pelipper'}

    def say(self,*lines):
        self.a.observe_events(screen([(line,.46,.75) for line in lines]),manual=True)

    def test_tailwind_evidence_order_and_end(self):
        self.say('The opposing Pelipper used Tailwind!')
        effect=self.a.ledger.sides['opponent']['tailwind']
        self.assertEqual((effect['remaining'],effect['source']),([4,4],'inferred from move execution'))
        self.say('A tailwind s9ged blowing on the opposing side!')
        self.assertEqual(effect['source'],'observed effect banner')
        self.a.ledger.advance(3,'test')
        self.say('A tailwind started blowing on the opposing side!')
        self.assertEqual(self.a.ledger.sides['opponent']['tailwind']['remaining'],[3,3])
        self.a.ledger.advance(5,'test')
        self.assertEqual(effect['remaining'],[1,1])
        self.say("The opposin ide's tailwind.petered out!")
        self.assertIsNone(self.a.ledger.sides['opponent']['tailwind'])

    def test_failed_setup_is_rolled_back(self):
        self.say('The opposing Pelipper used Tailwind!')
        self.say('But it failed!')
        self.assertIsNone(self.a.ledger.sides['opponent']['tailwind'])

    def test_self_effect_reconciles_hit_and_corrupted_compound_banner(self):
        self.say('The opposing Archaludon used Draco Meteor!')
        r=self.a.ledger.mon('opponent','archaludon')
        self.assertNotIn('spa',r['boosts'])
        self.say("It's not very effective on Heatran.")
        self.say("The opposin�qchaludon's Sp. Atk harshly fell!")
        self.say("The opposing Archaludon's Special Attack fell harshly!")
        self.assertEqual(r['boosts']['spa'],-2)
        self.a.ledger.advance(3,'test')
        self.say('The opposing Archaludon used Draco Meteor!')
        self.say("The opposing.&ch�ludon's Sp. Atk harshly fell!")
        self.assertEqual(r['boosts']['spa'],-4)
        self.say('Primarina used Haze!')
        self.assertFalse(r['boosts'])

    def test_commander_links_actor_and_partner_until_host_faints(self):
        self.say("The opposing Tatsugiri wasswallowed by Dondozo and became")
        self.say("The opposing Tatsugiri was swallowed by Dondozo and became Dondozo's")
        self.say("The opposing Dondozo's Attack and Sp. Atk rose sharply!")
        state=self.a.ledger.snapshot()
        self.assertEqual(state['interactions']['opponent']['partner'],'tatsugiri')
        self.assertEqual(state['pokemon']['opponent']['dondozo']['boosts'],dict.fromkeys(('atk','def','spa','spd','spe'),2))
        self.say("Dondozo fainted!")
        self.assertFalse(self.a.ledger.snapshot()['interactions'])
        self.assertFalse(self.a.ledger.mon('opponent','tatsugiri')['fainted'])

    def test_flash_fire_and_policy_keep_the_correct_side_and_stage(self):
        from kirlia import manual_state
        self.a.ledger.slots['opponent']={0:'heatran',1:'regice'}
        self.a.foe_aliases={'costcodog':{'heatran'},'kurikuri':{'regice'}}
        self.say("The power of theopposing Costco Dog's Fire-type moves rose!")
        r=self.a.ledger.mon('opponent','heatran')
        self.assertIn('flashfire',r['volatiles'])
        self.assertNotIn('flashfire',self.a.ledger.mon('own','heatran')['volatiles'])
        self.say("The opposing Costco Dog put in a substitute!")
        self.assertIn('substitute',r['volatiles'])
        lines=[dict(x=.83,y=.36,text="Kuri-Kuri's"),dict(x=.83,y=.42,text="Weakness Policy")]
        manual_state.messages(self.a,lines,True)
        self.say("The opposing Kuri-Kuri's Attack and Sp. Atk rose sharply!")
        self.say("The opposing Kuri-Kuri's Special Attack rose sharply!")
        regice=self.a.ledger.mon('opponent','regice')
        self.assertEqual(regice['boosts'],dict(atk=2,spa=2))
        self.assertFalse(regice['item_active'])


@skipUnless((ROOT/'out/engine/md/upstream/dist/sim/index.js').is_file(),'M-D simulator required')
class TacticalTests(TestCase):
    @skipUnless(DB.exists(), 'M-D database required')
    def test_preview_stress_archetypes(self):
        cases={
            'snow':['regieleki','froslass','regice','heatran','basculegion','scrafty'],
            'rain':['pelipper','basculegion','archaludon','incineroar','rillaboom','sneasler'],
            'sun':['charizard','venusaur','torkoal','heatran','garchomp','indeedeef'],
            'Trick Room':['indeedeef','farigiraf','hatterene','torkoal','kingambit','incineroar'],
            'Commander':['dondozo','tatsugiri','sneasler','sinistcha','archaludon','pelipper'],
            'screens':['grimmsnarl','regice','froslass','incineroar','dragonite','gholdengo'],
            'Psychic Terrain':['indeedeef','armarouge','torkoal','incineroar','sneasler','kingambit'],
            'setup':['kingambit','gholdengo','scizor','kommoo','rillaboom','incineroar'],
            'defensive':['milotic','sinistcha','heatran','rillaboom','corviknight','scrafty'],
        }
        with SimulatorClient(format=MD_FORMAT) as client:
            # Preview uses the distributed frozen preview weights and field
            # evidence, not the separately generated execution-model bundle.
            a=MDAdvisor.__new__(MDAdvisor)
            LiveAdvisor.__init__(a,DB)
            c=load_catalog(json.loads(SOURCES.read_text())['rules'], SOURCES)
            a.policy_status=client.request('policy-status')
            a.planner=SimpleNamespace(client=client,tournaments=MDField(c))
            six=client.validate(practice_sheet()['paste'])['team']
            a.configure(dict(own_team=six))
            for expected,foe in cases.items():
                with self.subTest(expected=expected):
                    plan=a.learned_preview(a.own_team,foe)
                    self.assertEqual(len(set(plan['recommended']['command'])),4)
                    self.assertIn(expected,plan['tactical_validation']['archetypes'])
                    if expected=='snow':
                        self.assertNotEqual(set(plan['recommended']['lead']),{'salamence','rillaboom'})
            self.assertGreater(a.planner.tournaments.metadata()['public_move_executions'],1000)

    def test_commander_and_tailwind_are_reflected_in_simulated_legality_and_speed(self):
        scenario=dict(own=[dict(species='rillaboom',moves=['woodhammer','protect']),dict(species='heatran',moves=['protect','earthpower'])],
                      opponent=[dict(species='dondozo',moves=['protect','wavecrash']),dict(species='tatsugiri',ability='commander',moves=['muddywater','protect'])])
        ledger=dict(turn=4,interactions={'opponent':dict(host='dondozo',partner='tatsugiri')},
            pokemon={'opponent':{'dondozo':{'boosts':dict.fromkeys(('atk','def','spa','spd','spe'),2)}}})
        with SimulatorClient(format=MD_FORMAT) as client:
            result=client.request('live-model',scenarios=[scenario],ledger=ledger)
            ledger['sides']={'opponent':{'tailwind':{'id':'tailwind','remaining':[1,1]}}}
            faster=client.request('live-model',scenarios=[scenario],ledger=ledger)
        def speed(result):
            return next(r['speed'] for r in result['scenarios'][0]['speeds'] if r['actor']=='dondozo')
        self.assertEqual(speed(faster),2*speed(result))
        for result in (result,faster):
            self.assertTrue(result['recommendations'])
            for rec in result['recommendations']:
                self.assertFalse(any(a.get('target')=='tatsugiri' for a in rec['actions']))
            for r in result['scenarios'][0]['responses']:
                self.assertFalse(any(a.get('actor')=='tatsugiri' for a in r['actions']))

    def test_confirmed_flash_fire_and_substitute_use_simulator_rules(self):
        scenario=dict(own=[dict(species='heatran',ability='flashfire',moves=['heatwave','earthpower']),
                           dict(species='primarina',ability='liquidvoice',moves=['hypervoice','protect'])],
                      opponent=[dict(species='heatran',ability='flashfire',moves=['protect','heatwave']),
                                dict(species='regice',ability='icebody',moves=['blizzard','protect'])])
        ledger={'turn':4,'pokemon':{'opponent':{'heatran':{'volatiles':{'flashfire':{},'substitute':{}}}}}}
        with SimulatorClient(format=MD_FORMAT) as client:
            result=client.request('live-model',scenarios=[scenario],ledger=ledger)
        def damage(move,target,side):
            return next(r for r in result['scenarios'][0]['damage'] if r['move']==move and r['target']==target and r['side']==side)
        self.assertEqual(damage('heatwave','heatran',0)['max'],0)
        self.assertGreater(damage('hypervoice','heatran',0)['max'],0)

    def test_encore_previous_move_restores_without_throwing(self):
        scenario=dict(own=[dict(species='heatran',moves=['heatwave','earthpower'])],
                      opponent=[dict(species='whimsicott',moves=['encore','moonblast'])])
        ledger={'turn':3,'pokemon':{'own':{'heatran':{'last_move':'earthpower','volatiles':{'encore':{}}}}}}
        with SimulatorClient(format=MD_FORMAT) as client:
            result=client.request('live-model',scenarios=[scenario],ledger=ledger)
        self.assertTrue(result['recommendations'])
        self.assertTrue(all(a.get('move')=='earthpower' for r in result['recommendations'] for a in r['actions']))
