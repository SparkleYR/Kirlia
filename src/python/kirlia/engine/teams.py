"""Bounded legal team search and full ordered bring-four comparison."""

from collections import Counter
from collections.abc import Mapping
from itertools import permutations
import math

from .catalog import identifier, validate_set, validate_team


SUPPORT = {
    "protect": "guard", "detect": "guard", "wideguard": "guard", "quickguard": "guard",
    "tailwind": "speed", "trickroom": "speed", "icywind": "speed", "electroweb": "speed", "thunderwave": "speed",
    "fakeout": "disrupt", "taunt": "disrupt", "encore": "disrupt", "haze": "disrupt", "willowisp": "disrupt",
    "followme": "redirect", "ragepowder": "redirect", "helpinghand": "support", "spore": "disrupt",
    "uturn": "pivot", "voltswitch": "pivot", "flipturn": "pivot", "partingshot": "pivot",
    "psychup": "setup", "swordsdance": "setup", "calmmind": "setup", "nastyplot": "setup", "dragondance": "setup",
}


def multiplier(catalog, attack, defending):
    relation = {0: 1., 1: 2., 2: .5, 3: 0.}
    return math.prod(relation.get(catalog.data["types"].get(kind, {}).get("damageTaken", {}).get(attack.title(), 0), 1.) for kind in defending)


def move_preference(catalog, form, move):
    row, species = catalog.moves[move], catalog.species[form]
    if row.get("category") == "Status":
        return {"guard": 1.1, "speed": .91, "redirect": .9, "disrupt": .78, "support": .7, "setup": .63}.get(SUPPORT.get(move), .12)
    accuracy = row.get("accuracy", 100)
    power = row.get("basePower", 0) or 40
    attack = species["stats"].get("atk" if row["category"] == "Physical" else "spa", 80)
    return power / 100 * (1. if accuracy is True else accuracy / 100) * (1.22 if identifier(row.get("type")) in species["types"] else 1.) * (.6 + attack / 200) + min(.2, .1 * max(0, row.get("priority", 0)))


