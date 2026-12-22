import importlib.util
from pathlib import Path
import unittest
import json
import subprocess
import tempfile

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('strategy_factorial_trial',ROOT/'tools/strategy_factorial_trial.py')
trial=importlib.util.module_from_spec(spec);spec.loader.exec_module(trial)

class SealedScheduleTest(unittest.TestCase):
    def test_matched_48_game_schedule_and_fixed_opaque_rosters(self):
        c=dict(rosters=list(trial.ROSTERS),seats=list(trial.SEATS),arms=list(trial.ARMS),seed=trial.SEED)
        rows=list(trial.schedule(c))
        self.assertEqual(len(rows),48)
        self.assertEqual(len(set(rows)),48)
        self.assertEqual({r[1] for r in rows},{52997})
        for roster in c['rosters']:
            for seat in c['seats']:
                self.assertEqual({r[3] for r in rows if r[0]==roster and r[2]==seat},set(c['arms']))
        self.assertEqual(tuple(rows[0][:3]),(trial.ROSTERS[0],52997,1))
        self.assertEqual(rows[8][2],2)
    def test_source_inventory_freezes_every_treatment_and_reporter(self):
        sources=trial.source_inventory()
        for tool in ('bench_strategy_factorial.cjs','bench_risk_worlds.py','preview_stress_trial.py',
                     'bench_clock_games.cjs','clock_policy.cjs','report_strategy_factorial.py','strategy_factorial_trial.py'):
            self.assertEqual(len(sources['tools/'+tool]),64)
        self.assertFalse(any(k.startswith('src/python/kirlia/') for k in sources),
                         'production tree fingerprint should avoid reading UI source content')
        self.assertTrue(all('\\' not in k for k in sources))
        self.assertNotIn('.gitattributes',sources,'unrelated documentation attributes do not alter inference')
        assets=trial.asset_inventory()
        self.assertEqual(set(assets),set(trial.RAW_ASSETS))
        self.assertFalse(any(k.endswith('.png') or 'ui' in k for k in assets))

    def test_portable_exclusive_lock_retains_other_owner(self):
        with tempfile.TemporaryDirectory() as td:
            lock=Path(td)/'factorial.lock'
            with trial.exclusive_campaign_lock(lock) as owner:
                self.assertEqual(json.loads(lock.read_text())['token'],owner['token'])
                with self.assertRaisesRegex(RuntimeError,'lock exists'):
                    with trial.exclusive_campaign_lock(lock): pass
            self.assertFalse(lock.exists())
            # Interrupted owner is never automatically removed.
            lock.write_text(json.dumps({'token':'stopped','pid':1,'host':'old-host'}))
            with self.assertRaisesRegex(RuntimeError,'lock exists'):
                with trial.exclusive_campaign_lock(lock): pass
            self.assertEqual(json.loads(lock.read_text())['token'],'stopped')
            lock.unlink()
            with self.assertRaisesRegex(RuntimeError,'owner lock changed'):
                with trial.exclusive_campaign_lock(lock):
                    lock.write_text(json.dumps({'token':'replacement'}))
            self.assertEqual(json.loads(lock.read_text())['token'],'replacement')

    def test_git_tree_anchor_allows_child_tools_commit_but_rejects_production_drift(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            def git(*args):
                return subprocess.check_output(['git',*args],cwd=root,text=True,stderr=subprocess.DEVNULL).strip()
            git('init','-q')
            source=root/'src/python/kirlia';source.mkdir(parents=True)
            feature=source/'production.py';feature.write_text('value=1\n')
            git('add','src');git('-c','user.name=Test','-c','user.email=test@localhost','commit','-qm','base')
            pin=git('rev-parse','HEAD:src/python/kirlia')
            self.assertEqual(trial.verify_production(root,pin),pin)
            (root/'offline-tool.py').write_text('pass\n')
            git('add','offline-tool.py');git('-c','user.name=Test','-c','user.email=test@localhost','commit','-qm','publish tools')
            self.assertEqual(trial.verify_production(root,pin),pin)
            feature.write_text('value=2\n')
            with self.assertRaisesRegex(ValueError,'working/index changes'):
                trial.verify_production(root,pin)
            git('add','src');git('-c','user.name=Test','-c','user.email=test@localhost','commit','-qm','changed production')
            with self.assertRaisesRegex(ValueError,'subtree identity differs'):
                trial.verify_production(root,pin)

if __name__=='__main__':unittest.main()
