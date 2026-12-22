"""Reproducible REINFORCE baseline over legal joint-action features.

This establishes real episodes, checkpoints and evaluation before larger neural
and self-play experiments. It does not imply competitive playing strength.
"""
import json
import math
from pathlib import Path
import random
from .environment import BattleEnvironment
from .simulator import REVISION, FORMAT

FEATURE_VERSION = 1
FEATURES = ("bias", "preview", "move", "switch", "mega", "foe_target", "ally_target", "protect", "slot1", "slot2", "slot3", "slot4")


def action_features(view, choice):
    values = [0.0] * len(FEATURES)
    values[0] = 1.0
    if choice.startswith("team "):
        values[1] = 1.0
        for i, char in enumerate(choice[5:]):
            values[8 + i] = int(char) / 6
        return values
    for slot, command in enumerate(choice.split(",")):
        parts = command.split()
        if parts[0] == "switch":
            values[3] += 0.5
        elif parts[0] == "move":
            values[2] += 0.5
            values[4] += float(any(part.startswith("mega") for part in parts))
            index = int(parts[1]) - 1
            move = view["request"]["active"][slot]["moves"][index]
            values[7] += 0.5 * float(move["id"] in ("protect", "detect", "spikyshield", "banefulbunker"))
            values[8 + min(index, 3)] += 0.5
            if len(parts) > 2 and parts[2].lstrip("-").isdigit():
                values[5 if int(parts[2]) > 0 else 6] += 0.5
    return values


class LinearPolicy:
    def __init__(self, weights=None):
        self.weights = list(weights) if weights is not None else [0.0] * len(FEATURES)
        if len(self.weights) != len(FEATURES) or any(not math.isfinite(w) for w in self.weights):
            raise ValueError("Invalid policy weights")

    def distribution(self, view):
        features = [action_features(view, choice) for choice in view["choices"]]
        if not features:
            raise ValueError("No action is currently available")
        logits = [sum(w*x for w,x in zip(self.weights,row)) for row in features]
        maximum = max(logits)
        mass = [math.exp(value-maximum) for value in logits]
        return [value/sum(mass) for value in mass], features

    def choose(self, view, rng):
        probabilities, features = self.distribution(view)
        index = rng.choices(range(len(probabilities)), weights=probabilities, k=1)[0]
        expected = [sum(p*row[i] for p,row in zip(probabilities,features)) for i in range(len(FEATURES))]
        return index, [actual-mean for actual,mean in zip(features[index],expected)]

    def save(self, path, **metadata):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        data = {"policy_type":"linear-legal-action", "feature_version":FEATURE_VERSION,
            "features":FEATURES, "weights":self.weights, "source_revision":REVISION,
            "format":FORMAT, "training":metadata}
        staging = path.with_name(path.name+".tmp")
        staging.write_text(json.dumps(data,indent=2)+"\n",encoding="utf-8")
        staging.replace(path)

    @classmethod
    def load(cls, path):
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        if data.get("feature_version") != FEATURE_VERSION or data.get("source_revision") != REVISION or data.get("format") != FORMAT or data.get("features") != list(FEATURES):
            raise ValueError("Checkpoint feature/source/format mismatch")
        return cls(data["weights"])


def train(teams, *, episodes=20, seed=0, learning_rate=0.05, max_decisions=300, output=None):
    if not isinstance(episodes,int) or episodes < 1 or not math.isfinite(learning_rate) or learning_rate <= 0:
        raise ValueError("Invalid training budget or learning rate")
    policy, rng, outcomes = LinearPolicy(), random.Random(seed), []
    with BattleEnvironment(teams,max_decisions=max_decisions) as env:
        for episode in range(episodes):
            view,_ = env.reset(seed=seed+episode)
            gradients, done = [], False
            while not done:
                action,gradient = policy.choose(view,rng)
                gradients.append(gradient)
                view,reward,terminated,truncated,info = env.step(action)
                done = terminated or truncated
            scale = learning_rate*reward/max(1,len(gradients))
            for i in range(len(FEATURES)):
                policy.weights[i] += scale*sum(row[i] for row in gradients)
            outcomes.append({"episode":episode,"reward":reward,"winner":info["winner"],"truncated":truncated,"decisions":info["decisions"]})
    if output:
        policy.save(output,seed=seed,episodes=episodes,learning_rate=learning_rate,
                    opponent="uniform-random-legal",max_decisions=max_decisions)
    return {"episodes":episodes,"seed":seed,"weights":policy.weights,
            "mean_reward":sum(item["reward"] for item in outcomes)/episodes,
            "outcomes":outcomes,"checkpoint":str(output) if output else None}


def evaluate(teams, policy, *, episodes=20, seed=10000):
    if episodes < 1:
        raise ValueError("episodes must be positive")
    outcomes, rng = [], random.Random(seed)
    with BattleEnvironment(teams) as env:
        for episode in range(episodes):
            view,_ = env.reset(seed=seed+episode)
            done = False
            while not done:
                action,_ = policy.choose(view,rng)
                view,reward,terminated,truncated,_ = env.step(action)
                done = terminated or truncated
            outcomes.append({"reward":reward,"truncated":truncated})
    return {"episodes":episodes,"seed":seed,"mean_reward":sum(x["reward"] for x in outcomes)/episodes,
            "wins":sum(x["reward"]==1 for x in outcomes),"losses":sum(x["reward"]==-1 for x in outcomes),
            "draws_or_truncations":sum(x["reward"]==0 for x in outcomes),"opponent":"uniform-random-legal"}
