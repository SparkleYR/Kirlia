"""Synthetic commands plus an optional, read-only replay of the completed rain game."""
import gzip
import json
from pathlib import Path
import unittest
from tempfile import TemporaryDirectory

from kirlia.advisor import LiveAdvisor
from kirlia.md_live import MDAdvisor
from kirlia.server import practice_sheet, retire_old_roster
from kirlia.simulator.client import SimulatorClient, MD_FORMAT
from kirlia import manual_state
from test_manual_session import screen

ROOT=Path(__file__).resolve().parents[2]
DB=ROOT/'out/champions-md.db'
MODELS=ROOT/'out/engine/md/audit-v2/validated/models'
TRACE=ROOT/'out/live/manual-20261220T171544Z-1cac0c/trace.jsonl.gz'


@unittest.skipUnless(DB.exists(),'M-D catalog')
class Doubles(unittest.TestCase):
    def test_hp_never_crosses_into_the_other_slot(self):
        lines=[dict(x=.72,y=.109,text='53 %'),dict(x=.894,y=.109,text='9300')]
        self.assertEqual(manual_state.opposing_hp(lines,1)[0],.93)
        self.assertIsNone(manual_state.opposing_hp(lines[:1],1))

    def test_withdrawal_resets_temporary_state_and_preserves_burn(self):
        a=LiveAdvisor(DB)
        a.configure(dict(opponent_team=['Swampert']))
        a.ledger.slots['opponent'][0]='swampert'
        mon=a.ledger.mon('opponent','swampert')
        mon.update(last_move='protect',status='brn',boosts={'atk':-1},protect_chain=1,volatiles={'confusion':{}})
        a.observe_events(screen([('Opponent withdrew Swampert!',.22,.72)]))
        self.assertEqual((mon['boosts'],mon['volatiles'],mon['status'],mon['last_move']),({},{},'brn',None))
        self.assertNotIn('protect_chain',mon)
        self.assertFalse(a.ledger.slots['opponent'])

    def test_party_guidance_distinguishes_switch_pivot_and_replacement(self):
        a=MDAdvisor.__new__(MDAdvisor)
        LiveAdvisor.__init__(a,DB)
        a.manual_policy=True
        a.own_team=a.brought=['incineroar','salamence','heatran','primarina']
        a.ledger.slots['own']={0:'incineroar',1:'salamence'}
        a.last_active={'own':[{'species':'primarina'},{'species':'salamence'}]}
        a.ledger.turn=3
        view={'ranked_controls':dict(rows=dict(enumerate(a.brought)),hp={0:30,1:98,2:0,3:187}),'suggestions':[]}
        a.ledger.mon('own','heatran')['fainted']=True
        plan=dict(plan_kind='joint',title='Incineroar to Primarina + Protect',
                  actions=[dict(kind='switch',switch_to='primarina'),dict(move='protect')])
        a.remember_plan({'suggestions':[plan]},a.position_key())
        manual_state.switch_advice(a,view,[])
        self.assertIn('Switch as planned',view['suggestions'][0]['title'])
        a.ledger.mon('own','incineroar').update(last_move='partingshot',last_move_turn=3)
        view['suggestions']=[]
        manual_state.switch_advice(a,view,[])
        self.assertEqual(view['suggestions'][0]['title'],'Pivot from Incineroar to Primarina')
        view['ranked_controls']['hp'][0]=0
        view['suggestions']=[]
        manual_state.switch_advice(a,view,[])
        self.assertEqual([r['title'] for r in view['suggestions']],['Replace Incineroar with Primarina'])

    def test_retired_sets_cannot_leak_back_into_a_new_match(self):
        with TemporaryDirectory() as directory:
            a=LiveAdvisor(DB,profile_path=Path(directory)/'profile.json')
            old=['dragonite','incineroar','rillaboom','heatran','primarina','terrakion']
            a.configure(dict(own_team=[dict(species=m,moves=['Protect']) for m in old]))
            a.profile.data['collection']['dragonite']={'access':'permanent'}
            a.profile.data['review']=[dict(species=m) for m in old]
            new=['salamence',*old[1:5],'sneasler']
            a.configure(dict(own_team=[dict(species=m,moves=['Protect']) for m in new]))
            retire_old_roster(a)
            self.assertEqual(set(a.profile.team()['sets']),set(new))
            self.assertNotIn('dragonite',a.ledger.mons['own'])
            self.assertFalse(a.profile.data['review'])
            self.assertIn('dragonite',a.profile.data['collection'])
            a.reset()
            self.assertEqual(a.own_team,new)

    @unittest.skipUnless(TRACE.exists() and (MODELS/'manifest.json').exists(),'completed local rain trace')
    def test_full_rain_trace(self):
        # No screenshots are stored. Replay actual OCR and the confirmed preview
        # icon and selected-tab reads only. No later results feed earlier decisions.
        with SimulatorClient(format=MD_FORMAT,timeout=15) as c:
            a=MDAdvisor(DB,c,MODELS)
            a.configure(dict(own_team=c.validate(practice_sheet()['paste'])['team']))
            search=a.battle_advice
            index=-1
            commands=switches=0
            turns=[]
            with gzip.open(TRACE,'rt',encoding='utf8') as source:
                for line in source:
                    event=json.loads(line)
                    if event['kind']=='event_ocr':
                        a.observe_manual_events(event['ocr'])
                    if event['kind']!='engine_observation':
                        continue
                    index+=1
                    archived=event['observation']
                    if archived['phase']=='preview':
                        a.opponent_team=[m['species'] for m in archived['opponent_team']]
                        tabs=archived['ranked_controls'].get('picked',[])
                        if len(tabs)==4:
                            a.brought=[a.own_team[n] for n in tabs]
                            for m in a.brought:
                                a.ledger.mon('own',m)
                    run=index in (88,166,239,334,439,524)
                    a.battle_advice=search if run else lambda v:manual_state.pending_slot(a,v)
                    view=a.observe_manual(event['ocr'])
                    if view['controls'].get('choice') in ('fight_or_switch','move_selection'):
                        commands+=1
                        self.assertEqual([len(side) for side in view['active'].values()],[2,2],index)
                    if view['phase']=='switch_selection':
                        switches+=1
                        first=view['suggestions'][0]
                        self.assertEqual(first['plan_kind'],'replacement')
                        self.assertEqual(first['actions'][0]['switch_to'],'heatran' if index<400 else 'primarina')
                    if run:
                        turns.append(a.ledger.turn)
                        self.assertTrue(view['analysis']['policy']['active'])
                        best=view['suggestions'][0]
                        self.assertEqual(len(best['actions']),2)
                        self.assertFalse(all(x.get('move')=='protect' for x in best['actions']))
                    if index==166:
                        self.assertEqual(a.ledger.mon('opponent','archaludon')['boosts']['def'],2)
                        self.assertEqual(view['active']['opponent'][1]['hp'],.87)
                        self.assertGreater(view['analysis']['search']['policy_rollouts']['finished'],0)
                        self.assertEqual(best['actions'][0]['move'],'dracometeor')
                        self.assertEqual(best['actions'][0]['target'],'pelipper')
                        self.assertEqual(best['actions'][1]['switch_to'],'heatran')
                        self.assertIn('Swampert',best['why'])
                    if index==239:
                        self.assertEqual(len(view['unknown_slot']['possible']),3)
                        self.assertNotIn('sriracha',a.foe_aliases)
                    if index==439:
                        self.assertEqual(a.ledger.mon('opponent','archaludon')['boosts'],{'def':4,'spa':1})
                        self.assertEqual(a.ledger.mon('opponent','archaludon')['hp'],.19)
            self.assertEqual(turns,[1,2,3,4,5,6])
            self.assertEqual((index+1,commands,switches),(591,117,44))
            self.assertEqual(a.ledger.forms['opponent']['charizard'],'charizardmegay')
            self.assertIn('wideguard',a.known['opponent']['pelipper']['moves'])
            self.assertIn('electroshot',a.known['opponent']['archaludon']['moves'])
            self.assertIn('earthquake',a.known['opponent']['swampert']['moves'])
