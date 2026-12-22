"""Frozen-model scorecard. Public execution and fixture submission stay separate."""

from collections import Counter, defaultdict
import math

from .models import (comparison, dot, execution_metrics, logistic, mean,
                     outcome_metrics, partial_loss, policy_loss, softmax)
from .teams import choose_four


def fixture_metrics(model, rows):
    losses, uniform_losses, exact, exact3, compatible, groups = [], [], [], [], [], set()
    for row in rows:
        case = row.get("joint_training")
        if not case or not case["compatible"] or len(case["compatible"]) == len(case["features"]):
            continue
        probabilities = softmax([dot(model["joint"], vector) for vector in case["features"]])
        ranking = sorted(range(len(probabilities)), key=lambda idx: (-probabilities[idx], idx))
        actual = set(case["compatible"])
        losses.append(partial_loss(probabilities, actual))
        uniform_losses.append(partial_loss([1. / len(probabilities)] * len(probabilities), actual))
        compatible.append(bool(set(ranking[:3]) & actual))
        if len(actual) == 1:
            exact.append(ranking[0] in actual)
            exact3.append(bool(set(ranking[:3]) & actual))
        groups.add(row["group"])
    return {"groups": len(groups), "masked_labels": len(losses), "exact_labels": len(exact), "partial_log_loss": mean(losses), "uniform_partial_log_loss": mean(uniform_losses),
            "compatible_top3": mean(compatible), "exact_top1": mean(exact), "exact_top3": mean(exact3), "source": "authored synthetic decision vectors"}


def preview_metrics(catalog, model, rows):
    output = defaultdict(list)
    seen_sixes = {tuple(team) for team in model.get("preview_seen_sixes", ())}
    for row in rows:
        actual_leads, seen = set(row["leads"]), set(row["brought_visible"])
        for mode, prior in (("type_role", {}), ("training_lead_reserve_prior", {**model, "preview_prior_accepted": True})):
            info = choose_four(catalog, row["own"], row["opponent"], row["sheet_mode"], prior)
            leads = [set(value) for value in info["ranked_distinct_leads"]]
            selection = set(info["recommended"]["command"])
            output[mode].append({"group": row["group"], "unseen_six": tuple(sorted(row["own"])) not in seen_sixes, "lead_top1": actual_leads == leads[0], "lead_top3": actual_leads in leads,
                                 "compatible_four": seen <= selection, "exact_four": selection == seen if row["bring_four_observed"] else None})
    metrics = {}
    for mode, values in output.items():
        metrics[mode] = {"labels": len(values), "groups": len({value["group"] for value in values}),
                         "fully_revealed_four": sum(value["exact_four"] is not None for value in values),
                         "unseen_six_labels": sum(value["unseen_six"] for value in values), "unseen_six_lead_top3": mean([value["lead_top3"] for value in values if value["unseen_six"]]),
                         **{key: mean([value[key] for value in values if value[key] is not None]) for key in ("lead_top1", "lead_top3", "compatible_four", "exact_four")}}
    paired = comparison([(a["group"], float(b["lead_top3"]) - float(a["lead_top3"])) for a, b in zip(output["type_role"], output["training_lead_reserve_prior"])], model["config"])
    return {"comparators": metrics, "lead_top3_paired_benefit": paired, "interpretation": "Agreement of a recommendation heuristic with visible player choices. Opposing submission or counterfactual preview value is unobserved."}


def set_metrics(catalog, model, rows):
    training = defaultdict(list)
    for row in model.get("submitted_sets", ()):
        training[row["species"]].append(row)
    recall, ability, item, compatibility = [], [], [], []
    observed = [row["submitted_set"] for row in rows if "submitted_set" in row]
    for row in observed:
        species = catalog.species.get(row["species"], {})
        if not species:
            continue
        siblings = training[row["species"]]
        weights = Counter(move for entry in siblings for move in entry.get("moves") or ())
        ranked = sorted(species["moves"], key=lambda move: (-weights[move], move))[:4]
        if row.get("moves"):
            recall.append(len(set(ranked) & set(row["moves"])) / len(row["moves"]))
            compatibility.append(bool(siblings and any(set(entry.get("moves") or ()) == set(row["moves"]) and all(row.get(field) is None or row[field] == entry.get(field) for field in ("ability", "item")) for entry in siblings)))
        for field, candidates, losses in (("ability", set(species["ability_slots"].values()), ability), ("item", catalog.eligible_items | {""}, item)):
            label = row.get(field)
            if label not in candidates:
                continue
            counts = Counter(entry.get(field) for entry in siblings if entry.get(field) in candidates)
            losses.append(-math.log((counts[label] + 1 / len(candidates)) / (1 + sum(counts.values()))))
    return {"observed_submitted_sets": len(observed), "heldout_recall4": mean(recall), "move_labels": len(recall), "item_log_loss": mean(item), "item_labels": len(item),
            "ability_log_loss": mean(ability), "ability_labels": len(ability), "joint_compatibility": mean(compatibility), "joint_compatibility_definition": "Observed move set and visible labels occur in a retrieved training set."}


