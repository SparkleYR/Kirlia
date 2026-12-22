"""CPU count/linear baselines and chronological selection/calibration."""

from collections import Counter, defaultdict
import itertools
import math
from random import Random

from .artifacts import SCHEMA, digest, encode
from .corpus import EXECUTION_FEATURES, VALUE_FEATURES


FLOOR = 1e-12
JOINT_FEATURES = ("status", "switch_or_replace", "priority", "spread", "same_target", "support_damage", "double_protect", "double_switch", "ally_target")
TEMPERATURES = (.65, .8, 1., 1.25, 1.6, 2.0)


def dot(weights, row):
    return sum(weight * value for weight, value in zip(weights, row))


def softmax(logits, temperature=1.):
    if not logits:
        return []
    ceiling = max(logits)
    weights = [math.exp((score - ceiling) / temperature) for score in logits]
    total = sum(weights)
    return [weight / total for weight in weights]


def partial_loss(probabilities, compatible):
    if not compatible:
        return None
    return -math.log(max(FLOOR, sum(probabilities[index] for index in compatible)))


def logistic(x):
    return 1. / (1. + math.exp(-max(-40., min(40., x))))


def binary_loss(y, probability):
    return -y * math.log(max(FLOOR, probability)) - (1 - y) * math.log(max(FLOOR, 1 - probability))


def contexts(slot, turn):
    return (slot["species"], "|".join((slot["species"], ",".join(slot["opponents"]), ",".join(slot["status"]), str(int(turn > 2)))))


def slots(rows):
    for row in rows:
        for slot in row.get("slots", {}).values():
            label = slot.get("label")
            if label and label in slot["candidates"]:
                yield row, slot, slot["candidates"].index(label)


def counts_for(rows):
    species, context, global_counts = defaultdict(Counter), defaultdict(Counter), Counter()
    for row, slot, index in slots(rows):
        species_id, key = contexts(slot, row["turn"])
        move = slot["candidates"][index]
        species[species_id][move] += 1
        context[key][move] += 1
        global_counts[move] += 1
    return {"species": dict(species), "context": dict(context), "global": global_counts}


def contextual_features(vector):
    status, spread, priority, power, stab, opening, low_hp, opponents, revealed = vector
    return [status, spread, priority, power, stab, revealed,
            status * opening, priority * opening, revealed * opening, priority * low_hp,
            status * low_hp, spread * opponents, revealed * low_hp, power * stab]


def execution_logits(model, row, slot, mode):
    candidates = slot["candidates"]
    if not candidates:
        return []
    if mode == "legal_uniform":
        return [0.] * len(candidates)
    species, context = contexts(slot, row["turn"])
    counts = model["counts"]
    local = counts["species"].get(species, {})
    observed = counts["context"].get(context, {})
    global_prior = [math.sqrt(1. + counts["global"].get(move, 0)) for move in candidates]
    norm = sum(global_prior)
    prior = [local.get(move, 0) + 8 * weight / norm for move, weight in zip(candidates, global_prior)]
    if mode == "species_counts":
        return [math.log(value) for value in prior]
    if mode == "contextual":
        return [math.log(weight) + dot(model["contextual"], contextual_features(features))
                for weight, features in zip(prior, slot["features"])]
    if mode == "linear":
        weights = model["linear"]
        return [math.log(prior_value) + dot(weights, features) for prior_value, features in zip(prior, slot["features"])]
    norm = sum(prior)
    return [math.log(observed.get(move, 0) + 12 * weight / norm) for move, weight in zip(candidates, prior)]


def fit_linear(examples, size, epochs, regularization=.02):
    """Fit candidate-conditional logits with an exact compatible-label gradient."""
    if not examples:
        return [0.] * size
    weights = [0.] * size
    for epoch in range(epochs):
        gradient = [-regularization * weight for weight in weights]
        scale = 1. / len(examples)
        for offset, features, compatible in examples:
            p = softmax([base + dot(weights, feature) for base, feature in zip(offset, features)])
            mass = max(FLOOR, sum(p[index] for index in compatible))
            for i, (probability, feature) in enumerate(zip(p, features)):
                delta = probability * ((1. / mass if i in compatible else 0.) - 1.) * scale
                for j, value in enumerate(feature):
                    gradient[j] += delta * value
        rate = .45 / math.sqrt(1. + epoch / 8)
        weights = [weight + rate * change for weight, change in zip(weights, gradient)]
    return weights


