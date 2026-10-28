import gymnasium as gym
import numpy as np

# Note: kirlia_py will be available after CMake builds it and we add the build dir to PYTHONPATH
try:
    import kirlia_py
except ImportError:
    kirlia_py = None

class KirliaEnv(gym.Env):
    def __init__(self, config=None):
        super().__init__()
        # Actions: 4 moves + 4 mega moves + 2 switches = 10
        self.action_space = gym.spaces.Discrete(10)
        
        self.observation_space = gym.spaces.Dict({
            "obs": gym.spaces.Box(low=-np.inf, high=np.inf, shape=(190,), dtype=np.float32),
            "action_mask": gym.spaces.Box(low=0.0, high=1.0, shape=(10,), dtype=np.float32)
        })
        
        if kirlia_py is not None:
            self.engine = kirlia_py.BattleEngine()
            # In a real setup, we might pass the db path dynamically, but default to data/kirlia.db
            self.engine.load_data("data/kirlia.db")
        else:
            self.engine = None
            
        self.state = None

    def reset(self, *, seed=None, options=None):
        super().reset(seed=seed)
        if self.engine is not None:
            self.state = kirlia_py.BattleState()
        return self._get_obs(), {}

    def step(self, action):
        kirlia_action = self._decode_action(action)
        
        # Opponent takes random move for now
        opp_action = kirlia_py.Action()
        opp_action.type = kirlia_py.ActionType.Move
        opp_action.index = 0
        
        if self.engine is not None:
            self.state = self.engine.step(self.state, kirlia_action, opp_action)
            terminated = self.engine.is_terminal(self.state)
        else:
            terminated = True
            
        obs = self._get_obs()
        reward = self._get_reward()
        truncated = False
        info = {}
        
        return obs, reward, terminated, truncated, info
        
    def _decode_action(self, action_idx):
        if kirlia_py is None or self.state is None:
            return None
            
        a = kirlia_py.Action()
        if action_idx < 4:
            a.type = kirlia_py.ActionType.Move
            a.index = action_idx
        elif action_idx < 8:
            a.type = kirlia_py.ActionType.MegaMove
            a.index = action_idx - 4
        else:
            a.type = kirlia_py.ActionType.Switch
            active_idx = self.state.sides[0].active_index
            bench_indices = [i for i in range(3) if i != active_idx]
            if action_idx == 8 and len(bench_indices) > 0:
                a.index = bench_indices[0]
            elif action_idx == 9 and len(bench_indices) > 1:
                a.index = bench_indices[1]
            else:
                a.index = 0
        return a

    def _get_obs(self):
        if self.engine is None or self.state is None:
            return {
                "obs": np.zeros(190, dtype=np.float32),
                "action_mask": np.ones(10, dtype=np.float32)
            }

        obs_list = []
        
        def encode_pokemon(p):
            return [
                float(p.species_id), float(p.item_id), float(p.ability_id), float(p.hp), float(p.max_hp),
                float(int(p.status)), float(p.is_mega), float(p.toxic_counter), float(p.sleep_turns)
            ] + [float(x) for x in p.stats] + [float(x) for x in p.stat_stages] + [float(x) for x in p.move_ids] + [float(x) for x in p.move_pp]

        def encode_side(s):
            return [
                float(s.stealth_rock), float(s.spikes_layers), float(s.toxic_spikes_layers),
                float(s.sticky_web), float(s.reflect_turns), float(s.light_screen_turns)
            ]

        for p in self.state.sides[0].pokemon:
            obs_list.extend(encode_pokemon(p))
            
        for p in self.state.sides[1].pokemon:
            obs_list.extend(encode_pokemon(p))
            
        obs_list.extend(encode_side(self.state.sides[0]))
        obs_list.extend(encode_side(self.state.sides[1]))
        
        obs_list.extend([
            float(int(self.state.weather)), float(self.state.weather_turns),
            float(self.state.trick_room_turns), float(self.state.turn_number)
        ])
        
        obs_arr = np.array(obs_list, dtype=np.float32)
        
        # Action Mask
        mask = np.zeros(10, dtype=np.float32)
        legal_actions = self.engine.get_legal_actions(self.state, 0)
        active_idx = self.state.sides[0].active_index
        bench_indices = [i for i in range(3) if i != active_idx]
        
        for a in legal_actions:
            if a.type == kirlia_py.ActionType.Move:
                if a.index < 4: mask[a.index] = 1.0
            elif a.type == kirlia_py.ActionType.MegaMove:
                if a.index < 4: mask[a.index + 4] = 1.0
            elif a.type == kirlia_py.ActionType.Switch:
                if len(bench_indices) > 0 and a.index == bench_indices[0]: mask[8] = 1.0
                elif len(bench_indices) > 1 and a.index == bench_indices[1]: mask[9] = 1.0
                
        if mask.sum() == 0:
            mask[:] = 1.0

        return {"obs": obs_arr, "action_mask": mask}

    def _get_reward(self):
        if self.engine is None or self.state is None:
            return 0.0
            
        winner = self.engine.get_winner(self.state)
        if winner == 0: return 1.0
        elif winner == 1: return -1.0
        return 0.0
