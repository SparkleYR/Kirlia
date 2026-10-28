import torch
import gymnasium as gym
from ray.rllib.models.torch.torch_modelv2 import TorchModelV2
from ray.rllib.utils.annotations import override
from kirlia.model import TransformerActorCritic

class KirliaRLlibModel(TorchModelV2, torch.nn.Module):
    def __init__(self, obs_space, action_space, num_outputs, model_config, name):
        TorchModelV2.__init__(self, obs_space, action_space, num_outputs, model_config, name)
        torch.nn.Module.__init__(self)
        
        # In RLlib, if env uses Dict space with "obs" and "action_mask",
        # obs_space is the original Dict space. We want the shape of "obs".
        if hasattr(obs_space, "original_space") and isinstance(obs_space.original_space, gym.spaces.Dict):
            obs_dim = obs_space.original_space["obs"].shape[0]
        else:
            obs_dim = getattr(obs_space, "shape", (154,))[0]
            
        num_actions = action_space.n
        
        self.base_model = TransformerActorCritic(obs_dim=obs_dim, num_actions=num_actions)
        self._value = None

    @override(TorchModelV2)
    def forward(self, input_dict, state, seq_lens):
        obs_dict = input_dict["obs"]
        if isinstance(obs_dict, dict) and "action_mask" in obs_dict:
            obs = obs_dict["obs"]
            action_mask = obs_dict["action_mask"]
        else:
            obs = obs_dict
            action_mask = None

        logits, value = self.base_model(obs)
        self._value = value.squeeze(1)
        
        if action_mask is not None:
            inf_mask = torch.clamp(torch.log(action_mask), min=-1e10)
            logits = logits + inf_mask
            
        return logits, state

    @override(TorchModelV2)
    def value_function(self):
        return self._value
