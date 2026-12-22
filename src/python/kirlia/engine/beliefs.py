"""Bounded compatible set/bench scenarios with an explicit unresolved component."""

from collections import defaultdict
from dataclasses import dataclass, replace
from itertools import combinations, product
import math

from .actions import legal_joint_actions
from .artifacts import freeze, plain
from .catalog import identifier
from .models import dot, pair_features, softmax
from .teams import set_candidates
from .views import other


@dataclass(frozen=True)
class Reply:
    pair: object
    mass: float
    scenario: int


@dataclass(frozen=True)
class OpponentBelief:
    revision: str
    scenarios: tuple
    replies: tuple[Reply, ...]
    residual: float
    effective_scenarios: float
    gaps: tuple


def infer_opponent(catalog, view, models):
    models = models or {}
    foe = other(view.perspective)
    active = tuple(ref for ref in view.slots[foe] if ref)
    if not active or view.request["kind"] != "turn":
        return OpponentBelief(view.revision, (), (), 1., 0., ("opponent_request_unobserved",))
    cap = min(64, max(1, models.get("config", {}).get("budget", {}).get("belief_hypotheses", 16)))
    team = view.roster[foe]
    hypotheses, complete = {}, True
    gaps = set()
    for ref in active:
        member = team[ref.roster]
        sheet, facts = member["submitted"], member["facts"]
        species = catalog.resolve("species", sheet.get("species"))
        required = {"moves": set(facts.get("revealed_moves", ())) | set(sheet.get("moves") or ())}
        if sheet.get("moves") is not None:
            required["moves_complete"] = True
        else:
            complete = False
        for key in ("ability", "item"):
            value = facts.get("revealed_" + key, sheet.get(key))
            if value is None:
                complete = False
            else:
                required[key] = value
        pool = set_candidates(catalog, species, models, limit=min(cap, 6), required=required)
        if not pool:
            gaps.add("incompatible_or_unavailable_set:" + ref.roster)
            return OpponentBelief(view.revision, (), (), 1., 0., tuple(sorted(gaps)))
        counts = models.get("execution", {}).get("counts", {}).get("species", {}).get(species, {})
        hypotheses[ref.roster] = [(entry, 1. + sum(math.sqrt(1. + counts.get(move, 0)) for move in entry["moves"])) for entry in pool]
    lead_ids = {ref.roster for ref in active}
    known_brought = {key for key, member in team.items() if any(f"{foe}/{key}/{field}" in view.evidence for field in ("form", "fainted"))} | lead_ids
    bench_known = known_brought - lead_ids
    if len(known_brought) > 4:
        return OpponentBelief(view.revision, (), (), 1., 0., ("contradictory_brought_members",))
    bench_pool = sorted(set(team) - known_brought)
    bench_fill = min(len(bench_pool), 4 - len(known_brought))
    reserve_choices = [sorted(bench_known | set(extra)) for extra in combinations(bench_pool, bench_fill)] or [[]]
    if not complete or len(reserve_choices) != 1 or len(known_brought) < 4:
        gaps.add("unobserved_compatible_sets_or_bench")
    # The explicit residual is an engineering stress weight, without fitted coverage semantics.
    residual = .25 if gaps else .10
    scenarios = []
    for entries in product(*(hypotheses[key] for key in sorted(hypotheses))):
        items = [entry["item"] for entry, _ in entries if entry["item"]]
        if len(items) != len(set(items)):
            continue
        for bench in reserve_choices:
            sets = dict(zip(sorted(hypotheses), (entry for entry, _ in entries)))
            scenarios.append((math.prod(weight for _, weight in entries), sets, bench))
    if not scenarios:
        return OpponentBelief(view.revision, (), (), 1., 0., ("no_joint_compatible_items",))
    scenarios.sort(key=lambda row: -row[0])
    if len(scenarios) > cap:
        residual = max(residual, .35)
        gaps.add("hypothesis_budget_truncated")
    scenarios = scenarios[:cap]
    total = sum(weight for weight, _, _ in scenarios)
    modeled_mass = 1 - residual
    normalized = []
    replies = []
    learned = models.get("joint", ()) if models.get("population") == "synthetic_contract" else ()
    for index, (weight, sets, bench) in enumerate(scenarios):
        mass = modeled_mass * weight / total
        # Only the opponent actor data comes from hypotheses. Own private sheet data is removed.
        roster = {side: {key: {**plain(member), "submitted": ({"species": member["submitted"].get("species")} if side != foe else plain(member["submitted"]))} for key, member in view.roster[side].items()} for side in view.roster}
        for side, members in roster.items():
            if side != foe:
                for key, member in members.items():
                    member["facts"] = {field: value for field, value in member["facts"].items() if field in {"occupied", "fainted", "form"}}
        for key, entry in sets.items():
            roster[foe][key]["submitted"] = entry
        mirrored = replace(view, perspective=foe, roster=freeze(roster), request=freeze({"kind": "turn", "state_complete": True, "selected": sorted(lead_ids | set(bench))}), unknown_events=())
        actions = legal_joint_actions(catalog, mirrored)
        candidates = actions.verified
        if not candidates:
            residual += mass
            gaps.add("opponent_commands_unresolved")
            continue
        scores = []
        for pair in candidates:
            score = dot(learned, pair_features(catalog, pair))
            for command in pair.commands:
                if command.kind == "switch":
                    score -= 1.4
                if command.move:
                    set_row = sets[command.actor.roster]
                    counts = models.get("execution", {}).get("counts", {}).get("species", {}).get(set_row["species"], {})
                    score += .38 * math.log1p(counts.get(command.move, 0))
                    move = catalog.moves[command.move]
                    score += (move.get("basePower", 0) or 0) / 140
                    if getattr(command.target, "side", None) == foe and command.target != command.actor and move.get("category") != "Status":
                        score -= 2.5
            scores.append(score)
        normalized.append(freeze({"id": index, "mass": mass, "sets": sets, "reserves": bench}))
        for pair, probability in zip(candidates, softmax(scores)):
            replies.append(Reply(pair, mass * probability, index))
    scenarios_mass = sum(row["mass"] for row in normalized)
    ess = scenarios_mass ** 2 / sum(row["mass"] ** 2 for row in normalized) if normalized else 0.
    replies.sort(key=lambda reply: (-reply.mass, reply.pair.id, reply.scenario))
    return OpponentBelief(view.revision, tuple(normalized), tuple(replies), residual, ess, tuple(sorted(gaps)))
