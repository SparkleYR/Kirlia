"""Synthetic independently labeled cases for the offline order diagnostic."""
import unittest
from tools.postgame_order_evidence import OrderReview

MOVES={'moves':{m:{} for m in ('moonblast','dragonpulse','protect','bulletpunch','fakeout')}}


def view(tr=False):
    return dict(controls={'choice':'fight_or_switch'},battle_state={'turn':1,'field':{'trickroom':tr or None},
        'sides':{'own':{},'opponent':{}},'forms':{'own':{},'opponent':{}}},
        speed_estimates=[dict(side=0,actor='primarina',min=150,max=150),dict(side=1,actor='goodra',min=80,max=110)],
        suggestions=[{'actions':[dict(actor='primarina',move='moonblast',target='goodra',target_side='foe')]}],
        damage_estimates=[dict(side=0,actor='primarina',move='moonblast',target='goodra',min=.5,max=.7,priority=0),
                          dict(side=1,actor='goodra',move='dragonpulse',target='primarina',min=.1,max=.2,priority=0),
                          dict(side=1,actor='goodra',move='bulletpunch',target='primarina',min=.1,max=.2,priority=1)])


def build(turn=None):
    r=OrderReview(MOVES)
    r.feed({'kind':'engine_observation','observation':turn or view(),'ocr':{'height':100,'lines':[]}})
    return r


def observe(r,a,b,repeat=True):
    r.line(a,'01');r.line(b,'05')
    if repeat:r.line(a,'03');r.line(b,'06')
    return r.report()['apparent_order_tensions']


class PostgameOrderTests(unittest.TestCase):
    def test_disjoint_envelope_opposite_to_two_observed_moves(self):
        rows=observe(build(),'The opposing Goodra used Dragon Pulse!','Primarina used Moonblast!')
        self.assertEqual(rows[0]['kind'],'both_moves_observed')
        self.assertEqual(rows[0]['earlier_sample'],[80,110])

    def test_faint_is_not_a_counterfactual_move_or_an_item_reveal(self):
        rows=observe(build(),'The opposing Goodra used Dragon Pulse!','Primarina fainted!')
        self.assertEqual(rows[0]['kind'],'proposal_not_observed_before_faint')
        self.assertNotIn('item',rows[0])

    def test_order_is_ungradable_for_priority_room_or_uncorroborated_text(self):
        self.assertFalse(observe(build(),'The opposing Goodra used Bullet Punch!','Primarina fainted!'))
        self.assertFalse(observe(build(view(tr=True)),'The opposing Goodra used Dragon Pulse!','Primarina fainted!'))
        self.assertFalse(observe(build(),'The opposing Goodra used Dragon Pulse!','Primarina fainted!',False))

    def test_no_assumed_order_for_ties_or_absent_move_selection(self):
        v=view();v['speed_estimates'][1]['max']=150
        self.assertFalse(observe(build(v),'The opposing Goodra used Dragon Pulse!','Primarina fainted!'))
        v=view();v['suggestions'][0]['actions'][0]={'actor':'primarina','kind':'switch'}
        self.assertFalse(observe(build(v),'The opposing Goodra used Dragon Pulse!','Primarina fainted!'))

    def test_gap_abstention_and_no_matching_across_turns(self):
        r=build();r.line('The opposing Goodra used Dragon Pulse!','01');r.feed({'kind':'capture_gap'})
        self.assertFalse(observe(r,'The opposing Goodra used Dragon Pulse!','Primarina fainted!'))
        r=build();r.line('The opposing Goodra used Dragon Pulse!','01');r.line('The opposing Goodra used Dragon Pulse!','02')
        v=view();v['battle_state']['turn']=2
        r.feed({'kind':'engine_observation','observation':v,'ocr':{'height':100,'lines':[]}})
        r.line('Primarina fainted!','07');r.line('Primarina fainted!','08')
        self.assertFalse(r.report()['apparent_order_tensions'])

    def test_damaged_verb_corroborates_but_does_not_replace_clean_use(self):
        a=build();a.line('The opposing Goodra use&Dragon Pulse','02')
        self.assertTrue(observe(a,'The opposing Goodra used Dragon Pulse!','Primarina fainted!'))
        a=build();a.line('The opposing Goodra use&Dragon Pulse','02')
        a.line('The opposing Goodra use&Dragon Pulse','03')
        a.line('Primarina fainted!','05');a.line('Primarina fainted!','06')
        self.assertFalse(a.report()['apparent_order_tensions'])
        a=build();a.line('The opposing Goodra use&Dragon Pulse','02');a.line('The opposing Goodra used Dragon Pulse!','03')
        a.line('Primarina fainted!','05');a.line('Primarina fainted!','06')
        self.assertTrue(a.report()['apparent_order_tensions'])

    def test_potential_fake_out_prevents_unobserved_input_order_claim(self):
        a=build();a.line('The opposing Goodra used Fake Out!','01');a.line('The opposing Goodra used Fake Out!','02')
        self.assertFalse(observe(a,'The opposing Goodra used Dragon Pulse!','Primarina fainted!'))

    def test_base_damage_not_described_as_damage_after_confirmed_transform(self):
        v=view();v['suggestions'][0]['actions'][0]['target']='scizor'
        v['damage_estimates'][0]['target']='scizor'
        r=build(v);v['battle_state']['forms']['opponent']={'scizor':'scizormega'}
        r.feed({'kind':'engine_observation','observation':v,'ocr':{'height':100,'lines':[]}})
        rows=r.report()['conditional_form_ranges']
        self.assertEqual(len(rows),1);self.assertEqual(rows[0]['displayed_base_range'],[.5,.7])
        self.assertNotIn('post_mega_range',rows[0])

    def test_unresolved_mega_envelopes_are_independent_of_row_order(self):
        for reverse in (True, False):
            v = view()
            v['speed_estimates'][0].update(min=90,max=90)
            v['speed_estimates'].append(dict(side=0,actor='primarina',conditional_mega='Hypothetical',min=150,max=150))
            if reverse:v['speed_estimates'].reverse()
            self.assertFalse(observe(build(v), 'The opposing Goodra used Dragon Pulse!', 'Primarina used Moonblast!'))

    def test_prior_menu_priority_invalid_after_surge_switch(self):
        v=view();v['battle_state']['field']['terrain']={'id':'grassyterrain','remaining':[3,6]}
        r=build(v)
        v['battle_state']['field']['terrain']={'id':'psychicterrain','remaining':[5,8]}
        r.feed({'kind':'engine_observation','observation':v,'ocr':{'height':100,'lines':[]}})
        self.assertFalse(observe(r,'The opposing Goodra used Dragon Pulse!','Primarina used Moonblast!'))
