"""Public synthetic commands and announcements only; no device or live policy."""
from copy import deepcopy
import unittest

from tools.completed_opponent_moves import CompletedOpponentMoves
from tools.completed_session_review import SessionReview
from tools.completed_strategy_evidence import ArchivedStrategy

DATA = {'moves':{'surf':{},'protect':{}},'species':{'starmie':{},'scizor':{}},'items':{}}


def menu(t,at,*,known=(),own='scizor',ready=True):
    attack = {'slot':0,'actor':'scizor','move':'protect'}
    view = dict(controls={'choice':'fight_or_switch'},battle_state={'turn':t},
        active={'own':[{'species':own,'hp':1}], 'opponent':[{'species':'starmie','hp':1}]},
        opponent_team=[{'species':'starmie','moves':list(known)}],
        suggestions=[{'actions':[attack]}] if ready else [],
        analysis={'status':'ready' if ready else 'searching','scenario_count':2,
                  'sampled_replies':[{'scenario':idx,'responses':[{'actions':[{'actor':'starmie','move':move}]}]}
                                     for idx,move in enumerate(['surf','protect'])]})
    return {'kind':'engine_observation','captured_at':at,'frame':str(at),'observation':view,'ocr':{'lines':[]}}


def line(text,at,frame=None,y=70):
    return {'kind':'event_ocr','captured_at':at,'frame':frame or str(at),
            'ocr':{'height':100,'lines':[{'text':text,'words':[{'y':y}]}]}}


X = 'The opp ing Starmie•used Surf!'
Y = 'The opposing Starmie„usgd Surf!'


def replay(*rows):
    a = CompletedOpponentMoves(DATA)
    for r in rows:
        a.feed(r)
    return a.report()


class CompletedMoveReviewTests(unittest.TestCase):
    def test_prior_distinct_captures_and_first_displayed_world_coverage(self):
        decision = menu(2,6)
        before = deepcopy(decision)
        findings = replay(menu(1,1),line(X,2),line(Y,3), menu(2,5,ready=False),decision)
        self.assertEqual(findings,[{'turn':2,'missing_prior_executions':[dict(
            species='starmie',move='surf',execution_turn=1,archived_moves=[],
            reconstructed_executions=['surf'],first_displayed_reply_worlds=2,worlds_listing_execution=1)]}])
        self.assertEqual(decision,before)

    def test_abstains_on_bad_species_missing_verb_header_mirror_or_nonindependent_captures(self):
        for a,b,first in [
            (line(X,2),line(Y,2,'different'),menu(1,1)),
            (line(X,2),line(Y,3,'2'),menu(1,1)),
            (line(X,2),line(X,3),menu(1,1)), (line(Y,2),line(Y,3),menu(1,1)),
            (line(X,2),line(Y.replace('Starmie','Starnie'),3),menu(1,1)),
            (line(X,2),line(Y.replace('usgd ','might use '),3),menu(1,1)),
            (line(X,2),line(Y,3,y=10),menu(1,1)),
            (line(X,2),line(Y,3),menu(1,1,own='starmie'))]:
            with self.subTest(a=a,b=b,first=first):self.assertEqual(replay(first,a,b,menu(2,4)),[])

    def test_no_future_reveal_leak_no_double_count_no_gap_bridge(self):
        self.assertEqual(replay(menu(1,1),line(X,2),menu(2,3),line(Y,4)),[])
        self.assertEqual(replay(menu(1,1),line(X,2),{'kind':'capture_gap'},line(Y,4),menu(2,5)),[])
        self.assertEqual(replay(menu(1,1),line(X,2),line(Y,3),menu(2,4,known=['Surf'])),[])
        self.assertEqual(replay(menu(1,1),menu(2,4),line(X,2),line(Y,3),menu(3,6)),[])
        # Out-of-order journal rows: two future-captured OCR records precede
        # the menu in file order, but cannot be evidence available at its time.
        self.assertEqual(replay(menu(1,1),line(X,8),line(Y,9),menu(2,4)),[])

    def test_incomplete_or_duplicate_sample_log_is_unknown_not_zero(self):
        for worlds in ([],[{'scenario':0,'responses':[]}] * 2,
                       [dict(scenario=i,responses=[dict(actions=[{}])]) for i in range(2)],
                       [dict(scenario=i,responses=[dict(actions=[dict(actor='other',move='surf')])]) for i in range(2)]):
            r=menu(2,4);r['observation']['analysis']['sampled_replies']=worlds
            finding=replay(menu(1,1),line(X,2),line(Y,3),r)[0]['missing_prior_executions'][0]
            self.assertNotIn('worlds_listing_execution',finding)


class CompletedDecisionQualityTests(unittest.TestCase):
    def test_first_ready_fallback_is_direct_but_not_evaluated(self):
        session=SessionReview(DATA)
        r=menu(1,1); r['observation']['analysis'].update(search={'fallback':True,'requested_turns':0},
            policy={'reason':'Search deadline reached'},limits=['Legal shortlist only. Rollouts did not finish.'])
        session.feed(r)
        later=menu(1,2);later['observation']['analysis']['search']={'continuation_nodes':20}
        session.feed(later)
        w=session.report()['decisions'][0]
        self.assertEqual((w['availability'],w['first_displayed_search']),
                         ('direct','deadline_legal_shortlist_no_completed_rollout'))
        fresh=SessionReview(DATA);fresh.feed(later)
        self.assertEqual(fresh.report()['decisions'][0]['first_displayed_search'],'has_completed_continuations')

    def test_modeled_ko_exposure_not_confused_with_a_better_defense(self):
        view = menu(3,1)['observation']; a = view['analysis']
        act = [{'slot':0,'actor':'scizor','move':'ironhead'}]; view['suggestions']=[{'actions':act}]
        top=dict(rank=1,actions=act,score=0,score_components=dict(simulated_position=0,
            tactical_adjustment=0,actor=0,preservation=0,rollout=0))
        hit=dict(actor='starmie',move='surf',target='scizor',hp=.3,min=.4,max=.5,foe_speed=151,own_speed=99)
        a.update(recommendations=[top],top_recommendations=[dict(top,incoming=[hit])],
            search=dict(preservation_candidates=0,candidate_evidence=[{'reason':'lower first-turn score',
                'actions':[{'slot':0,'actor':'scizor','move':'protect'}]}]))
        def report():
            x=ArchivedStrategy();x.feed(view);return x.report()['findings']
        p=report()[0]['preservation_audit']
        self.assertEqual(p,dict(dedicated_candidates=0,selected_line_modeled_incoming_ko_ranges=[hit],
                                recorded_lower_first_turn_protect_pairs=1,retained_defensive_pairs=0))
        hit['min']=.2
        self.assertFalse(report())
        hit['min']=.4;a['top_recommendations'][0]['score']=5
        self.assertFalse(report())
