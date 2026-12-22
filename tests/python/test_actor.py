"""Offline actor. No downloads, GPU or phone access required."""
import importlib.util
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools'))


@unittest.skipUnless(importlib.util.find_spec('numpy'), 'optional training dependencies')
class ActorTests(unittest.TestCase):
    def test_study_matches_published_actor(self):
        import hashlib
        sha=hashlib.sha256((ROOT/'src/python/kirlia/resources/md-actor.json').read_bytes()).hexdigest()
        matches=json.loads((ROOT/'docs/md-actor-matches.json').read_bytes())
        self.assertEqual(matches['actor_sha256'],sha)
        for base in ['original','untrained']:
            report=matches[base]
            self.assertEqual(2*report['pairs'],report['games'])
            self.assertFalse(report['excluded'])
            self.assertGreater(report['paired_interval'][0],.5)
        for name in ['main','stress']:
            report=json.loads((ROOT/f'docs/md-actor-{name}.json').read_bytes())
            self.assertEqual(report['config']['actor_sha256'],sha)
            self.assertEqual(report['games'],18*40*32)
            self.assertEqual(report['default_commands'],0)
            self.assertGreater(report['non_heuristic'],0)
            for arm,summary in report['teams'].items():
                self.assertEqual(summary['points'],sum(row[arm] for row in report['by_event'].values()))
                self.assertEqual(sum(summary['brought'].values()),4*summary['games'])

    def test_terminal_credit_is_opposed(self):
        from md_selfplay import initial, experience
        import base64
        import numpy as np
        p=initial()
        x=np.zeros((p['k'],len(p['features'])),dtype='<f4')
        record=[1,0,2,-.693147,base64.b64encode(x.tobytes()).decode()]
        game=dict(ended=True,turns=1,winner='B',stats=[[1,0,[record]],[1,0,[record]]],log='',retries=0)
        rows,dropped=experience([game,game|dict(retries=1),game|dict(ended=False)],p)
        self.assertEqual(dropped,2)
        self.assertEqual(rows[:,3].tolist(),[-1.,1.])

    def test_clipping_mask_and_gradient_direction(self):
        import numpy as np
        from train_md_actor import reference
        # The third logit must be masked, even when its feature is very large.
        data=np.array([[0,2,np.log(.5),1,1,0,1000],
                       [0,2,np.log(.5),-1,1,0,1000],
                       [0,2,np.log(.3),1,1,0,1000],
                       [0,2,np.log(.8),-1,1,0,1000]],dtype=np.float32)
        gradient,delta=reference(data,np.zeros(1),3)
        self.assertTrue(np.allclose(gradient[:,0],[.5,-.5,0,0]))
        self.assertAlmostEqual(delta[0],0.)

    def test_optimizer_rejects_stale_probabilities(self):
        import numpy as np
        from train_md_actor import update
        from md_selfplay import initial
        policy=initial()
        d=policy['k']*len(policy['weights'])
        data=np.zeros((1,d+4),dtype=np.float32)
        data[0,:4]=[0,2,0.,1.]
        with self.assertRaisesRegex(ValueError,'off-policy'):
            update(policy,data,{},0)

    def test_held_out_partitions(self):
        from md_selfplay import split
        if not (ROOT/'out/tournaments/md-20261217/all.json').exists():
            self.skipTest('local field cache required')
        parts=split()
        self.assertFalse(set(parts['train']) & set(parts['holdout']))
        earlier,later=({r['roster'] for e in p.values() for r in e} for p in parts.values())
        self.assertFalse(earlier & later)
        for event in json.loads((ROOT/'docs/md-box-main.json').read_bytes())['by_event'].values():
            self.assertNotIn(event['roster'],earlier)

    def test_both_partners_remain_in_all_pair_variants(self):
        from md_games import paired_options
        if not (ROOT.parent/'vgc/public/salamence.txt').exists():
            self.skipTest('practice sheets required')
        teams=paired_options()
        self.assertEqual(len(teams),14)
        self.assertTrue(all('Salamence @' in team and 'Dragonite @' not in team for team in teams.values()))
        self.assertEqual(len(set(teams.values())),len(teams))
        pairs=[t for t in teams.values() if 'Salamence @' in t and 'Sneasler @' in t]
        self.assertGreaterEqual(len(pairs),10)
        for t in pairs:
            self.assertEqual(len(t.split('\n\n')),6)


if __name__=='__main__':
    unittest.main()
