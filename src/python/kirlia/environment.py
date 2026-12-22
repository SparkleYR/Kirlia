"""Dependency-free VGC episodes with dynamic joint actions and finite horizons."""
from copy import deepcopy
import random
from .simulator import SimulatorClient


class BattleEnvironment:
    def __init__(self, teams, *, client=None, max_decisions=500):
        if not isinstance(max_decisions, int) or max_decisions < 1:
            raise ValueError("max_decisions must be positive")
        self.teams, self.max_decisions = deepcopy(teams), max_decisions
        self.client, self._owns_client = client or SimulatorClient(), client is None
        self.session, self.done = None, True

    def reset(self, *, seed=0):
        if self.session is not None:
            self.client.close_battle(self.session)
        self.rng = random.Random(seed)
        state = self.client.create(self.teams, seed=[self.rng.randrange(65536) for _ in range(4)])
        self.session, self.decisions, self.done = state["session_id"], 0, False
        return self.client.view(self.session), {"source_revision": state["revision"], "format": state["format"]}

    def step(self, action):
        if self.done or self.session is None:
            raise ValueError("Reset the environment before stepping")
        state = self.client.state(self.session)
        choices = state["players"][0]["choices"]
        if not isinstance(action, int) or isinstance(action, bool) or not 0 <= action < len(choices):
            raise ValueError("Action must index a currently legal joint choice")
        selected = choices[action]
        opponent = state["players"][1]["choices"]
        next_state = self.client.step(self.session, [selected, self.rng.choice(opponent) if opponent else None])
        self.decisions += 1
        while not next_state["ended"] and not next_state["players"][0]["choices"] and self.decisions < self.max_decisions:
            other = next_state["players"][1]["choices"]
            if not other:
                raise RuntimeError("Simulator stalled without a pending player")
            next_state = self.client.step(self.session, [None, self.rng.choice(other)])
            self.decisions += 1
        terminated = next_state["ended"]
        truncated = not terminated and self.decisions >= self.max_decisions
        self.done = terminated or truncated
        winner = next_state["winner"]
        reward = (1.0 if winner == 0 else -1.0 if winner == 1 else 0.0) if terminated else 0.0
        return self.client.view(self.session), reward, terminated, truncated, {
            "winner": winner, "decisions": self.decisions, "choice": selected}

    def close(self):
        if self.session is not None:
            self.client.close_battle(self.session)
            self.session = None
        if self._owns_client:
            self.client.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()