def fit_outcome(rows, epochs):
    data = [row for row in rows if row.get("outcome") is not None and "values" in row]
    sizes = Counter(row["group"] for row in data)
    weights = [0.] * len(VALUE_FEATURES)
    for epoch in range(epochs):
        gradient = [-.025 * weight for weight in weights]
        for row in data:
            feature, label = row["values"], row["outcome"]
            err = (label - logistic(dot(weights, feature))) / (sizes[row["group"]] * len(sizes))
            for i, value in enumerate(feature):
                gradient[i] += err * value
        weights = [weight + .35 * change for weight, change in zip(weights, gradient)]
    return weights, len(sizes)


def pair_features(catalog, pair):
    left, right = pair.commands
    moves = [catalog.moves.get(command.move, {}) for command in pair.commands]
    status = sum(move.get("category") == "Status" for move in moves)
    switching = sum(command.kind in {"switch", "replace"} for command in pair.commands)
    return [status, switching, sum(max(0, move.get("priority", 0)) for move in moves) / 4,
            sum(move.get("target") in {"allAdjacent", "allAdjacentFoes"} for move in moves),
            int(left.target is not None and left.target == right.target and hasattr(left.target, "slot")),
            int(status == 1 and all(moves)), int(left.move == right.move == "protect"), int(switching == 2),
            sum(hasattr(command.target, "side") and command.target.side == command.side and command.target != command.actor for command in pair.commands)]


def paired_interval(rows, replicates, seed, minimum):
    """Cluster paired differences by independent battle/series/event group."""
    clusters = defaultdict(list)
    for group, benefit in rows:
        clusters[group].append(benefit)
    cluster = [(sum(values), len(values)) for _, values in sorted(clusters.items())]
    weighted = sum(total for total, _ in cluster) / len(rows) if rows else None
    report = {"benefit": weighted, "groups": len(cluster), "observations": len(rows), "ci95": None}
    if len(cluster) < minimum or not replicates:
        return report
    rng = Random(seed)
    results = []
    for _ in range(replicates):
        draw = rng.choices(cluster, k=len(cluster))
        results.append(sum(total for total, _ in draw) / sum(count for _, count in draw))
    results.sort()
    report["ci95"] = [results[int((len(results) - 1) * quantile)] for quantile in (.025, .975)]
    return report


def comparison(rows, config):
    return paired_interval(rows, config["bootstrap_replicates"], config["seeds"][0], config["minimum_independent_groups"])


def policy_loss(model, rows, mode, temperature=1.):
    return [(row["group"], -math.log(max(FLOOR, softmax(execution_logits(model, row, slot, mode), temperature)[index]))) for row, slot, index in slots(rows)]


def paired_policy(model, rows, incumbent, challenger, config):
    baseline, candidate = policy_loss(model, rows, incumbent), policy_loss(model, rows, challenger)
    return comparison([(group, a - b) for (group, a), (_, b) in zip(baseline, candidate)], config)


def fit_policy(rows, epochs, contextual=False):
    model = {"counts": counts_for(rows)}
    examples = []
    for row, slot, index in slots(rows):
        examples.append((execution_logits(model, row, slot, "species_counts"), slot["features"], {index}))
    if not contextual or not examples:
        model["linear"] = fit_linear(examples, len(EXECUTION_FEATURES), epochs)
        return model
    from .training import fit_conditional

    model["linear"] = fit_conditional(examples, epochs)
    # A game's observed moves must not supply their own frequency offset.
    groups = sorted({row["group"] for row in rows})
    fold = {group: index % 5 for index, group in enumerate(groups)}
    examples = []
    for held in sorted(set(fold.values())):
        prior = {"counts": counts_for([row for row in rows if fold[row["group"]] != held])}
        for row, slot, index in slots(row for row in rows if fold[row["group"]] == held):
            offset = execution_logits(prior, row, slot, "species_counts")
            examples.append((offset, [contextual_features(x) for x in slot["features"]], {index}))
    model["contextual"] = fit_conditional(examples, epochs)
    return model


