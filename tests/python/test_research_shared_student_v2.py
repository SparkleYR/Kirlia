"""Study controls plus genuine launcher-to-replay smoke in a temporary library."""
import json,os,subprocess,tempfile,unittest
from pathlib import Path
from research.shared_student_v2 import test_fit
ROOT=Path(__file__).resolve().parents[2]
def load_tests(loader,tests,pattern):
    tests.addTests(loader.loadTestsFromModule(test_fit))
    return tests
class OfflineV2Standalone(unittest.TestCase):
    def test_watch_replay_debrief_in_isolated_directory(self):
        with tempfile.TemporaryDirectory() as d:
            env={**os.environ,'KIRLIA_V2_PRACTICE_DIR':d,'KIRLIA_V2_PRACTICE_SEED':'33252'}
            def launch(name,*flags):
                cmd=f'cmd.exe /d /c call "{name}.cmd"' if os.name=='nt' else ['node','research/shared_student_v2/practice.cjs',*flags]
                p=subprocess.run(cmd,cwd=ROOT,env=env,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=120)
                text=p.stdout.decode('utf-8',errors='replace');self.assertEqual(p.returncode,0,text[-2000:]);return text
            self.assertIn('independently replayed',launch('Watch Kirlia v2 offline'))
            files=list(Path(d).glob('v2-*.json'));self.assertEqual(len(files),1)
            data=files[0].read_bytes();r=json.loads(data)
            self.assertTrue(r['complete']);self.assertEqual(r['seed'],33252);self.assertTrue(r['telemetry'])
            self.assertEqual(len(r['trace'][-1]['commands']),2)
            if r['mode']=='actor only: student rejected at calibration':self.assertEqual(r['student_overrides'],0)
            self.assertIn('Verified', launch('Replay last Kirlia v2 offline','--replay-last'))
            self.assertIn('NOT proven mistakes',launch('Debrief last Kirlia v2 offline','--debrief-last'))
            self.assertEqual(files[0].read_bytes(),data)