def set_candidates(catalog, form, model=None, limit=8, required=None):
    species = catalog.species.get(form)
    if not species or not species["registration"] or not species["moves"] or limit < 1:
        return []
    required = required or {}
    must = sorted({catalog.resolve("moves", move) for move in required.get("moves", ())})
    if len(must) > 4 or any(move not in species["moves"] for move in must):
        return []
    fixed = required.get("moves_complete", False)
    abilities = list(dict.fromkeys(species["ability_slots"].values()))
    if required.get("ability") is not None:
        abilities = [catalog.resolve("abilities", required["ability"])]
    if "item" in required and required["item"] is not None:
        items = [catalog.resolve("items", required["item"])]
    else:
        special = {item for row in catalog.species.values() if row["attainable"] and form in row.get("activation_from", ()) and "Mega" in row["name"] for item in row["required_items"]}
        items = list(dict.fromkeys([*species["required_items"], *sorted(special), "sitrusberry", "", "focussash", "lifeorb", "leftovers", "mentalherb"]))
    ordered = sorted(species["moves"], key=lambda move: (-move_preference(catalog, form, move), move))
    damaging = [move for move in ordered if catalog.moves[move].get("category") != "Status"]
    support = [move for move in ordered if move in SUPPORT and catalog.moves[move].get("category") == "Status"]
    unusual = [move for move in sorted(species["moves"]) if move not in ordered[:8] and move not in must]

    def fill(seed):
        return tuple(sorted(dict.fromkeys(must + list(seed) + ordered[:7]))) if fixed else tuple(sorted(list(dict.fromkeys(must + list(seed) + ordered[:7]))[:4]))

    variants = [fill(damaging[:2] + support[:2]), fill(ordered[:4]), fill(support[:3] + damaging[:1])]
    if fixed:
        variants = [tuple(must)]
    elif unusual:
        variants += [fill([move] + damaging[:2] + support[:1]) for move in unusual[:min(limit, 8)]]
    stats = species["stats"]
    offense = "spa" if stats.get("spa", 0) > stats.get("atk", 0) else "atk"
    spreads = [("modest" if offense == "spa" else "adamant", {offense: 32, "hp": 32, "spe": 2}), ("timid" if offense == "spa" else "jolly", {offense: 32, "spe": 32, "hp": 2}), ("hardy", {"hp": 32, "def": 17, "spd": 17})]
    result, seen = [], set()

    def include(entry):
        if any(entry.get(key) != required[key] for key in ("nature", "points") if key in required):
            return
        if any(entry.get(key) != required[key] for key in ("level",) if key in required):
            return
        fingerprint = (entry["ability"], entry["item"], tuple(sorted(entry["moves"])), entry["nature"], tuple(sorted(entry["points"].items())))
        if fingerprint not in seen and validate_set(catalog, entry).status == "legal":
            seen.add(fingerprint)
            result.append(entry)

    for row in (model or {}).get("submitted_sets", ()):
        if not isinstance(row.get("points"), Mapping) or row.get("moves") is None or row.get("nature") is None:
            continue
        if row.get("species") == form and row.get("ability") in abilities and row.get("item") in items and set(row.get("moves", ())) >= set(must) and (not fixed or set(row["moves"]) == set(must)):
            include(row)
    # Public sheets lack SP. Keep the observed combination together and
    # identify the generated spread separately from submitted information.
    for ability, item, nature, *moves in (model or {}).get("field_sets", {}).get(form, ()):
        if len(result) >= limit:
            break
        if ability not in abilities or ("item" in required and required["item"] is not None and item not in items):
            continue
        if not set(must).issubset(moves) or (fixed and set(moves) != set(must)):
            continue
        categories = Counter(catalog.moves[m]["category"] for m in moves if m in catalog.moves)
        attack = ("spa" if categories["Special"] > categories["Physical"] else
                  "atk" if categories["Physical"] > categories["Special"] else offense)
        if nature in ("timid", "jolly", "hasty", "naive"):
            points = {attack: 32, "spe": 32, "hp": 2}
        elif nature in ("calm", "careful", "sassy", "gentle", "bold", "impish", "relaxed", "lax") or not (categories["Special"] + categories["Physical"]):
            points = {"hp": 32, "def": 17, "spd": 17}
        else:
            points = {"hp": 32, attack: 32, "spd": 2}
        include({"species": form, "ability": ability, "item": item, "moves": tuple(moves),
                 "nature": nature, "points": required.get("points", points), "level": 50,
                 "source": "public_sheet", "points_source": "constraint" if "points" in required else "hypothesis"})
    max_attempts = max(len(items), len(abilities), len(variants), len(spreads)) * 3
    for index in range(max_attempts):
        if len(result) >= limit:
            break
        if not items or not abilities:
            break
        nature, points = spreads[index % len(spreads)]
        include({"species": form, "ability": abilities[index % len(abilities)], "item": items[index % len(items)],
                 "moves": variants[index % len(variants)], "nature": required.get("nature", nature), "points": required.get("points", points), "level": required.get("level", 50)})
    return result[:limit]


def roster_forms(catalog, rows, *, partial=False):
    result = [catalog.resolve("species", row.get("species") if isinstance(row, Mapping) else row) for row in rows]
    if len(result) not in (range(4, 7) if partial else (6,)) or len({catalog.species.get(key, {}).get("base", key) for key in result}) != len(result):
        raise ValueError("Expected six distinct registration species")
    if any(key not in catalog.species or not catalog.species[key]["registration"] for key in result):
        raise ValueError("Unverified registration species in preview")
    return result


def type_pressure(catalog, own, foe):
    source, target = catalog.species[own], catalog.species[foe]
    return max(multiplier(catalog, kind, target["types"]) for kind in source["types"])


def sheet_pressure(catalog, own, foe, moves):
    if not moves:
        return type_pressure(catalog, own, foe)
    types = catalog.species[foe]["types"]
    values = [multiplier(catalog, identifier(catalog.moves[key]["type"]), types) for key in moves if key in catalog.moves and catalog.moves[key].get("category") != "Status"]
    return max(values, default=.65)


