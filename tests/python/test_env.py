import unittest
import numpy as np
import gymnasium as gym
from kirlia.env import KirliaEnv

class TestKirliaEnv(unittest.TestCase):
    def test_env_initialization(self):
        env = KirliaEnv()
        self.assertIsNotNone(env.action_space)
        self.assertIsNotNone(env.observation_space)
        self.assertEqual(env.action_space.n, 10)
        self.assertIsInstance(env.observation_space, gym.spaces.Dict)
        self.assertEqual(env.observation_space["obs"].shape, (190,))

    def test_reset(self):
        env = KirliaEnv()
        obs, info = env.reset()
        self.assertIsInstance(obs, dict)
        self.assertEqual(obs["obs"].shape, (190,))
        self.assertIsInstance(obs["obs"], np.ndarray)
        self.assertIsInstance(info, dict)

    def test_step(self):
        env = KirliaEnv()
        env.reset()
        
        # Take a move action
        obs, reward, terminated, truncated, info = env.step(0)
        
        self.assertIsInstance(obs, dict)
        self.assertEqual(obs["obs"].shape, (190,))
        self.assertIsInstance(reward, float)
        self.assertIsInstance(terminated, bool)
        self.assertIsInstance(truncated, bool)
        self.assertIsInstance(info, dict)

if __name__ == '__main__':
    unittest.main()
