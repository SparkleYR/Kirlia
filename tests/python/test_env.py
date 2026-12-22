import json
from pathlib import Path
import unittest
from kirlia.env import KirliaEnv

ROOT = Path(__file__).resolve().parents[2]


@unittest.skipUnless((ROOT / "out/showdown/simulator/kirlia-runtime.json").exists(), "Set up the simulator first")
class TestKirliaEnv(unittest.TestCase):
    def test_public_environment_uses_real_doubles_choices(self):
        teams=json.loads((ROOT / "tests/fixtures/vgc_teams.json").read_text(encoding="utf-8-sig"))
        with KirliaEnv(teams,max_decisions=10) as env:
            observation,info=env.reset(seed=1)
            self.assertEqual(observation["phase"],"teampreview")
            self.assertEqual(len(observation["choices"]),360)
            observation,reward,terminated,truncated,info=env.step(0)
            self.assertEqual(len(observation["own_active"]),2)
            self.assertEqual(len(observation["request"]["side"]["pokemon"]),4)
            self.assertEqual(reward,0)
            self.assertFalse(terminated or truncated)


if __name__=="__main__":
    unittest.main()