def choose_four(catalog, own_six, opponent_preview, sheet_mode, models=None, *, limit=5, partial_preview=False):
    own = roster_forms(catalog, own_six)
    foe = roster_forms(catalog, opponent_preview, partial=partial_preview)
    if sheet_mode not in {"closed", "open", "public_unknown"}:
        raise ValueError("Unknown preview sheet policy")
    own_moves = [tuple(catalog.resolve("moves", move) for move in row.get("moves") or ()) if isinstance(row, Mapping) else () for row in own_six]
    foe_moves = [tuple(catalog.resolve("moves", move) for move in row.get("moves") or ()) if sheet_mode == "open" and isinstance(row, Mapping) else () for row in opponent_preview]
    own_to_foe = [[sheet_pressure(catalog, member, opposing, moves) for opposing in foe] for member, moves in zip(own, own_moves)]
    foe_to_own = [[sheet_pressure(catalog, opposing, member, moves) for member in own] for opposing, moves in zip(foe, foe_moves)]
    own_speed = [catalog.species[key]["stats"]["spe"] for key in own]
    foe_speed = [catalog.species[key]["stats"]["spe"] for key in foe]
    all_commands = list(permutations(range(6), 4))
    replies = list(permutations(range(len(foe)), 4))
    pairs = list(permutations(range(6), 2))
    lead_scores = {(a, b): .24 * sum(max(own_to_foe[i][j] for i in a) for j in b) - .24 * sum(max(foe_to_own[j][i] for j in b) for i in a)
                   + .001 * (max(own_speed[i] for i in a) - max(foe_speed[j] for j in b))
                   for a in pairs for b in permutations(range(len(foe)), 2)}
    all_fours = sorted({tuple(sorted(order)) for order in all_commands})
    coverage = {(a, b): .085 * sum(max(own_to_foe[i][j] for i in a) for j in b) - .085 * sum(max(foe_to_own[j][i] for j in b) for i in a)
                for a in all_fours for b in {tuple(sorted(order)) for order in replies}}
    model = models if models and models.get("preview_prior_accepted") else {}
    lead_counts = model.get("preview_leads", {})
    reserve_counts = model.get("preview_brought", {})
    weights = [1. + sum(lead_counts.get(foe[i], 0) for i in order[:2]) ** .5 + .35 * sum(reserve_counts.get(foe[i], 0) for i in order[2:]) ** .5 for order in replies]
    weight_total = sum(weights)
    opposing = [(order, order[:2], tuple(sorted(order)), weight / weight_total) for order, weight in zip(replies, weights)]
    rankings = []
    for choice in all_commands:
        four = tuple(sorted(choice))
        lead = choice[:2]
        roles = {SUPPORT[move] for i in lead for move in own_moves[i] if move in SUPPORT}
        role_score = .045 * len(roles)
        scores = [(lead_scores[lead, opposing_leads] + coverage[four, opposing_four] + role_score, reply, weight) for reply, opposing_leads, opposing_four, weight in opposing]
        expected = sum(score * p for score, _, p in scores)
        worst, reply, _ = min(scores)
        rankings.append({"command": [own[i] for i in choice], "slots": list(choice), "lead": [own[i] for i in choice[:2]], "reserve": [own[i] for i in choice[2:]],
                         "expected_score": expected, "worst_score": worst, "adverse_four": [foe[i] for i in reply]})
    rankings.sort(key=lambda row: (-row["expected_score"], -row["worst_score"], row["command"]))
    distinct = []
    distinct_leads = []
    seen, seen_leads = set(), set()
    for row in rankings:
        # Report the first several strategically different choices alongside enumeration counts.
        key = (frozenset(row["lead"]), frozenset(row["reserve"]))
        if key not in seen and len(distinct) < limit:
            distinct.append(row)
            seen.add(key)
        if key[0] not in seen_leads and len(distinct_leads) < 3:
            distinct_leads.append(row["lead"])
            seen_leads.add(key[0])
        if len(distinct) >= limit and len(distinct_leads) >= 3:
            break
    return {"status": "provisional", "coverage": {"own": len(rankings), "opponent": len(opposing), "paired": len(rankings) * len(opposing)},
            "recommended": rankings[0], "alternatives": distinct, "ranked_distinct_leads": distinct_leads, "large_margin": rankings[0]["expected_score"] - distinct[1]["expected_score"] if len(distinct) > 1 else None,
            "sensitivity": {"best_under_worst_reply": max(rankings, key=lambda row: row["worst_score"])["command"]}, "score_kind": "type, visible move coverage, support, and base-speed heuristic"}