def fixture_joint(rows, epochs):
    examples = []
    for row in rows:
        target = row.get("joint_training")
        if not target or not target["compatible"] or len(target["compatible"]) == len(target["features"]):
            continue
        if any(len(vector) != len(JOINT_FEATURES) for vector in target["features"]):
            raise ValueError("Joint feature schema mismatch")
        examples.append(([0.] * len(target["features"]), target["features"], set(target["compatible"])))
    return fit_linear(examples, len(JOINT_FEATURES), epochs), len(examples)


def mean(values):
    return sum(values) / len(values) if values else None


def fit_models(train, development, calibration, config, *, catalog=None):
    if len({train["population"], development["population"], calibration["population"]}) != 1:
        raise ValueError("Cannot mix research populations during fitting")
    train_rows, dev_rows, cal_rows = (source["actions"] for source in (train, development, calibration))
    epochs = config["budget"]["linear_epochs"]
    contextual = config.get("contextual_execution", False)
    model = fit_policy(train_rows, epochs, contextual)
    challengers = ["species_counts", "hierarchical_counts", "linear"]
    if "contextual" in model:
        challengers.append("contextual")
    track = []
    incumbent = "legal_uniform"
    for challenger in challengers:
        paired = paired_policy(model, dev_rows, incumbent, challenger, config)
        base, proposed = (execution_metrics(model, dev_rows, mode, 1.) for mode in (incumbent, challenger))
        guard = all(proposed.get(key) is not None and base.get(key) is not None and proposed[key] + .02 >= base[key] for key in ("top3", "status_top3"))
        passed = bool(guard and paired["ci95"] and paired["ci95"][0] > 0 and paired["benefit"] >= config["margins"]["joint_nll"])
        track.append({"challenger": challenger, "incumbent": incumbent, "paired_development": paired, "secondary_guard_passed": guard, "promoted": passed})
        if passed:
            incumbent = challenger
    pools = sorted({row["group"] for row in train_rows})
    curves = []
    for fraction in (.25, .5, 1.):
        # Fixed nested training-group prefixes. All comparisons use the same development rows.
        chosen = set(pools[:math.ceil(len(pools) * fraction)])
        partial = model if fraction == 1. else fit_policy([row for row in train_rows if row["group"] in chosen], epochs, contextual)
        curves.append({"fraction": fraction, "groups": len(chosen), "development_nll": {mode: mean([loss for _, loss in policy_loss(partial, dev_rows, mode)]) for mode in challengers if mode != "contextual" or mode in partial}})
    losses = {temp: mean([loss for _, loss in policy_loss(model, cal_rows, incumbent, temp)]) for temp in TEMPERATURES}
    temperature = min(TEMPERATURES, key=lambda temp: (losses[temp], abs(temp - 1.))) if losses[1.] is not None else 1.
    outcome, outcome_groups = fit_outcome(train_rows, epochs)
    value_support = [row for row in dev_rows if row.get("outcome") is not None and "values" in row]
    by_game = defaultdict(list)
    for row in value_support:
        by_game[row["group"]].append((.5 - row["outcome"]) ** 2 - (logistic(dot(outcome, row["values"])) - row["outcome"]) ** 2)
    outcome_pair = comparison([(group, mean(values)) for group, values in by_game.items()], config)
    value_accepted = bool(outcome_pair["ci95"] and outcome_pair["ci95"][0] > 0 and outcome_pair["benefit"] >= config["margins"]["brier"])
    calibration_rows = [row for row in cal_rows if row.get("outcome") is not None and "values" in row]
    sizes = Counter(row["group"] for row in calibration_rows)
    value_temperature = min(TEMPERATURES, key=lambda temp: sum(binary_loss(row["outcome"], logistic(dot(outcome, row["values"]) / temp)) / sizes[row["group"]] for row in calibration_rows)) if value_accepted and calibration_rows else 1.
    joint, joint_rows = fixture_joint(train_rows, epochs)
    sets = [row["submitted_set"] for row in train_rows if "submitted_set" in row]
    seen_sixes = sorted({tuple(sorted(row["own"])) for row in train["preview"]})
    lead_counts = Counter(form for row in train["preview"] for form in row["leads"])
    brought_counts = Counter(form for row in train["preview"] for form in row["brought_visible"])
    teammates = Counter("|".join(pair) for row in train["preview"] for pair in itertools.combinations(sorted(row["own"]), 2))
    result = {"schema": SCHEMA, "feature_schema": {"execution": EXECUTION_FEATURES, "outcome": VALUE_FEATURES, "joint": JOINT_FEATURES}, "population": train["population"], "execution": model, "execution_mode": incumbent, "temperature": temperature, "temperature_trials": {str(key): value for key, value in losses.items()},
              "outcome": outcome, "outcome_groups": outcome_groups, "outcome_accepted": value_accepted, "outcome_temperature": value_temperature, "outcome_development": outcome_pair,
              "joint": joint, "joint_train_rows": joint_rows, "submitted_sets": sets, "preview_leads": lead_counts, "preview_brought": brought_counts, "teammates": teammates, "preview_seen_sixes": seen_sixes,
              "experiments": track, "learning_curves": curves, "config": config}
    result["preview_prior_accepted"] = False
    if catalog is not None and development["preview"]:
        from .evaluate import preview_metrics
        preview = preview_metrics(catalog, result, development["preview"])
        gain = preview["lead_top3_paired_benefit"]
        result["preview_development"] = gain
        result["preview_prior_accepted"] = bool(gain["ci95"] and gain["ci95"][0] > 0 and gain["benefit"] >= config["margins"]["preview_recall"])
    return {**result, "model_id": digest(encode(result))}


