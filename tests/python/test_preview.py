"""Offline checks for independently versioned M-D preview and move policies."""
import base64
import hashlib
import importlib.util
import json
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools'))


@unittest.skipUnless(importlib.util.find_spec('numpy'),'optional training dependencies')
class PreviewTest(unittest.TestCase):
    def test_spread_and_forced_lead_evidence(self):
        def evidence(label):
            return json.loads((ROOT/f'docs/md-1220-{label}.json').read_bytes())
        matches=evidence('matches')
        self.assertEqual(matches['preview_sha256'],hashlib.sha256((ROOT/'docs/md-1220-candidate.json').read_bytes()).hexdigest())
        study=evidence('cores')
        self.assertEqual(matches['base_sha256'],study['preview'])
        self.assertEqual(matches['actor_sha256'],study['actor'])
        self.assertEqual(sum(r['games'] for r in evidence('training')['rounds']),12288)
        original=evidence('sp')
        self.assertEqual(len(set(original['pastes'].values())),13)
        self.assertEqual(original['pastes']['reference'],json.loads((ROOT/'src/python/kirlia/resources/md-practice.json').read_bytes())['paste'])
        self.assertEqual(len(original['sources']),6)
        self.assertTrue(set(study['fresh']['wins']).isdisjoint(original['standard']['wins']))
        for label in ('forced','fresh'):
            data=study[label]
            self.assertFalse(data['invalid'])
            self.assertFalse(data['ties'])
            self.assertEqual(data['games'],sum(len(row)*data['n'] for row in data['wins'].values()))
        for key,leads in study['forced']['leads'].items():
            self.assertEqual(set(key.split('|')[0].split()),{s.lower().replace('-','') for s in leads})
        for core,d in evidence('drill').items():
            self.assertTrue(set(d['fit']['wins']).isdisjoint(d['fixed']['wins']))
            self.assertEqual(set(d['normal']['wins']),set(d['fixed']['wins']))
            for pair in d['fixed']['leads'].values():
                self.assertEqual(set(core.split()),{s.lower() for s in pair})

    def test_terminal_rewards(self):
        import numpy as np
        from train_md_preview import experience
        policy=dict(k=2,features=['x'])
        block=base64.b64encode(np.array([0,1],dtype='<f4').tobytes()).decode()
        g=dict(ended=True,retries=0,winner='A',traces=[[0,-.69,block],[1,-.69,block]])
        rows=experience([g,g|dict(ended=False),g|dict(winner=''),g|dict(retries=1),g|dict(winner='B')],policy)
        self.assertEqual(rows[:,3].tolist(),[1,-1,-1,1])
        self.assertEqual(rows[:,0].tolist(),[0,1,0,1])
        with self.assertRaises(ValueError):
            experience([g|dict(traces=[])],policy)

    def test_preview_matches(self):
        resources=ROOT/'src/python/kirlia/resources'
        sha=lambda name:hashlib.sha256((resources/name).read_bytes()).hexdigest()
        preview=sha('md-preview.json')
        actor=sha('md-actor.json')
        policy=json.loads((resources/'md-preview.json').read_bytes())
        self.assertEqual(policy['actor_sha256'],actor)
        training=json.loads((ROOT/'docs/md-preview-training.json').read_bytes())
        self.assertEqual(training['config']['actor'],actor)
        self.assertEqual(len(training['rounds']),policy['round'])
        for r in training['rounds']:
            self.assertLess(r['max_gradient_error'],.0002)
            self.assertEqual(r['games']*2,r['decisions'])
        matches=json.loads((ROOT/'docs/md-preview-matches.json').read_bytes())
        self.assertEqual(matches['actor_sha256'],actor)
        self.assertEqual(matches['preview_sha256'],preview)
        for key in ('legacy','initial','defensive'):
            row=matches[key]
            self.assertEqual(row['games'],2*row['pairs'])
            self.assertGreater(row['changed_four'],0)
            self.assertGreater(row['changed_leads'],0)
            self.assertEqual(row['wins']+.5*row['ties'],2*row['sweeps']+row['splits'])
        self.assertGreater(matches['legacy']['paired_interval'][0],.5)
        for key in ('main','stress'):
            report=json.loads((ROOT/f'docs/md-preview-{key}.json').read_bytes())
            self.assertEqual(report['config']['preview_sha256'],preview)
            self.assertEqual(report['config']['actor_sha256'],actor)
            self.assertEqual(report['games'],18*40*32)
            self.assertEqual(report['default_commands'],0)
            for tag,t in report['teams'].items():
                self.assertEqual(t['points'],sum(r[tag] for r in report['by_event'].values()))
                self.assertEqual(set(t['plans']),set(report['by_event']))
                self.assertEqual(sum(t['brought'].values()),t['games']*4)
                for p in t['plans'].values():
                    self.assertEqual(len(p),4)
                    self.assertEqual(len(set(p)),4)
                    self.assertTrue(set(p)<=set('123456'))

    def test_second_field_and_lead_replays(self):
        def load(name):
            return json.loads((ROOT/f'docs/md-preview-{name}.json').read_bytes())
        study=load('challenge')
        main=load('main')
        leads=load('leads')
        self.assertEqual(study['preview_sha256'],main['config']['preview_sha256'])
        self.assertEqual(study['preview_sha256'],leads['preview'])
        self.assertFalse(set(study['by_roster']) & {e['roster'] for e in main['by_event'].values()})
        self.assertEqual(study['games'],len(study['by_roster'])*len(study['wins'])*study['per_opponent'])
        for tag,wins in study['wins'].items():
            self.assertEqual(wins,sum(r[tag] for r in study['by_roster'].values()))
        self.assertEqual(len(leads['lines']),6)
        self.assertEqual(len({frozenset(p[:2]) for p in leads['lines']}),6)
        self.assertTrue(all(set(p)==set(leads['chosen'][0]) for p in leads['lines']))
        self.assertIn('|win|B',(ROOT/'docs/md-preview-example.log').read_text(encoding='utf8'))
