"""Synthetic controls: read-only arithmetic for the postgame reviewer."""
from copy import deepcopy
import unittest
from tools.completed_strategy_evidence import ArchivedStrategy


def action(actor='salamencemega', move='protect', slot=0, **more):
    return dict(slot=slot,actor=actor,move=move,**more)


def row(rank,actions,sim,adj=0,bonus=0,weight=0):
    return dict(rank=rank,actions=actions,score=sim+adj+bonus,actor_weight=weight,
                score_components=dict(simulated_position=sim,tactical_adjustment=adj,
                                      actor=bonus,preservation=0,rollout=0))


def view(*rows,turn=2):
    return dict(controls=dict(choice='fight_or_switch'), battle_state=dict(turn=turn),
                suggestions=list(deepcopy(rows[:1])), analysis=dict(
                status='ready',policy=dict(active=True),recommendations=list(rows)))


def findings(v):
    x=ArchivedStrategy()
    x.feed(v)
    return x.report()['findings']


class CompletedStrategyControls(unittest.TestCase):
    def test_penalty_changes_the_retained_winner_with_actor_held_fixed(self):
        p=row(1,[action()],.1,bonus=.01)
        attack=row(2,[action(move='dracometeor',target_side='foe',target='sneasler')],.3,-.4,.04,.7)
        v=view(p,attack); before=deepcopy(v)
        f=findings(v)[0]; d=f['tactical_adjustment_changed_retained_ranking']
        self.assertEqual(d['other_actions'][0]['move'],'dracometeor')
        self.assertEqual(d['other_final_rank'],2)
        self.assertAlmostEqual(d['other_final_score'],-.06)
        self.assertEqual(d['selected_tactical_adjustment'],0)
        self.assertEqual(f['actor_preferred_other_retained_action']['other_weight'],.7)
        self.assertEqual(before,v)
        incoming=dict(actor='sneasler',move='direclaw',target='salamencemega',min=.6,max=.8,hp=.4)
        v['analysis']['top_recommendations']=[{**attack,'exposure':.4,'incoming':[incoming]}]
        d=findings(v)[0]['tactical_adjustment_changed_retained_ranking']
        self.assertEqual(d['charged_exposure']['possible_pre_action_ko_sources'],[incoming])
        v['analysis']['top_recommendations'][0]['exposure']=.25
        self.assertNotIn('charged_exposure',findings(v)[0]['tactical_adjustment_changed_retained_ranking'])

        # A higher raw simulation alone is not proof the tactical term flipped it.
        v=view(row(1,[action()],.1,bonus=.10),row(2,[action(move='tailwind')],.15,adj=-.03))
        self.assertNotIn('tactical_adjustment_changed_retained_ranking',findings(v)[0])

    def test_incomplete_nonfinite_wrong_order_or_different_display_are_not_comparable(self):
        base=view(row(1,[action()],.1),row(2,[action(move='tailwind')],.2,-.2,weight=.8))
        for kind in ('nan','missing','unknown_term','bad_sum','rank','ordering','different','duplicate','not_ready','policy_off'):
            v=deepcopy(base); a=v['analysis']; r=a['recommendations'][1];k='simulated_position'
            if kind=='nan':r['score_components'][k]=float('nan')
            elif kind=='missing':del r['score_components']['rollout']
            elif kind=='unknown_term':r['score_components']['extra']=1
            elif kind=='bad_sum':r['score']+=.03
            elif kind=='rank':r['rank']=5
            elif kind=='ordering':r['score']=.15;r['score_components'][k]=.35
            elif kind=='different':v['suggestions'][0]['actions'][0]['move']='dracometeor'
            elif kind=='duplicate':r['actions']=a['recommendations'][0]['actions']
            elif kind=='not_ready':a['status']='searching'
            elif kind=='policy_off':a['policy']['active']=False
            with self.subTest(kind=kind):
                result=findings(v)
                if kind=='policy_off':
                    self.assertIn('tactical_adjustment_changed_retained_ranking',result[0])
                else:
                    self.assertFalse(any('tactical_adjustment_changed_retained_ranking' in f for f in result))
                self.assertFalse(any('actor_preferred_other_retained_action' in f for f in result))

    def test_per_turn_first_displayed_not_reference_and_no_success_inferred(self):
        v=view(row(1,[action()],.1),turn=5)
        v['battle_state']['pokemon']={'own':{'salamencemega':{'last_move':'protect','last_move_turn':4}}}
        a=ArchivedStrategy()
        a.feed({**v,'suggestions':[],'decision_reference':v['suggestions']})
        a.feed({**v,'controls':{'choice':'move_selection'}})
        self.assertEqual(a.report()['turns_with_displayed_actions'],0)
        a.feed(v);a.feed(v);a.feed(view(row(1,[action(move='tailwind')],.1),turn=5))
        f=a.report()['findings'];self.assertEqual(len(f),1)
        self.assertTrue(f[0]['protect'][0]['previous_turn_recorded_protect'])
        self.assertFalse(f[0]['protect'][0]['previous_success_recorded'])
        self.assertIsNone(f[0]['protect'][0]['recorded_chain'])
        v['battle_state']['pokemon']['own']['salamencemega'].update(protect_chain=1,protected_turn=4)
        self.assertEqual(findings(v)[0]['protect'][0]['recorded_chain'],1)
        self.assertTrue(findings(v)[0]['protect'][0]['previous_success_recorded'])
        # Unsupported/malformed commands never copy report titles as actions.
        v['suggestions']=[dict(title='secret player name',actions=[dict(actor='x',move='tailwind',slot='0')])]
        self.assertEqual(findings(v),[])

    def test_mega_action_zero_cell_neither_proves_nor_disproves_post_mega_hit(self):
        a=action(actor='salamence',move='hypervoice',mega='mega',spread=True)
        d=dict(side=0,actor='salamence',move='hypervoice',target='froslass',available=True,min=0,max=0)
        v=view(row(1,[a],.4))
        v['damage_estimates']=[d,d,{**d,'target':'gengar','available':False},{**d,'target':'milotic','max':.7}]
        f=findings(v)[0]['pre_mega_zero_not_post_mega_verdict'];self.assertEqual(len(f),1)
        self.assertEqual(f[0]['zero_before_mega_against'],'froslass')
        for change in ({'mega':None},{'spread':False,'target_side':'foe','target':'milotic'},
                       {'spread':False,'target_side':'ally','target':'froslass'}):
            copy=deepcopy(v)
            copy['suggestions'][0]['actions'][0].update(change)
            self.assertFalse(any('pre_mega_zero_not_post_mega_verdict' in x for x in findings(copy)))

    def test_commander_form_label_is_a_reported_contradiction_not_an_extra_simulated_foe(self):
        v=view(row(1,[action(move='tailwind')],.3))
        v['active']={'opponent':[{'species':'dondozo'},{'species':'tatsugiridroopy'}]}
        v['battle_state']['interactions']={'opponent':dict(host='dondozo',partner='tatsugiridroopy',
                                                           source='observed Commander activation')}
        v['analysis']['assumptions']=['Tatsugiri: confirmed reserve; off-screen HP uses baseline.']
        self.assertEqual(findings(v)[0]['commander_active_and_reserve_label_conflict']['reserve_label'],'tatsugiri')
        for missing in ('link','active','source','reserve','name'):
            x=deepcopy(v)
            if missing=='link':del x['battle_state']['interactions']
            elif missing=='active':x['active']['opponent'].pop()
            elif missing=='source':x['battle_state']['interactions']['opponent']['source']='assumed'
            elif missing=='reserve':x['analysis']['assumptions']=['Tatsugiri is a possible switch.']
            else:x['analysis']['assumptions']=['unknown: confirmed reserve; off-screen HP.']
            self.assertFalse(findings(x))


if __name__=='__main__': unittest.main()