def propose_sixes(catalog, field, constraints=None, budget=256, *, models=None):
    constraints = constraints or {}
    width = budget.get("team_beam", 24) if isinstance(budget, Mapping) else 24
    count_limit = budget.get("team_candidates", 256) if isinstance(budget, Mapping) else int(budget)
    if min(width, count_limit) < 1:
        raise ValueError("Team budget must be positive")
    fields = field["archetypes"]
    if not fields or any(not math.isfinite(row["weight"]) or row["weight"] <= 0 for row in fields):
        raise ValueError("Field needs finite positive weights")
    types = [roster_forms(catalog, row["species"]) for row in fields]
    weights = [row["weight"] / sum(row["weight"] for row in fields) for row in fields]
    raw_pool = constraints.get("species", [key for key, row in catalog.species.items() if row["registration"]])
    pool = sorted({catalog.resolve("species", key) for key in raw_pool})
    sets = {form: set_candidates(catalog, form, models, limit=4) for form in pool}
    edges = {form: [sum(type_pressure(catalog, form, foe) - .45 * type_pressure(catalog, foe, form) for foe in archetype) / 6 for archetype in types] for form in pool if sets[form]}
    offensive_types = sorted({kind for archetype in types for form in archetype for kind in catalog.species[form]["types"]})
    field_types = [Counter(kind for form in archetype for kind in catalog.species[form]["types"]) for archetype in types]
    type_edges = {form: {kind: multiplier(catalog, kind, catalog.species[form]["types"]) for kind in offensive_types} for form in edges}
    usable = sorted(edges, key=lambda form: (-sum(weight * value for weight, value in zip(weights, edges[form])), form))
    if len({catalog.species[form]["base"] for form in usable}) < 6:
        return {"status": "unresolved", "reason": "fewer_than_six_legal_bases", "generated_sets": sum(map(len, sets.values())), "teams": []}

    # Allocate some beam slots to uncommon seeds and keep those search families independent.
    seeds = usable[:max(1, width // 2)] + sorted(usable, key=lambda form: (len(catalog.species[form]["moves"]), form))[:max(1, width // 4)]
    seeds = list(dict.fromkeys(seeds))
    feature_counts = Counter()
    if models:
        feature_counts.update(models.get("teammates", {}))

    def evaluate(team):
        forms = [member["species"] for member in team]
        defending = {kind: [type_edges[form][kind] for form in forms] for kind in offensive_types}
        matchups = []
        for index, type_counts in enumerate(field_types):
            exposed = sum(count * max(0, sum(value > 1 for value in defending[kind]) - len(forms) / 3) for kind, count in type_counts.items()) / sum(type_counts.values())
            answers = sum(count * min(2, sum(value < 1 for value in defending[kind])) for kind, count in type_counts.items()) / sum(type_counts.values())
            matchup = sum(edges[form][index] for form in forms) / len(forms)
            matchups.append(matchup - .19 * exposed + .065 * answers)
        roles = {SUPPORT[move] for member in team for move in member["moves"] if move in SUPPORT}
        defensive = Counter(kind for form in forms for kind in catalog.species[form]["types"])
        association = sum(math.log1p(feature_counts.get("|".join(sorted((a, b))), 0)) for i, a in enumerate(forms) for b in forms[i+1:])
        expected = sum(weight * score for weight, score in zip(weights, matchups))
        return expected + .022 * len(roles) + .009 * len(defensive) + .003 * association, matchups

    proposals, scored, pruned, enumerated = {}, 0, 0, 0
    search_limit = min(len(usable), max(24, width * 2))
    beam = [(sets[form][0],) for form in seeds]
    for size in range(2, 7):
        next_teams = {}
        for partial in beam:
            bases = {catalog.species[member["species"]]["base"] for member in partial}
            held = {member["item"] for member in partial if member["item"]}
            for form in usable[:search_limit]:
                if catalog.species[form]["base"] in bases:
                    pruned += 1
                    continue
                for member in sets[form]:
                    if member["item"] and member["item"] in held:
                        pruned += 1
                        continue
                    team = tuple(sorted(partial + (member,), key=lambda item: item["species"]))
                    key = tuple((entry["species"], entry["ability"], entry["item"], tuple(entry["moves"]), entry["nature"]) for entry in team)
                    if key not in next_teams:
                        enumerated += 1
                        next_teams[key] = (evaluate(team)[0], team)
        ranked = sorted(next_teams.values(), key=lambda row: -row[0])
        if size == 6:
            for score, team in ranked[:count_limit]:
                scored += 1
                if validate_team(catalog, team).status == "legal":
                    proposals.setdefault(tuple(member["species"] for member in team), (score, team))
            break
        beam, lineages = [], Counter()
        for score, team in ranked:
            family = tuple(sorted(member["species"] for member in team))
            if lineages[family] < 2:
                beam.append(team)
                lineages[family] += 1
            if len(beam) == width:
                break
        pruned += len(ranked) - len(beam)
    if not proposals:
        return {"status": "unresolved", "reason": "budget_found_no_legal_six", "teams": [], "candidates": enumerated}
    candidates = [(score, team, evaluate(team)[1]) for score, team in proposals.values()]
    best = [max(row[2][i] for row in candidates) for i in range(len(types))]
    candidates.sort(key=lambda row: (-row[0], -min(row[2])))
    portfolio = []
    worst_choice = max(candidates, key=lambda row: min(row[2]))
    display = [candidates[0], worst_choice, *candidates]
    used = set()
    for score, team, matchups in display:
        roster = tuple(member["species"] for member in team)
        if roster in used or (len(portfolio) > 1 and any(len(set(roster) & set(entry["species"])) >= 5 for entry in portfolio)):
            continue
        used.add(roster)
        liabilities = sorted(kind for kind in offensive_types if sum(type_edges[form][kind] > 1 for form in roster) >= 3)
        portfolio.append({"species": roster, "team": team, "expected_score": sum(w * score for w, score in zip(weights, matchups)),
                          "ranking_score": score, "worst_score": min(matchups), "max_regret": max(a - b for a, b in zip(best, matchups)), "three_or_more_weak_to": liabilities,
                          "matchups": [{"name": row["name"], "weight": weight, "score": value, "evidence": "static coverage heuristic", "outcomes": 0} for row, weight, value in zip(fields, weights, matchups)]})
        if len(portfolio) == 5:
            break
    switches = []
    if len(portfolio) > 1:
        first, second = portfolio[:2]
        base_diff = first["ranking_score"] - second["ranking_score"]
        for weight, a, b, archetype in zip(weights, first["matchups"], second["matchups"], fields):
            focused = base_diff + (a["score"] - b["score"] - first["expected_score"] + second["expected_score"])
            if focused < 0.:
                shifted = base_diff / (base_diff - focused)
                switches.append({"archetype": archetype["name"], "weight_from": weight, "weight_switch_at": weight + shifted * (1 - weight)})
    return {"status": "provisional", "score_kind": "coverage/role heuristic, uncalibrated", "catalog_revision": catalog.revision,
            "generated_sets": sum(map(len, sets.values())), "species_scanned": len(pool), "species_with_legal_sets": len(usable),
            "species_in_main_beam": search_limit, "pruned": pruned, "candidates": enumerated, "complete_evaluated": scored, "teams": portfolio,
            "field_weight_reversals": sorted(switches, key=lambda value: value["weight_switch_at"] - value["weight_from"])}
