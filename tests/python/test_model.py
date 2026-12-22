import unittest
import importlib.util
if importlib.util.find_spec("torch") is None:
    raise unittest.SkipTest("Optional neural prototype requires PyTorch; core VGC training is tested separately")
import torch
from kirlia.model import TransformerActorCritic

class TestModel(unittest.TestCase):
    def test_model_forward_pass(self):
        obs_dim = 190
        num_actions = 10
        
        model = TransformerActorCritic(obs_dim=obs_dim, num_actions=num_actions)
        
        # Test unbatched input
        obs_unbatched = torch.randn(obs_dim)
        logits, value = model(obs_unbatched)
        
        self.assertEqual(logits.shape, (1, num_actions))
        self.assertEqual(value.shape, (1, 1))
        
        # Test batched input
        batch_size = 32
        obs_batched = torch.randn(batch_size, obs_dim)
        logits_batched, value_batched = model(obs_batched)
        
        self.assertEqual(logits_batched.shape, (batch_size, num_actions))
        self.assertEqual(value_batched.shape, (batch_size, 1))

if __name__ == '__main__':
    unittest.main()