def scorecard(catalog, model, split, payload, split_manifest, *, include_preview=True):
    rows = payload["actions"]
    config = model["config"]
    incumbent = model["execution_mode"]
    temperature = model["temperature"]
    execution = {mode: execution_metrics(model["execution"], rows, mode, 1.) for mode in ("legal_uniform", "species_counts", "hierarchical_counts", "linear")}
    if "contextual" in model["execution"]:
        execution["contextual"] = execution_metrics(model["execution"], rows, "contextual", 1.)
    execution["selected_calibrated"] = execution_metrics(model["execution"], rows, incumbent, temperature)
    selected = policy_loss(model["execution"], rows, incumbent, temperature)
    baseline = policy_loss(model["execution"], rows, "species_counts")
    policy_benefit = comparison([(group, a - b) for (group, a), (_, b) in zip(baseline, selected)], config)
    outcomes = {mode: outcome_metrics(model, rows, mode) for mode in ("side_only", "symmetric_logistic")}
    value_rows = [row for row in rows if row.get("outcome") is not None and "values" in row]
    per_group = defaultdict(list)
    for row in value_rows:
        p = logistic(dot(model["outcome"], row["values"]) / model["outcome_temperature"])
        y = row["outcome"]
        per_group[row["group"]].append((.5-y)**2 - (p-y)**2)
    value_benefit = comparison([(group, mean(values)) for group, values in per_group.items()], config)
    slot_obs = [slot for row in rows for slot in row.get("slots", {}).values()]
    record_meta = split_manifest["splits"][split]
    uncertain = Counter(event["event"] for event in payload["unknown_events"])
    result = {"schema": 1, "rules": catalog.rules, "model_id": model["model_id"], "split": split, "split_sha256": record_meta["sha256"], "population": payload["population"],
              "groups": record_meta["groups"], "games": record_meta["games"], "events": record_meta.get("events", 0), "series": record_meta.get("series", 0), "decisions": len(rows), "sheet_mode": record_meta["sheets"],
              "seal": "independent_holdout" if split_manifest["sealed"] else "chronological_open_pilot" if payload["population"] != "synthetic_contract" else "inspectable_fixture_holdout",
              "action_execution": {"candidate_space": "static species learnset", "selected": incumbent, "temperature": temperature, "comparators": execution,
                                   "possible_voluntary_switches_unadjudicated": sum("possible_voluntary_switch" in slot["observation"] for slot in slot_obs),
                                   "executed_recipients_not_submissions": sum(slot["observation"].get("recipient") is not None for slot in slot_obs),
                                   "recorded_execution_outside_pool": sum(bool(slot["observation"].get("executed_move")) and not slot["label"] for slot in slot_obs),
                                   "slots": len(slot_obs), "observed_rate": execution["selected_calibrated"]["labels"] / len(slot_obs) if slot_obs else None,
                                   "phase_slices": {"opening": execution_metrics(model["execution"], [row for row in rows if row.get("turn", 0) <= 2], incumbent, temperature),
                                                    "later": execution_metrics(model["execution"], [row for row in rows if row.get("turn", 0) > 2], incumbent, temperature)},
                                   "paired_vs_species_counts": policy_benefit},
              "joint_submission": fixture_metrics(model, rows), "outcome": {"observational_expected_result": True, "selected": "symmetric_logistic" if model["outcome_accepted"] else "side_only", "comparators": outcomes, "paired_logistic_brier_benefit": value_benefit},
              "preview": preview_metrics(catalog, model, payload["preview"]) if include_preview and payload["preview"] else None,
              "sets": set_metrics(catalog, model, rows),
              "advice": {"blinded_expert_positions": 0, "expert_top1": None, "expert_top3": None, "paired_preference": None, "interactive_win_rate": None},
              "unmeasured": ["voluntary-switch precision/recall", "submitted targets", "forced-choice predictive calibration", "portfolio matchup calibration", "counterfactual action value", "blinded pair preference", "interactive win rate"],
              "unknown_event_occurrences": uncertain, "games_with_unknown_events": len({event["game"] for event in payload["unknown_events"]}),
              "split_overlap": {"train_test_players": split_manifest["train_test_player_overlap"], "train_test_identical_sixes": split_manifest["train_test_six_overlap"]}, "corpus_exclusions": split_manifest["rejected"], "source_sheet_modes": split_manifest["source_sheet_modes"],
              "experiments": model["experiments"], "learning_curves": model["learning_curves"], "outcome_development": model["outcome_development"],
              "verdicts": {"executed_move_prediction": "provisional" if slot_obs else "fixture_only", "submitted_pairs_and_targets": "inconclusive_for_lack_of_labels", "observed_outcome": "provisional" if value_rows else "inconclusive_for_lack_of_labels", "team_and_preview_strategy": "inconclusive_for_lack_of_independent_outcomes_and_experts", "saturation": "none_established"},
              "stopped_rungs": {"boosted_and_neural": "available pilot is an executed-move dataset, with no submitted pair support or independent event blocks", "older_regulation_transfer": "patch and visibility alignment for the pilot requires an independent annotation pass", "ensemble_and_expert_preferences": "no independently reviewed bank", "offline_policy_improvement": "no supported trajectory of submitted actions and no defensible logging policy"}}
    return result
