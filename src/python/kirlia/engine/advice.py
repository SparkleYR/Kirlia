"""Compare legal pairs using bounded, evidence-linked tactical features."""

from collections import defaultdict
from collections.abc import Mapping
from dataclasses import dataclass, replace

from .artifacts import digest, encode
from .catalog import identifier
from .models import dot, pair_features, softmax
from .teams import SUPPORT, multiplier
from .views import ActorRef, other


PROTECT = frozenset(("protect", "detect", "spikyshield", "banefulbunker", "silktrap", "kingsshield", "obstruct", "burningbulwark"))
PRIORITY_BLOCK = frozenset(("armortail", "dazzling", "queenlymajesty"))
IMMUNITY = {"ground": {"levitate", "eartheater"}, "fire": {"flashfire", "wellbakedbody"}, "water": {"waterabsorb", "stormdrain", "dryskin"},
            "electric": {"voltabsorb", "lightningrod", "motordrive"}, "grass": {"sapsipper"}}
UNSUPPORTED_FIELDS = {"wonderroom", "psychicterrain", "trickroom", "weather", "neutralizinggas", "gravity", "illusion", "stalwart_substitute"}


@dataclass(frozen=True)
class Interaction:
    id: str
    source: str
    supported_by: tuple
    observed: bool
    text: str


def current(view, ref, key, scenario=None):
    member = view.member(ref)
    facts, sheet = member["facts"], member["submitted"]
    if key == "ability" and facts.get("ability_suppressed"):
        return "", True
    if key == "item" and facts.get("item_state") in {"consumed", "lost", "suppressed", "absent", "transferred"}:
        return "", True
    value = facts.get("current_" + key, facts.get("revealed_" + key, sheet.get(key)))
    if value is not None:
        return identifier(value), True
    return identifier((scenario or {}).get("sets", {}).get(ref.roster, {}).get(key)), False


def observed_form(catalog, view, ref):
    member = view.member(ref)
    return catalog.resolve("species", member["facts"].get("form", member["submitted"].get("species")))


def cite(view, ref, field):
    before = f"{ref.side}/{ref.roster}/"
    return tuple(dict.fromkeys(view.evidence[path] for path in (before + "current_" + field, before + "revealed_" + field, before + "submitted/" + field) if path in view.evidence))


def active_targets(view, command):
    if isinstance(command.target, ActorRef):
        return (command.target,)
    foe = other(command.side)
    if command.target == "allAdjacentFoes":
        return tuple(ref for ref in view.slots[foe] if ref)
    if command.target == "allAdjacent":
        return tuple(ref for side in view.slots for ref in view.slots[side] if ref and ref != command.actor)
    return ()


def reply_classes(catalog, view, belief, scenarios):
    """Combine replies the current scorer treats identically, retaining their mass."""
    classes = {}
    for reply in belief.replies:
        scenario = scenarios[reply.scenario]
        outcome = []
        for command in reply.pair.commands:
            if command.kind in {"switch", "replace"}:
                outcome.append((command.kind, command.destination))
                continue
            if command.move in PROTECT or command.move == "wideguard":
                outcome.append((command.move, command.mega))
                continue
            move = catalog.moves.get(command.move, {})
            recipients = tuple(actor for actor in active_targets(view, command) if actor.side == view.perspective) if move.get("category") and move["category"] != "Status" else ()
            outcome.append(("generic", recipients, command.mega))
        assumed = tuple((key, entry["ability"], entry["item"]) for key, entry in sorted(scenario["sets"].items()))
        ident = tuple(outcome), assumed
        if ident in classes:
            representative, mass = classes[ident]
            classes[ident] = (representative, mass + reply.mass)
        else:
            classes[ident] = (reply, reply.mass)
    return sorted((replace(reply, mass=mass) for reply, mass in classes.values()), key=lambda row: (-row.mass, row.pair.id, row.scenario))


