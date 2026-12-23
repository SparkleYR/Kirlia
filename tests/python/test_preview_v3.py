import collections
import itertools
from pathlib import Path
from types import SimpleNamespace
import sys,unittest
from unittest.mock import patch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'))
from preview_v3_score import score,worlds,points,single_mega
from preview_v3_trial import orders_for,bulky
from preview_v3_report import summary,ARMS,SEEDS,PANEL_SHA


class PreviewV3(unittest.TestCase):
    def test_worker_accepts_only_closed_public_rosters(self):
        from preview_v3_worker import visible_roster
        with self.assertRaises(ValueError):visible_roster('a,b,c,d,e,f')
        self.assertEqual(len(visible_roster('kecleon,sneasler,whimsicott,regidrago,charizard,venusaur')),6)

    def test_absolute_safety_and_opportunity_cost_use_same_column(self):
        # Row A has a much higher average but low payoff in the same world
        # in which the alternative B is strongest; regret changes selection.
        v=np.array([[1.4,1.4,.1,.1],[.7,.7,.7,.7]])
        self.assertGreater(score([v])[1],score([v])[0])
        np.testing.assert_allclose(score([v]),score([v[:,[2,3,1,0]]]))
        np.testing.assert_allclose(score([v]),score([v,v]))

    def test_conditional_item_clause_and_native_rejection_abstains(self):
        mons=list('abcdef')
        s=dict(learnset=['a','b','c','d'],abilities={'0':'Other'},types=['Fire'],baseStats=dict(hp=90,atk=100,spa=80,spe=100,spd=60,**{'def':80}))
        a=SimpleNamespace(data=dict(species={m:s for m in mons}, moves={m:dict(category='Physical',type='Fire',basePower=70) for m in 'abcd'},natures={}),
                          legal_moves=lambda mon,moves:list(moves))
        r=dict(ability='other',item='choicescarf',moves=list('abcd'),nature='serious')
        field=SimpleNamespace(candidates=lambda *args:[r])
        validated=[]
        def check(sets):
            validated.append(sets)
            return dict(valid=True)
        w,meta=worlds(a,field,mons,check)
        self.assertEqual(len(validated),3)
        for team in w:
            self.assertEqual([m['species'] for m in team],mons)
            self.assertEqual([m['item'] for m in team].count('choicescarf'),1)
            self.assertTrue(all(sum(m['evs'].values())==66 and max(m['evs'].values())==32 for m in team))
        self.assertEqual(meta['synthetic_by_world'],[5,5,5])
        self.assertIsNone(worlds(a,field,mons,lambda _:dict(valid=False))[0])

    def test_rare_observed_signature_not_discarded_by_confidence_gate(self):
        from preview_v3_score import observed
        field=SimpleNamespace(candidates=lambda *_:[],model={'sheets':{'x':[(('a','i','n','m1','m2','m3','m4'),[],2)]}},top_rows={})
        rows,sparse=observed(field,'x',['x','y'])
        self.assertTrue(sparse)
        self.assertEqual(rows[0]['moves'],['m1','m2','m3','m4'])
        self.assertEqual(observed(field,'y',[]),([],True))

    def test_all_members_lead_once_and_legal_counterfactual_points(self):
        orders=orders_for('rated-3')
        self.assertEqual(sorted(''.join(o[:2] for o in orders)),list('123456'))
        self.assertEqual(set(collections.Counter(''.join(orders)).values()),{2})
        self.assertEqual(bulky(dict(evs={'hp':32,'spe':32,'atk':2}))['evs'],{'hp':32,'spd':32,'atk':2})

    def test_report_refuses_censored_duplicate_wrong_cohort_or_schedule(self):
        d=dict(schema=3,panel_sha256=PANEL_SHA,seeds=list(SEEDS),arms=list(ARMS),deadline_ms=5000)
        row=lambda n:dict(id=n,orders=orders_for(n),selection={a:dict(order='1234',first_valid_ms=99,elapsed_ms=100,warmup_ms=10,fallback=False,clock_expired=False,unsupported=False,scored_cells=0) for a in ARMS},
            games=[dict(world=w,arm=a,seed=s,swap=b,score=1) for w,a,s,b in itertools.product(range(6),ARMS,SEEDS,(False,True))])
        d['rows']=[row(f'rated-{n}') for n in range(1,5)]
        self.assertEqual(summary(d)['stock']['wins'],96)
        with self.assertRaises(ValueError):summary({**d,'panel_sha256':'wrong'})
        d['rows'][0]['games'].pop()
        with self.assertRaises(ValueError):summary(d)
