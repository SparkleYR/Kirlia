"""Clock report invariants using tiny synthetic game records, no game simulation."""
import hashlib
import json
from unittest import TestCase

from tools.report_clock_games import ARMS, PRIMARY, effect, summarize

SHA='a'*64
REV='b'*40
META=dict(protocol='offline-clock-v1',contract_sha256=SHA,baseline=REV,panel_sha256=SHA,
          manifest_sha256=SHA,model_id='fixture',simulator_revision=REV,engine_hash=SHA,
          policy_module_sha256=SHA,python_forecast_sha256=SHA,split='holdout',
          deadline_ms=5000,budget=8192,seconds_remaining=18,adapter_timeout_ms=60000,
          warm_mode='fixture',opponent='defensive')


def game(roster='r1',arm='combined',seat=1,seed=62311,score=0,**changes):
    d=dict(decision_id='decision',total_ms=5001,deadline_at=5000,incumbent={'stage':'actor','accepted_at':4990},
           nodes=31,expansions=17,accepted=1,received=3,late=1,rejected=1,
           returned_after_deadline=True,stage='actor',stage_timings={'actor':4990},
           completed_stage_count=1,fallback=None,fallback_policy=None,verified_model=True)
    return dict(META,roster=roster,archetype='rain',arm=arm,seed=seed,seat=seat,swap=seat==2,
                lead='1234',score=score,censored=score is None,
                winner='Practice' if score==1 else 'Reference' if score==0 else None,
                wall_ms=11000,decisions=[d]) | changes


def contract(rosters=('r1',),seeds=(62311,),arms=ARMS):
    return dict(schema='kirlia-clock-contract-v1',phase='holdout',protocol=META['protocol'],
                rosters=[{'id':r,'archetype':'rain'} for r in rosters],seeds=list(seeds),
                seats=[1,2],arms=list(arms),deadline_ms=5000,budget=8192)


class ClockReporting(TestCase):
    def test_primary_separate_from_full_matching_and_timely_incumbent(self):
        rows=[game(arm=a,seat=s,score=int(a=='staged')) for a in PRIMARY for s in (1,2)]
        report=summarize(rows,contract())
        self.assertEqual(report['primary_effect']['mean_roster_delta'],1)
        self.assertEqual(report['roster_effective_n'],1)
        self.assertEqual(report['fully_matched_blocks'],0)
        self.assertIsNone(report['primary_effect']['roster_bootstrap_95'])
        self.assertTrue(report['complete_primary_schedule'])
        timing=report['latency_by_arm']['staged']
        self.assertEqual(timing['timely_recommendations'],2)
        self.assertEqual(timing['delivered_by_deadline'],0)
        self.assertEqual(timing['deadline_exceeded'],2)
        self.assertEqual(timing['candidate_counts']['rejected'],2)
        self.assertEqual(timing['raw_expansions'],[17,17])

    def test_missing_roster_and_censor_not_imputed(self):
        rows=[game(arm=a,seat=s,score=None if a=='staged' and s==2 else 1) for a in PRIMARY for s in (1,2)]
        rep=summarize(rows,contract(('r1','unplayed')))
        self.assertEqual(rep['expected_primary_games'],8)
        self.assertEqual(rep['roster_effective_n'],0)
        self.assertIsNone(rep['primary_effect']['mean_roster_delta'])
        self.assertEqual(rep['all_recorded_by_arm']['staged']['completed'],1)
        self.assertEqual(rep['all_recorded_by_arm']['staged']['censored'],1)
        self.assertEqual(rep['incomplete_rosters'],['r1','unplayed'])
        self.assertFalse(rep['complete_primary_schedule'])
        self.assertEqual(rep['paired_blocks'][1]['seats']['1']['staged']['status'],'missing')

    def test_all_five_arms_both_seats_and_six_roster_uncertainty(self):
        rs=[f'r{i}' for i in range(6)]
        rows=[game(roster=r,arm=a,seat=s,score=int(a=='staged')) for r in rs for a in ARMS for s in (1,2)]
        rep=summarize(rows,contract(rs))
        self.assertEqual(rep['fully_matched_blocks'],6)
        self.assertEqual(rep['primary_effect']['roster_bootstrap_95'],[1,1])
        self.assertAlmostEqual(rep['primary_effect']['exact_two_sided_sign_p'],.03125)
        self.assertEqual(len(rep['contrasts']),10)

    def test_mixed_identity_duplicate_and_invalid_outcomes_rejected(self):
        r=game()
        for value in (game(arm='staged',deadline_ms=18000), game(arm='staged',contract_sha256='c'*64),
                      game(arm='staged',engine_hash='c'*64), game(arm='staged',manifest_sha256='c'*64),
                      game(arm='staged',budget=2)):
            with self.assertRaises(ValueError):summarize([r,value])
        with self.assertRaisesRegex(ValueError,'Duplicate game'):summarize([r,r])
        with self.assertRaises(ValueError):summarize([game(censored=True,score=1)])
        with self.assertRaises(ValueError):summarize([game(swap=True)])
        with self.assertRaises(ValueError):summarize([game(seed=999)],contract())

    def test_warmup_error_without_decisions_is_not_scored(self):
        r=game(score=None,error='warmup failed')
        del r['decisions'],r['wall_ms']
        rep=summarize([r],contract())
        self.assertEqual(rep['all_recorded_by_arm']['combined']['errors'],1)
        self.assertEqual(rep['latency_by_arm']['combined']['wall_game_ms']['count'],0)
        self.assertIsNone(rep['primary_effect']['mean_roster_delta'])