def scenario_score(catalog, view, own_pair, reply_pair, scenario):
    opposing = {command.slot: command for command in reply_pair.commands} if reply_pair else {}
    own = {command.slot: command for command in own_pair.commands}
    reasons, unsupported = [], set()
    score = 0.

    def reason(code, ref, field, observed, text):
        evidence = cite(view, ref, field) if observed else ()
        reasons.append(Interaction(code, "static_rules+visible_prefix" if observed else "compatible_set_hypothesis", evidence, observed, text))

    for command in own_pair.commands:
        if command.kind == "replace":
            score += .02
        if command.kind == "switch":
            actor_hp = view.member(command.actor)["facts"].get("hp")
            low = (sum(actor_hp) / len(actor_hp) if isinstance(actor_hp, tuple) else actor_hp) if actor_hp is not None else .5
            score += .17 + (.14 if low < .3 else 0.)
        if command.kind != "move":
            continue
        move = catalog.moves[command.move]
        type_id = identifier(move.get("type"))
        power = move.get("basePower", 0)
        acc = move.get("accuracy", True)
        actor_form = command.mega or observed_form(catalog, view, command.actor)
        if command.mega:
            score += .12
        if move.get("category") == "Status":
            role = SUPPORT.get(command.move)
            score += {"speed": .53, "redirect": .37, "disrupt": .38, "support": .32, "setup": .29, "guard": .15}.get(role, .10)
            if command.move in {"psychup", "wonderroom"}:
                unsupported.add(command.move + "_interaction")
            if command.move in PROTECT:
                incoming = [cmd for cmd in opposing.values() if command.actor in active_targets(view, cmd) and cmd.move and catalog.moves[cmd.move].get("category") != "Status"]
                streak = view.member(command.actor)["facts"].get("protect_streak")
                score += .16 * len(incoming) if streak == 0 else .04 * len(incoming)
                if streak is None and incoming:
                    unsupported.add("protect_streak_unknown")
            if command.move == "helpinghand" and any(other.move and catalog.moves[other.move].get("category") != "Status" for other in own_pair.commands if other != command):
                score += .19
            continue
        if command.move == "fakeout" and view.member(command.actor)["facts"].get("fresh") is False:
            continue
        hit = 1. if acc is True else acc / 100
        if not power:
            unsupported.add("dynamic_power:" + command.move)
            power = 45
        targets = active_targets(view, command)
        if not targets and isinstance(command.target, str):
            unsupported.add("automatic_target:" + command.move)
        for target in targets:
            partner_hit = target.side == command.side
            target_form = observed_form(catalog, view, target)
            response = opposing.get(target.slot) if not partner_hit else own.get(target.slot)
            switch = response and response.kind in {"switch", "replace"}
            if switch:
                preview = view.roster[target.side][response.destination]["submitted"]
                target_form = catalog.resolve("species", preview.get("species"))
            species = catalog.species.get(target_form, {})
            facts = view.member(target)["facts"]
            types = species.get("types", ()) if switch else tuple(identifier(t) for t in facts.get("current_types", species.get("types", ())))
            if not types:
                unsupported.add("target_type_unknown")
            effect = multiplier(catalog, type_id, types)
            if not switch:
                item, item_observed = current(view, target, "item", scenario) if not partner_hit else current(view, target, "item")
                ability, ability_observed = current(view, target, "ability", scenario) if not partner_hit else current(view, target, "ability")
                if type_id == "ground" and item == "airballoon":
                    effect = 0.
                    reason("air_balloon_ground_immunity", target, "item", item_observed, "Air Balloon blocks the Ground attack while the item is active.")
                if ability in IMMUNITY.get(type_id, ()):
                    effect = 0.
                    reason("ability_type_immunity", target, "ability", ability_observed, f"The {ability} ability blocks the modeled {type_id} attack.")
            if not partner_hit and move.get("priority", 0) > 0:
                for defender in view.slots[target.side]:
                    if not defender:
                        continue
                    defender_reply = opposing.get(defender.slot)
                    if defender_reply and defender_reply.kind == "switch":
                        continue
                    ability, observed = current(view, defender, "ability", scenario)
                    if ability in PRIORITY_BLOCK:
                        effect = 0.
                        reason("priority_block", defender, "ability", observed, f"The {ability} ability blocks the opposing priority attack in this reply.")
            if response and not switch and response.move in PROTECT and move.get("flags", {}).get("protect"):
                effect *= .16
                reasons.append(Interaction("protect_reply", "hypothesized_reply", (), False, "Protect can block this attack and changes the target comparison."))
            if move.get("target") in {"allAdjacent", "allAdjacentFoes"} and any(candidate.move == "wideguard" for candidate in opposing.values()) and not partner_hit:
                effect *= .16
                reasons.append(Interaction("wide_guard_reply", "hypothesized_reply", (), False, "Wide Guard can block the spread attack in this reply."))
            if view.member(command.actor)["facts"].get("fire_boost") and type_id == "fire":
                unsupported.add("flash_fire_mega_parity")
            if "substitute" in facts.get("boosts", {}) or facts.get("occupied"):
                unsupported.add("substitute_or_occupied_interaction")
            modifier = 1.2 if type_id in catalog.species.get(actor_form, {}).get("types", ()) else 1.
            spread = .75 if len(targets) > 1 else 1.
            score += (-.75 if partner_hit else 1.) * hit * power / 100 * effect * modifier * spread
            if command.move == "fakeout" and effect:
                score += .30 if view.member(command.actor)["facts"].get("fresh") else .08
    same_target = own_pair.commands[0].target == own_pair.commands[1].target
    if same_target and isinstance(own_pair.commands[0].target, ActorRef) and all(cmd.move and catalog.moves[cmd.move].get("category") != "Status" for cmd in own_pair.commands):
        score += .025
    return score, tuple(reasons), unsupported


