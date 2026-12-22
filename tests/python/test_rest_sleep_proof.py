"""Rest success provenance and action-opportunity bounds, no private data."""
from pathlib import Path
from unittest import TestCase, skipUnless
from kirlia.battle_state import BattleLedger
from test_practice_recognition import PracticeRecognition
from test_manual_session import screen

ROOT=Path(__file__).resolve().parents[2]
DB=ROOT/'out/champions-md.db'


class RestClock(TestCase):
    def test_confirmed_attempts_and_unknown_gap(self):
        l=BattleLedger()
        l.advance(5,'fixture')
        r=l.mon('opponent','dondozo')
        r['status']='slp'
        l.start_rest(r,5)
        self.assertEqual(r['rest_sleep']['remaining'],[3,3])
        l.advance(6,'fixture')
        self.assertEqual(r['rest_sleep']['remaining'],[3,3])
        l.account_rest_turn(r,6,(1,1))
        l.account_rest_turn(r,6,(1,1))  # duplicated animation
        self.assertEqual(r['rest_sleep']['remaining'],[2,2])
        l.advance(7,'fixture')
        self.assertEqual(r['rest_sleep']['remaining'],[2,2])
        l.advance(8,'fixture')  # no evidence of the turn-7 opportunity
        self.assertEqual(r['rest_sleep']['remaining'],[1,2])
        l.account_rest_turn(r,8,(1,1))
        self.assertEqual(r['rest_sleep']['remaining'],[1,1])

    def test_verified_bench_decision_preserves_ticks_but_ambiguous_board_not_proof(self):
        l=BattleLedger()
        l.advance(3,'fixture')
        r=l.mon('opponent','dondozo')
        r.update(status='slp',was_active=True)
        l.start_rest(r,3)
        l.advance(4,'fixture')
        l.decision_open=True
        l.update_active({'opponent':[dict(species='heatran',x=.65),dict(species='pelipper',x=.82)]},
                        confirm_decision=True)
        l.advance(5,'fixture')
        self.assertEqual(r['rest_sleep']['remaining'],[3,3])
        # A single partly read slot does not establish that Dondozo was benched.
        l.update_active({'opponent':[dict(species='pelipper',x=.82)]},confirm_decision=True)
        l.advance(6,'fixture')
        self.assertEqual(r['rest_sleep']['remaining'],[2,3])

    def test_early_bird_and_conflicting_evidence(self):
        l=BattleLedger()
        l.advance(3,'fixture')
        r=l.mon('own','xatu')
        r['status']='slp'
        l.start_rest(r,3,(2,2))
        l.advance(4,'fixture')
        l.account_rest_turn(r,4,(2,2))
        self.assertEqual(r['rest_sleep']['remaining'],[1,1])
        l.advance(5,'fixture')
        l.account_rest_turn(r,5,(2,2))  # native model should wake; contradiction
        self.assertNotIn('rest_sleep',r)


@skipUnless(DB.exists(),'M-D catalog required')
class RestRecognitionProof(TestCase):
    def test_failed_rest_does_not_prove_sleep_but_success_and_misses_do(self):
        a=PracticeRecognition().make()
        a.ledger.advance(3,'fixture')
        r=a.ledger.mon('opponent','dondozo')
        def say(text):
            # A new frame with no previous line releases the visible-message dedup.
            a.observe_manual_events(screen([(text,.46,.75)]))
        say('The opposing Dondozo used Rest!')
        say('But it failed!')
        self.assertNotIn('rest_sleep',r)
        self.assertIsNone(r['status'])
        a.ledger.advance(4,'fixture')
        say('The opposing Dondozo used Rest!')
        say('The opposing Dondozo slept and restored its HP!')
        self.assertEqual(r['rest_sleep']['remaining'],[3,3])
        a.ledger.advance(5,'fixture')
        say('The opposing Dondozo is fast asleep!')
        self.assertEqual(r['rest_sleep']['remaining'],[2,2])
        say('The opposing Dondozo is fast asleep!')
        self.assertEqual(r['rest_sleep']['remaining'],[2,2])
        a.ledger.advance(6,'fixture')
        say('The opposing Dondozo woke up!')
        self.assertIsNone(r['status'])
        self.assertNotIn('rest_sleep',r)
