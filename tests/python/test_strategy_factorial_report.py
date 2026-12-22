"""Synthetic reporter coverage; no sealed inputs, simulator, or actual outcomes."""
import copy
from unittest import TestCase
from tools.report_strategy_factorial import ARMS, PROTOCOL, report

DIGEST='a'*64
def c():
    return dict(protocol=PROTOCOL,opponent='defensive',seed=52997,seats=[1,2],
                action_deadline_ms=5000,preview_deadline_ms=5000,budget=8192,arms=list(ARMS),
                rosters=[{'id':f'synthetic-{i}','archetype':'fiction','roster_signature_sha256':f'{i:064x}'}
                         for i in range(6)])

def rows():
    out=[]
    for i in range(6):
        for seat in (1,2):
            for j,arm in enumerate(ARMS):
                out.append(dict(roster_id=f'synthetic-{i}',archetype='fiction',seed=52997,seat=seat,
                    arm=arm,opponent='defensive',protocol=PROTOCOL,contract_sha256=DIGEST,
                    status='complete',score=(0,1,.5,1)[j],censored=False,
                    replacements={'practice':1,'reference':1},replacement_events=[dict(side='practice',total_ms=2,fallback='first-legal-replacement',delivered=True),dict(side='reference',total_ms=3,fallback='first-legal-replacement',delivered=True)],
                    preview=dict(context_sha256=f'{100+i*2+seat:064x}',selected_four=['a','b','c','d'] if j<2 else ['a','b','d','c'],
                         latency_ms=20 if j<2 else 900,fallback=False),
                    decisions=[dict(decision_id='d1',total_ms=100,first_valid_ms=90,nodes=3,
                         world_context_sha256=f'{200+i*2+seat:064x}',world_variant_sha256=f'{j%2:064x}')]))
    return out

class FactorialReportTests(TestCase):
    def test_exact_paired_effects_and_exposure(self):
        r=report(c(),DIGEST,rows())
        self.assertEqual(r['scheduled_games'],48)
        self.assertEqual(r['full_factorial_seat_blocks'],12)
        self.assertEqual(len(r['complete_rosters']),6)
        self.assertEqual(r['contrasts']['worlds_vs_reference']['mean'],1)
        self.assertEqual(r['contrasts']['preview_vs_reference']['mean'],.5)
        self.assertEqual(r['contrasts']['interaction']['mean'],-.5)
        self.assertEqual(r['contrasts']['worlds_marginal']['mean'],.75)
        self.assertEqual(r['contrasts']['interaction']['roster_bootstrap95'],[-.5,-.5])
        self.assertEqual(r['by_arm']['reference']['completed'],12)
        self.assertEqual(r['by_arm']['reference']['replacements']['opportunities'],12)
        self.assertEqual(r['by_arm']['reference']['replacements']['counts']['on_time_fallback'],12)
        self.assertEqual(r['by_arm']['preview-only']['preview']['elapsed']['p95_ms'],900)
        self.assertEqual(r['exposure']['reference__preview-only']['changed'],12)
        self.assertEqual(r['exposure']['reference__worlds-only']['changed'],12)
        self.assertEqual(r['input_integrity']['preview_contexts']['shared_across_rosters'],0)

    def test_missing_and_censored_are_not_losses_or_complete_pairs(self):
        rr=rows()
        # One outright missing game, one censored game, one completed fallback.
        rr.pop(0); rr[0].update(score=None,status='censored',censored=True)
        rr[2]['preview']['fallback']='safe fallback'
        rr[2]['preview']['latency_ms']=5001
        r=report(c(),DIGEST,rr)
        self.assertEqual(r['recorded_games'],47)
        self.assertEqual(r['by_arm']['reference']['missing'],1)
        self.assertEqual(r['by_arm']['worlds-only']['censored'],1)
        self.assertEqual(r['by_arm']['reference']['losses'],11)
        self.assertEqual(r['by_arm']['worlds-only']['wins'],11)
        self.assertEqual(len(r['complete_rosters']),5)
        self.assertIsNone(r['contrasts']['worlds_vs_reference']['roster_bootstrap95'])
        lo,hi=r['contrasts']['worlds_vs_reference']['all_schedule_identification_bounds']
        self.assertLess(lo,hi)
        self.assertEqual(r['by_arm']['both']['fallback_games'],1)
        self.assertEqual(r['by_arm']['both']['preview']['counts']['over_deadline'],1)

    def test_reject_duplicate_wrong_contract_and_budget(self):
        rr=rows()
        with self.assertRaisesRegex(ValueError,'Duplicate scheduled'):
            report(c(),DIGEST,rr+[copy.deepcopy(rr[0])])
        wrong=copy.deepcopy(rr);wrong[0]['contract_sha256']='b'*64
        with self.assertRaisesRegex(ValueError,'identity'):
            report(c(),DIGEST,wrong)
        wrong=copy.deepcopy(rr);wrong[0]['decisions'][0]['nodes']=8193
        with self.assertRaisesRegex(ValueError,'expansion'):
            report(c(),DIGEST,wrong)
        wrong=c();wrong['rosters'][1]['roster_signature_sha256']=wrong['rosters'][0]['roster_signature_sha256']
        with self.assertRaisesRegex(ValueError,'Duplicate registered roster signatures'):
            report(wrong,DIGEST,rr)

    def test_divergent_and_ambiguous_worlds_are_not_noops(self):
        rr=rows()
        rr[1]['decisions'][0]['world_context_sha256']='b'*64
        rr[5]['decisions'].append(dict(rr[5]['decisions'][0],decision_id='d2'))
        r=report(c(),DIGEST,rr)
        q=r['exposure']['reference__worlds-only']
        self.assertEqual(q['unmatched_context'],2)
        self.assertEqual(q['ambiguous_repeated_context'],3)
        self.assertEqual(q['changed'],10)
        self.assertNotIn('same',q)