def reliability(observations):
    bins = [[] for _ in range(10)]
    for predicted, observed in observations:
        bins[min(9, int(predicted * 10))].append((predicted, observed))
    return [{"lo": i / 10, "hi": (i + 1) / 10, "count": len(bucket), "confidence": mean([a for a, _ in bucket]), "observed": mean([b for _, b in bucket])} for i, bucket in enumerate(bins)]


def execution_metrics(model, rows, mode, temperature):
    evaluations = []
    for row, slot, index in slots(rows):
        probabilities = softmax(execution_logits(model, row, slot, mode), temperature)
        ranking = sorted(range(len(probabilities)), key=lambda i: (-probabilities[i], slot["candidates"][i]))
        evaluations.append({"log_loss": -math.log(max(FLOOR, probabilities[index])), "top1": ranking[0] == index, "top3": index in ranking[:3], "confidence": probabilities[ranking[0]], "species": slot["species"], "status": bool(slot["features"][index][0]), "turn": row["turn"]})
    per_species = defaultdict(list)
    for entry in evaluations:
        per_species[entry["species"]].append(entry)
    status = [row for row in evaluations if row["status"]]
    damaging = [row for row in evaluations if not row["status"]]
    return {"labels": len(evaluations), "log_loss": mean([row["log_loss"] for row in evaluations]), "top1": mean([row["top1"] for row in evaluations]), "top3": mean([row["top3"] for row in evaluations]), "status_labels": len(status), "status_top3": mean([row["top3"] for row in status]), "damage_labels": len(damaging), "damage_top3": mean([row["top3"] for row in damaging]), "macro_species_top3": mean([mean([row["top3"] for row in group]) for group in per_species.values()]), "reliability": reliability([(row["confidence"], row["top1"]) for row in evaluations])}


def outcome_metrics(model, rows, mode):
    groups = Counter(row["group"] for row in rows if row.get("outcome") is not None and "values" in row)
    values = []
    for row in rows:
        if row["group"] not in groups or row.get("outcome") is None or "values" not in row:
            continue
        p = logistic(dot(model["outcome"], row["values"]) / model["outcome_temperature"]) if mode == "symmetric_logistic" else .5
        values.append((row, p, row["outcome"], 1. / groups[row["group"]]))

    def metrics(entries):
        weight = sum(item[3] for item in entries)
        return {"labels": len(entries), "groups": len({row["group"] for row, *_ in entries}), "brier": sum(w * (p-y)**2 for _, p, y, w in entries) / weight if weight else None, "log_loss": sum(w * binary_loss(y, p) for _, p, y, w in entries) / weight if weight else None, "reliability": reliability([(p, y) for _, p, y, _ in entries])}

    return {"overall": metrics(values), "early": metrics([item for item in values if item[0]["turn"] <= 2]), "late": metrics([item for item in values if item[0]["turn"] >= 6])}
