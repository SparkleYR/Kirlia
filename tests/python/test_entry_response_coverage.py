"""Public M-D fixture coverage, without private execution weights or simulator search."""
import json
from pathlib import Path
from copy import deepcopy
import unittest

from kirlia.advisor import LiveAdvisor
from kirlia.engine.catalog import load_catalog
from kirlia.form_identity import registered_source
from kirlia.manual_state import base
from kirlia.live_planner import LivePlanner
from kirlia.md_live import MDField, MDPlanner
from kirlia.metagame import Metagame
from kirlia.simulator.client import MD_FORMAT

ROOT=Path(__file__).resolve().parents[2]
DB=ROOT/'out/champions-md.db'
SOURCES=ROOT/'tests/fixtures/engine/sources.json'

@unittest.skipUnless(DB.is_file(),'M-D database required')
class EntryResponseCoverage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.catalog=load_catalog(json.loads(SOURCES.read_text())['rules'],SOURCES)
    def setUp(self):
        self.a=LiveAdvisor(DB)
        self.a.catalog=self.catalog
        self.a.manual_policy=True
        self.a.configure({'own_team':[{'species':'rillaboom','moves':['woodhammer','protect','fakeout','grassyglide']}],
                          'opponent_team':['golisopod']},persist_team=False)
        self.a.ledger.forms['opponent']['golisopod']='golisopodmega'
        self.a.ledger.mon('opponent','golisopodmega').update(active_turns=0,was_active=True,hp=1)
        self.a.note('golisopodmega',side='opponent',item='golisopite')
        self.a.ledger.turn=2
        self.p=self.planner(experimental_first_entry_coverage=True)
        self.active={'own':[{'species':'rillaboom','hp':1}],
                     'opponent':[{'species':'golisopodmega','hp':1}]}
    def planner(self, **settings):
        planner=LivePlanner(None,Metagame(format_id=MD_FORMAT), **settings)
        planner.tournaments=MDField(self.catalog)
        planner.predictions=lambda *args:{}
        return planner

    def test_md_planner_requires_explicit_opt_in(self):
        meta=Metagame(format_id=MD_FORMAT)
        self.assertIs(MDPlanner(None,meta,self.catalog,{}).experimental_first_entry_coverage,False)
        self.assertIs(MDPlanner(None,meta,self.catalog,{},
            experimental_first_entry_coverage=True).experimental_first_entry_coverage,True)

    def test_default_and_explicit_off_preserve_prevalence_worlds(self):
        default_worlds,default_assumptions=self.planner().scenarios(self.a,self.active)
        off_worlds,off_assumptions=self.planner(experimental_first_entry_coverage=False).scenarios(self.a,self.active)
        enabled_worlds,_=self.p.scenarios(self.a,self.active)
        self.assertEqual(default_worlds,off_worlds)
        self.assertEqual(default_assumptions,off_assumptions)
        self.assertFalse(any('firstimpression' in w['opponent'][0]['moves'] for w in default_worlds))
        self.assertFalse(any('first-entry' in text.lower() for text in default_assumptions))
        self.assertEqual(default_worlds[:-1],enabled_worlds[:-1])
        self.assertNotEqual(default_worlds[-1],enabled_worlds[-1])
        candidates=self.p.tournaments.candidates('golisopod',
            self.a.known['opponent']['golisopodmega'],self.a.opponent_team,form='golisopodmega')
        self.assertEqual([set(w['opponent'][0]['moves']) for w in default_worlds],
                         [set(c['moves']) for c in candidates[:3]])

    def test_first_entry_preserves_compatible_first_impression_world_without_reveal(self):
        before=deepcopy(self.a.known)
        worlds,assumptions=self.p.scenarios(self.a,self.active)
        self.assertLessEqual(len(worlds),3)
        self.assertTrue(any('firstimpression' in w['opponent'][0]['moves'] for w in worlds))
        self.assertTrue(any('first-entry' in text.lower() and 'hypothesis' in text.lower() for text in assumptions))
        candidate_sets={frozenset(s['moves']) for s in self.p.tournaments.candidates('golisopod',
          self.a.known['opponent']['golisopodmega'],self.a.opponent_team,form='golisopodmega')}
        self.assertTrue(all(frozenset(w['opponent'][0]['moves']) in candidate_sets for w in worlds))
        self.assertEqual(self.a.known,before)
    def test_later_turn_does_not_force_first_entry_variant(self):
        self.a.ledger.mon('opponent','golisopodmega')['active_turns']=1
        worlds,assumptions=self.p.scenarios(self.a,self.active)
        self.assertFalse(any('first-entry' in text.lower() for text in assumptions))
        self.assertFalse(any('firstimpression' in w['opponent'][0]['moves'] for w in worlds))
    def test_four_revealed_moves_are_never_replaced(self):
        observed=['ironhead','leechlife','protect','suckerpunch']
        self.a.note('golisopodmega',side='opponent',moves=observed)
        worlds,_=self.p.scenarios(self.a,self.active)
        self.assertTrue(all(set(w['opponent'][0]['moves'])==set(observed) for w in worlds))

    def test_exact_mega_activation_lineage_preserves_all_variant_ids(self):
        pairs={'tatsugiricurlymega':'tatsugiri','tatsugiridroopymega':'tatsugiridroopy',
               'tatsugiristretchymega':'tatsugiristretchy','golisopodmega':'golisopod'}
        for form,registered in pairs.items():
            with self.subTest(form=form):
                self.assertEqual(registered_source(self.a,form),registered)
                self.assertEqual(base(self.a,form),registered)
        self.assertEqual(registered_source(self.a,'tatsugiristretchy'),'tatsugiristretchy')

    def test_seen_mega_style_is_not_reintroduced_as_unknown_reserve(self):
        self.a.reset()
        self.a.manual_policy=True
        self.a.configure({'own_team':[{'species':'rillaboom','moves':['woodhammer','protect','fakeout','grassyglide']}],
                          'opponent_team':['tatsugiristretchy','dondozo','pelipper','archaludon','heatran','salamence']},
                         persist_team=False)
        self.a.ledger.forms['opponent']['tatsugiristretchy']='tatsugiristretchymega'
        self.a.ledger.mon('opponent','tatsugiristretchymega').update(active_turns=1,was_active=True,hp=.7)
        self.a.ledger.mon('opponent','dondozo').update(active_turns=1,was_active=True,hp=.8)
        active={'own':[{'species':'rillaboom','hp':1}],
                'opponent':[{'species':'tatsugiristretchymega','hp':.7},{'species':'dondozo','hp':.8}]}
        worlds,_=self.p.scenarios(self.a,active)
        self.assertTrue(any(w.get('possible_switch') for w in worlds))
        self.assertFalse(any(m['species']=='tatsugiristretchy' for w in worlds for m in w['bench']['opponent']))

    def test_confirmed_mega_note_retains_revealed_base_style_moves(self):
        self.a.reset()
        self.a.configure({'opponent_team':['tatsugiristretchy']},persist_team=False)
        self.a.note('tatsugiristretchy',side='opponent',moves=['muddywater'],ability='commander')
        self.a.ledger.set_form('opponent','tatsugiristretchy','tatsugiristretchymega')
        self.a.note('tatsugiristretchymega',side='opponent',source='observed form')
        rec=self.a.known['opponent']['tatsugiristretchymega']
        self.assertEqual(rec['moves'],['muddywater'])
        self.assertIsNone(rec['ability'],'Known base ability is not observed Mega ability')