def recommend_pair(catalog, view, actions, belief, models, budget=128):
    if not (actions.revision == belief.revision == view.revision):
        raise ValueError("Position changed since actions or beliefs were constructed")
    models = models or {}
    current = {"schema": 1, "position_revision": view.revision, "rules": view.rules, "catalog_revision": catalog.revision, "models": models.get("model_id"),
               "verified_commands": len(actions.verified), "conditional_commands": len(actions.conditional), "exclusions": actions.exclusions}
    if not actions.verified:
        result = {**current, "status": "abstain", "reason": "no_verified_command", "conditional": [{"id": pair.id, "requires": pair.prerequisites} for pair in actions.conditional[:8]]}
        return {**result, "decision_id": digest(encode(result))}
    if not belief.replies and view.request["kind"] == "turn":
        result = {**current, "status": "abstain", "reason": "no_supported_opponent_reply", "belief_gaps": belief.gaps, "alternatives": [pair.id for pair in actions.verified[:3]]}
        return {**result, "decision_id": digest(encode(result))}
    cap = budget.get("advice_replies", 128) if isinstance(budget, Mapping) else int(budget)
    if cap < 1:
        raise ValueError("Reply budget must be positive")
    scenarios = {row["id"]: row for row in belief.scenarios}
    grouped = reply_classes(catalog, view, belief, scenarios)
    replies = grouped[:cap]
    retained = sum(reply.mass for reply in replies)
    modelled = sum(reply.mass for reply in belief.replies)
    reply_mass = defaultdict(float)
    for reply in belief.replies:
        reply_mass[reply.pair.id] += reply.mass
    priors = softmax([dot(models.get("joint", ()), pair_features(catalog, pair)) for pair in actions.verified])
    ranked = []
    for pair, prior in zip(actions.verified, priors):
        if replies:
            branches = [(reply, *scenario_score(catalog, view, pair, reply.pair, scenarios[reply.scenario])) for reply in replies]
            expected = sum(reply.mass * score for reply, score, _, _ in branches) / retained
            worst = min(branch[1] for branch in branches)
            branch_gaps = set().union(*(branch[3] for branch in branches))
        else:
            score, reasons, branch_gaps = scenario_score(catalog, view, pair, None, {})
            expected, worst, branches = score, score, []
        ranked.append((.78 * expected + .22 * worst - (.2 if not pair.executable else 0.), expected, worst, pair, prior, branches, branch_gaps))
    ranked.sort(key=lambda row: (-row[0], row[3].id))
    first = ranked[0]
    alternative = ranked[1] if len(ranked) > 1 else None
    evidence = {}
    for index, row in enumerate(ranked):
        for _, _, reasons, _ in row[5]:
            for reason in reasons:
                if reason.observed or index < 2:
                    evidence[(reason.id, reason.observed, reason.supported_by)] = reason
    first_reply = None
    if alternative and replies:
        paired = [(left[1] - right[1], left[0]) for left, right in zip(first[5], alternative[5])]
        gap, decisive = min(paired, key=lambda row: row[0])
        first_reply = {"representative_command": decisive.pair.id, "scenario": decisive.scenario, "equivalent_replies_mass": decisive.mass, "recommendation_minus_alternative": gap}
    gaps = sorted(set(belief.gaps) | first[6] | (alternative[6] if alternative else set()) | (set(view.fields) & UNSUPPORTED_FIELDS))
    if retained < modelled - 1e-10:
        gaps.append("reply_budget_truncated")
    if view.unknown_events:
        gaps.append("unparsed_visible_events")
    rows = [{"id": row[3].id, "commands": row[3].commands, "heuristic_expected": row[1], "heuristic_adverse": row[2], "descriptive_prior": row[4], "executable": row[3].executable} for row in ranked[:3]]
    status = "verified_command" if len(ranked) == 1 and view.request["kind"] in {"wait", "pivot", "replace"} else "qualified"
    result = {**current, "status": status, "recommendation": rows[0], "alternatives": rows[1:],
              "likely_replies": [{"id": ident, "mass": mass} for ident, mass in sorted(reply_mass.items(), key=lambda item: (-item[1], item[0]))[:5]],
              "separating_reply": first_reply, "scored_reply_classes": len(replies), "total_reply_classes": len(grouped), "evaluated_mass": retained, "unscored_mass": max(0., 1 - retained), "effective_scenarios": belief.effective_scenarios,
              "evidence": tuple(evidence.values()), "uncertainty": gaps, "strategy_score": "provisional static heuristic; outcome support unavailable",
              "reason": "only_verified_command" if status == "verified_command" else "reply_weighted_type_and_support_comparison", "calibrated_action_value": None}
    return {**result, "decision_id": digest(encode(result))}
