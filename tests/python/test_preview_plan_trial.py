"""Fast policy protocol checks; real simulation tested by the offline trial."""
import sys
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'tools'))
import preview_plan_trial as trial


class PreviewTrialProtocol(TestCase):
    def setUp(self):
        self.own=[{'species': name} for name in ('alpha','beta','gamma','delta','e','f')]
        self.foe=[name for name in ('u','v','w','x','y','z')]
        self.hyp=[{'species':n} for n in self.foe]
        def plan(names, orders):
            rows=[{'command':[names[i-1] for i in indices],
                   'lead':[names[i-1] for i in indices[:2]]}
                  for indices in orders]
            return {'alternatives':rows[:3],
                    'tactical_validation':{'rejected':rows[3:]}}
        self.own_plan=plan([m['species'] for m in self.own],[(1,2,3,4),(1,3,2,5),(1,4,2,6)])
        self.foe_plan=plan(self.foe,[(1,2,3,4),(1,3,4,5),(2,3,4,6)])

    def simulate(self, scores):
        return [{'plan':p,'world':w,'score':scores[p][w],'swap':swap}
                for p in range(3) for w in range(2) for swap in (False, True)]

    def test_robust_win_selection_and_baseline_tie(self):
        ctx={'catalog':None,'field':None,'client':None,'adv':None}
        for scores,winner in [([[0,1],[1,0],[0,1]],'1234'),
                              ([[0,1],[.5,.5],[0,1]],'1325')]:
            with (patch.object(trial,'rank',side_effect=[self.own_plan,self.foe_plan,self.foe_plan]),
                  patch.object(trial,'hypothesis_teams',return_value=[self.hyp,self.hyp]) as hypotheses,
                  patch.object(trial,'run_games',return_value=self.simulate(scores)) as rollout):
                result=trial.select(self.own,self.foe,**ctx)
                self.assertEqual(result['selected'],winner)
                self.assertEqual(hypotheses.call_args.args[-1],self.foe)
                self.assertEqual(rollout.call_args.args[-1],trial.SELECTION_SEEDS)
                self.assertNotEqual(rollout.call_args.args[1][0]['order'][:2],
                                    rollout.call_args.args[1][1]['order'][:2])
                self.assertFalse(set(trial.SELECTION_SEEDS)&set(trial.EVALUATION_SEEDS))

    def test_incomplete_rollout_retains_baseline(self):
        with (patch.object(trial,'rank',side_effect=[self.own_plan,self.foe_plan,self.foe_plan]),
              patch.object(trial,'hypothesis_teams',return_value=[self.hyp,self.hyp]),
              patch.object(trial,'run_games',return_value=self.simulate([[None,0],[1,1],[1,1]]))):
            result=trial.select(self.own,self.foe,adv=None,catalog=None,field=None,client=None)
            self.assertEqual(result['selected'],result['baseline'])
            self.assertIn('Incomplete',result['reason'])


class PreviewTrialSummary(TestCase):
    def test_paired_roster_bootstrap_and_missing_match(self):
        from summarize_preview_trial import summarize
        def row(name, scores):
            return {'roster':name, 'split':'holdout','archetype':'test',
                    'baseline':'1234','selected':'1324','selection_ms':1000,
                    'selection_games':[],
                    'evaluation_games':[{'world':w,'seed':7,'swap':s,
                                         'plan':p,'score':scores[p]}
                                        for w in (0,1) for s in (False,True) for p in (0,1)]}
        full=row('full',[1,0])
        partial=row('partial',[0,1])
        partial['evaluation_games'].pop()
        result=summarize([full,partial],samples=100)
        self.assertEqual(result['overall']['paired_effect']['paired_complete_rosters'],1)
        self.assertEqual(result['overall']['paired_effect']['difference'],-1)
        self.assertEqual(result['overall']['challenger']['missing'],1)
