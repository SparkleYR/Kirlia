"""Synthetic postgame regression controls. No device, model or archives required."""
import gzip
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

from kirlia.battle_state import BattleLedger
from tools.completed_replay_state import Evidence, Proof, completed_journal
from tools.review_completed_game import review


DATA = {
    'species': {
        'scizor': {'name':'Scizor'},
        'scizormega': {'name':'Scizor-Mega','isMega':True,'abilities':{'0':'Technician'}},
        'charizard': {'name':'Charizard'},
        'charizardmegax': {'name':'Charizard-Mega-X','isMega':True,'abilities':{'0':'Tough Claws'}},
        'tatsugiristretchy': {'name':'Tatsugiri-Stretchy'},
        'tatsugiristretchymega': {'name':'Tatsugiri-Stretchy-Mega','isMega':True,'abilities':{'0':'Commander'}},
        'tatsugiri': {'name':'Tatsugiri'},
        'tatsugiricurlymega': {'name':'Tatsugiri-Curly-Mega','isMega':True,'abilities':{'0':'Commander'}},
    },
    'items': {
        'scizorite': {'megaStone':{'Scizor':'Scizor-Mega'}},
        'charizarditex': {'megaStone':{'Charizard':'Charizard-Mega-X'}},
        'tatsugirinite': {'megaStone':{'Tatsugiri-Stretchy':'Tatsugiri-Stretchy-Mega','Tatsugiri':'Tatsugiri-Curly-Mega'}},
    }
}


def fight(t,own=('scizor','raichu'),foe=('clefairy','gengar'),forms=None):
    active = {s:[dict(slot=j,species=m,hp=1) for j,m in enumerate(side)]
              for s,side in [('own',own),('opponent',foe)]}
    return {'kind':'engine_observation','captured_at':str(t)+'00','ocr':{'height':100,'lines':[]},
            'observation':{'controls':{'choice':'fight_or_switch'},'active':active,
                           'own_team':[{'species':m} for m in (*own,'clefairy')],
                           'opponent_team':[{'species':m} for m in (*foe,'raichu')],
                           'battle_state':{'turn':t,'forms':forms or {'own':{},'opponent':{}},
                                           'pokemon':{s:{m['species']:{'active_turns':None,'hp':1} for m in ms}
                                                       for s,ms in active.items()}}}}


def ocr(text,at='110',y=70):
    return {'kind':'event_ocr','captured_at':at,
            'ocr':{'height':100,'lines':[{'text':text,'words':[{'y':y}]}]}}


def advisor(t,own=('scizor','raichu'),foe=('clefairy','gengar')):
    l = BattleLedger()
    l.turn=t
    for side, mons in [('own',own),('opponent',foe)]:
        for slot,m in enumerate(mons):
            l.slots[side][slot]=m
            l.mon(side,m).update(was_active=True,hp=1)
    return SimpleNamespace(ledger=l,data=DATA,note=lambda *a,**k:None)


class CompletedEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.e=Evidence(DATA)
        self.e.feed(fight(1))

    def feed(self,*texts):
        for i,text in enumerate(texts):
            self.e.feed(ocr(text,str(110+i)))

    def test_mega_repairs_registered_actor_and_inherits_history_once(self):
        self.feed("Scizor's Scizorite is reacting to Red's Omni Ring!",
                  'Scizor has Mega Evolv & into Mega Scizor!')
        a=advisor(1)
        a.ledger.mon('own','scizor').update(hp=.4,boosts={'atk':1})
        self.assertEqual(self.e.apply(a),[Proof('mega','own','scizor',1,'scizormega')])
        self.assertEqual(a.ledger.slots['own'][0],'scizormega')
        self.assertEqual(a.ledger.mon('own','scizor')['hp'],.4)
        self.assertEqual(a.ledger.mon('own','scizor')['boosts'],{'atk':1})
        self.assertEqual(self.e.apply(a),[])

    def test_mega_needs_stone_resolved_target_and_completed_verb(self):
        for rows in [
            ['Scizor has Mega Evolv & into Mega Scizor!'],
            ["Scizor's Scizorite is reacting to Red's Omni Ring!"],
            ["Scizor's Scizorite is reacting to Red's Omni Ring!",'Scizor has Mega Evolve'],
            ["Scizor's Scizorite is reacting to Red's Omni Ring!",'Scizor has Mega Evolv into Mega Charizard!'],
            ["Scizor's Scizorite is reacting to Red's Omni Ring!",'Scizor has Mega Evolved?'],
        ]:
            e=Evidence(DATA);e.feed(fight(1))
            for row in rows:e.feed(ocr(row))
            self.assertFalse(e.proofs)

    def test_no_stale_cross_turn_nor_out_of_region_completion(self):
        self.feed("Scizor's Scizorite is reacting to Red's Omni Ring!")
        self.e.feed(ocr('Scizor has Mega Evolved into Mega Scizor!',y=30))
        self.e.feed(fight(2));self.e.feed(ocr('Scizor has Mega Evolved into Mega Scizor!','210'))
        self.assertFalse(self.e.proofs)

    def test_x_y_and_style_must_match_exact_registered_source(self):
        for source,stone,target,bad,token in [
            ('charizard','Charizardite X','Charizard X','Charizard Y','charizardmegax'),
            ('tatsugiristretchy','Tatsugirinite','Tatsugiri-Stretchy','Tatsugiri-Curly','tatsugiristretchymega'),
        ]:
            e=Evidence(DATA);e.feed(fight(1,own=(source,'raichu')))
            label=DATA['species'][source]['name']
            e.feed(ocr(f"{label}'s {stone} is reacting to Red's Omni Ring!"))
            e.feed(ocr(f'{label} has Mega Evolv into Mega {bad}!'))
            self.assertFalse(e.proofs)
            e.feed(ocr(f'{label} has Mega Evolv into Mega {target}!'))
            self.assertEqual(e.proofs,{Proof('mega','own',source,1,token)})

    def test_mirrored_entry_needs_trainer_binding_plus_verified_slot_swap(self):
        self.feed('Blue withdrew Clefairy!','Blue sent out Raichu!','Raichu used Protect!')
        self.e.feed(fight(2,foe=('raichu','gengar')))
        a=advisor(2,foe=('raichu','gengar'))
        self.assertEqual(self.e.apply(a),[Proof('entry','opponent','raichu',2)])
        self.assertEqual(a.ledger.mon('opponent','raichu')['active_turns'],0)
        self.assertIsNone(a.ledger.mon('own','raichu')['active_turns'])

    def test_other_slot_form_is_not_a_second_switch(self):
        e=Evidence(DATA);e.feed(fight(1,foe=('clefairy','scizor')))
        e.feed(ocr('Blue withdrew Clefairy!'));e.feed(ocr('Blue sent out Raichu!'))
        e.feed(fight(2,foe=('raichu','scizormega'),forms={'own':{},'opponent':{'scizor':'scizormega'}}))
        self.assertIn(Proof('entry','opponent','raichu',2),e.proofs)

    def test_no_entry_on_ambiguous_trainer_slot_or_consumed_action(self):
        for lines,after in [
            (['Blue withdrew Clefairy!','Red sent out Raichu!'],('raichu','gengar')),
            (['Blue withdrew Clefairy!','Blue sent out Raichu!','The opposing Raichu used Thunderbolt!'],('raichu','gengar')),
            (['Blue withdrew Clefairy!','Blue sent out Raichu!'],('gengar','raichu')),
            (['Blue sent out Raichu!'],('raichu','gengar')),
        ]:
            e=Evidence(DATA);e.feed(fight(1))
            for l in lines:e.feed(ocr(l))
            e.feed(fight(2,foe=after))
            self.assertFalse(e.proofs)

    def test_no_entry_when_departing_species_active_on_both_sides(self):
        e=Evidence(DATA);e.feed(fight(1,own=('clefairy','scizor')))
        e.feed(ocr('Blue withdrew Clefairy!'));e.feed(ocr('Blue sent out Raichu!'))
        e.feed(fight(2,own=('clefairy','scizor'),foe=('raichu','gengar')))
        self.assertFalse(e.proofs)

    def guard_evidence(self):
        self.feed('Scizor used Protect!','Scizor protected itsel','Scizor protected itsel.')
        a=advisor(2)
        a.ledger.mon('own','scizor').update(last_move='protect',last_move_turn=1)
        return a

    def test_guard_needs_use_and_repeated_distinct_success_captures(self):
        a=self.guard_evidence()
        self.assertEqual(self.e.apply(a),[Proof('guard','own','scizor',1)])
        self.assertEqual(a.ledger.mon('own','scizor')['protect_chain'],1)
        self.assertEqual(a.ledger.mon('own','scizor')['protected_turn'],1)
        self.assertEqual(self.e.apply(a),[])

    def test_guard_survives_partial_banner_not_conflicting_move_and_never_fuzzy_actor(self):
        def run(other,successes):
            e=Evidence({**DATA,'moves':{'protect':{},'protectiveexample':{},'swordsdance':{}}})
            e.feed(fight(1))
            for i,text in enumerate(['Scizor used Protect!',*other,*successes]):
                e.feed(ocr(text,str(110+i)))
            return e.proofs
        done=['Scizor protected itse f!']*2
        self.assertIn(Proof('guard','own','scizor',1),run(['Scizor used Pr','Scizor used Protééfl'],done))
        for other,banners in [
            (['Scizor used Swords Dance!'],done),(['Scizor used Protective Example!'],done),
            ([],['Sci or protected itse f!']*3),([],['Scizor protected its ally!']*3),
            ([],['The opposing Scizor protected itself!']*3),([],['But it failed!']*3)]:
            self.assertFalse(run(other,banners))

    def test_one_screenshot_cannot_vote_twice_even_if_redelivered_later(self):
        self.e.feed(ocr('Scizor used Protect!'))
        for frame,t in [('A','112'),('A','115'),('B','112')]:
            self.e.feed({**ocr('Scizor protected itse f!',t),'frame':frame})
        self.assertFalse(self.e.proofs)
        self.e.feed({**ocr('Scizor protected itse f!','116'),'frame':'C'})
        self.assertIn(Proof('guard','own','scizor',1),self.e.proofs)

    def test_consecutive_confirmed_turns_reconstruct_chain_on_detached_snapshot(self):
        self.guard_evidence()
        self.e.feed(fight(2))
        for i,t in enumerate(['Scizor used Detect!','Scizor protected itself!','Scizor protected itse f!']):
            self.e.feed(ocr(t,str(210+i)))
        a=advisor(3);r=a.ledger.mon('own','scizor');r.update(last_move_turn=2,last_move='detect')
        self.assertEqual(self.e.apply(a),[Proof('guard','own','scizor',2)])
        self.assertEqual(r['protect_chain'],2)

    def test_gap_or_withdrawal_invalidates_carry_from_a_confirmed_guard(self):
        for interruption in [{'kind':'recognition_error'},ocr('Red withdrew Scizor!','190')]:
            self.e=Evidence(DATA);self.e.feed(fight(1));a=self.guard_evidence()
            self.e.feed(interruption)
            self.assertEqual(self.e.apply(a),[])

    def test_duplicate_frame_menu_failure_and_wrong_actor_not_success(self):
        for lines in [
            [('Scizor used Protect!',110),('Scizor protected itsel',111),('Scizor protected itsel',111)],
            [('Scizor used Protect!',110),('But it failed!',111)],
            [('Protect',110),('Scizor protected itsel',111),('Scizor protected itsel',112)],
            [('Raichu used Protect!',110),('Scizor protected itsel',111),('Scizor protected itsel',112)],
            [('Scizor used Protect!',110),('Scizor protected its ally',111),('Scizor protected its ally',112)],
        ]:
            e=Evidence(DATA);e.feed(fight(1))
            for text,stamp in lines:e.feed(ocr(text,str(stamp)))
            self.assertFalse(e.proofs)

    def test_guard_never_reinstates_withdrawn_or_superseded_state(self):
        a=self.guard_evidence();a.ledger.mon('own','scizor')['last_move_turn']=2
        self.assertEqual(self.e.apply(a),[])
        a.ledger.mon('own','scizor')['last_move_turn']=1;a.ledger.slots['own'].clear()
        self.assertEqual(self.e.apply(a),[])

    def test_late_or_discontinuous_events_do_not_generate_transitions(self):
        self.feed("Scizor's Scizorite is reacting to Red's Omni Ring!",'Blue withdrew Clefairy!')
        self.e.feed({'kind':'capture_gap'});self.e.feed(ocr('Blue sent out Raichu!'))
        self.e.feed(fight(2,foe=('raichu','gengar')))
        self.e.feed(ocr('Scizor has Mega Evolv into Mega Scizor!','114'))
        self.assertFalse(self.e.proofs)

    def test_aggregate_cli_output_contains_no_private_raw_data(self):
        rows=[{'kind':'match_start','regulation':'M-D'},fight(1),ocr('Blue withdrew Clefairy!'),
              ocr('Blue sent out Raichu!'),fight(2,foe=('raichu','gengar')),
              {'kind':'match_end','status':'completed_manual','outcome':'win'}]
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'game.gz'
            with gzip.open(p,'wt') as f:f.writelines(json.dumps(x)+'\n' for x in rows)
            result=review(p,DATA)
            self.assertEqual(result['unique_disagreements'],{'entry':1})
            self.assertNotIn('raichu',json.dumps(result).lower())
            self.assertNotIn('Blue',json.dumps(result))

    def test_incomplete_duplicate_or_unconfirmed_match_is_rejected_before_yield(self):
        start={'kind':'match_start','regulation':'M-D'}
        end={'kind':'match_end','status':'completed_manual','outcome':'win'}
        for rows in [[],[start],[start,{**end,'status':'aborted'}],[start,end,start,end],[start,start,end]]:
            with tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/'game.gz'
                with gzip.open(p,'wt') as f:f.writelines(json.dumps(x)+'\n' for x in rows)
                with self.assertRaises(ValueError):
                    with completed_journal(p): self.fail('yielded unfinished trace')
