"""Matchup-conditioned scouting for sixes, lead pairs and reserves."""
from itertools import combinations
from statistics import fmean

from .player import key

IMMUNITIES = {"levitate": "Ground", "flashfire": "Fire", "waterabsorb": "Water",
              "stormdrain": "Water", "voltabsorb": "Electric", "lightningrod": "Electric",
              "sapsipper": "Grass"}
CONVERSIONS = {"pixilate":"Fairy", "aerilate":"Flying", "refrigerate":"Ice", "galvanize":"Electric"}


def scouting_field(library, size=4):
    """Select recurring sixes with different cores, then assign submissions by overlap."""
    rosters = {}
    for entry in library.get("teams", []):
        roster = tuple(sorted(row["species"] for row in entry["team"]))
        if len(set(roster)) != 6:
            continue
        if roster not in rosters:
            rosters[roster] = {"team": entry["team"], "count": 0, "template_count": 0}
        group = rosters[roster]
        group["count"] += entry["submissions"]
        if entry["submissions"] > group["template_count"]:
            group.update(team=entry["team"], template_count=entry["submissions"])
    members = {r: set(r) for r in rosters}
    selected = []
    while len(selected) < min(size, len(rosters)):
        def priority(r):
            distance = min((len(members[r] - members[s]) for s in selected), default=6)
            return rosters[r]["count"] * distance, rosters[r]["count"], r
        selected.append(max((r for r in rosters if r not in selected), key=priority))
    weights = dict.fromkeys(selected, 0)
    for roster, row in rosters.items():
        nearest = max(selected, key=lambda s: len(members[s] & members[roster]))
        weights[nearest] += row["count"]
    return [{"team": rosters[s]["team"], "weight": weights[s]} for s in selected]


class MatchupEngine:
    def __init__(self, catalog, meta):
        self.data = catalog
        self.meta = meta

    def opponent(self, names):
        if not isinstance(names, list) or len(names) != 6 or not all(isinstance(n, str) for n in names):
            raise ValueError("Enter six opponent species")
        roster = [key(n) for n in names]
        catalog = self.data["species"]
        if any(mon not in catalog or not catalog[mon]["format_legal"] or catalog[mon].get("isMega") for mon in roster):
            raise ValueError("Select eligible base or regional forms for the opposing six")
        if len({key(catalog[mon].get("baseSpecies") or mon) for mon in roster}) != 6:
            raise ValueError("Select six distinct opponent species")
        return [{"species": mon} for mon in roster]

    def _set(self, row, infer):
        mon = self.data["species"][row["species"]]
        moves = list(row.get("moves") or ())
        if infer:
            for move, _ in self.meta.ranked(row["species"], "moves", 0.03):
                if len(moves) >= 4:
                    break
                if move not in moves and move in mon["learnset"]:
                    moves.append(move)
        return mon, [self.data["moves"][m] for m in moves if m in self.data["moves"]], row

    def _pressure(self, actor, defender):
        mon, moves, own = actor
        enemy, _, foe = defender
        attacks = [(m["type"], m.get("basePower") or 50, m["category"], m["id"]) for m in moves if m["category"] != "Status"]
        # For a wholly unknown set, native typing gives a coarse coverage proxy.
        if not moves:
            category = "Physical" if mon["baseStats"]["atk"] >= mon["baseStats"]["spa"] else "Special"
            attacks = [(t, 60, category, "") for t in mon["types"]]
        best = 0
        for attack, power, category, move in attacks:
            ability = own.get("ability")
            if move and attack == "Normal" and ability in CONVERSIONS:
                attack, power = CONVERSIONS[ability], power * 1.2
            if ability == "liquidvoice" and self.data["moves"].get(move, {}).get("flags", {}).get("sound"):
                attack = "Water"
            if ability != "moldbreaker" and IMMUNITIES.get(foe.get("ability")) == attack:
                continue
            factor = 1.5 if attack in mon["types"] else 1
            for t in enemy["types"]:
                code = self.data["type_chart"][key(t)]["damage_taken"].get(attack, 0)
                factor *= (1, 2, .5, 0)[code]
            stat, defense = ("atk", "def") if category == "Physical" else ("spa", "spd")
            if move == "bodypress":
                stat = "def"
            if own.get("item") == "lifeorb":
                factor *= 1.3
            if (own.get("item"), stat) in (("choiceband","atk"), ("choicespecs","spa")):
                factor *= 1.5
            ratio = (40 + mon["baseStats"][stat]) / (40 + enemy["baseStats"][defense])
            best = max(best, min(5, factor * power / 90 * ratio))
        return best

    @staticmethod
    def _support(pair, targets):
        moves = [{m["id"] for m in row[1]} for row in pair]
        speeds = [r[0]["baseStats"]["spe"] * (1.5 if r[2].get("item") == "choicescarf" else 1)
                  for r in (*pair, *targets)]
        blocked = any(r[2].get("ability") in {"armortail","queenlymajesty","dazzling"} for r in targets)
        susceptible = any("Ghost" not in r[0]["types"] and r[2].get("ability") != "innerfocus" for r in targets)
        ally_setup = {"tailwind","trickroom","swordsdance","calmmind","dragondance"}
        score = 0
        for i, options in enumerate(moves):
            cover = bool(options & {"followme","ragepowder"} or ("fakeout" in options and susceptible and not blocked))
            if cover:
                score += .14 + .24 * bool(moves[1-i] & ally_setup)
            if speeds[1-i] < max(speeds[2:]) and options & {"tailwind","icywind","electroweb","trickroom"}:
                score += .22
        return score

    def preview(self, team, opponents):
        """Compare 90 lead/back splits against all 15 opposing lead pairs."""
        if any(len(rows) != 6 or len({r["species"] for r in rows}) != 6 for rows in (team, opponents)):
            raise ValueError("Preview needs two complete sixes")
        own = [self._set(r, False) for r in team]
        foe = [self._set(r, True) for r in opponents]
        outgoing = [[self._pressure(a, b) for b in foe] for a in own]
        incoming = [[self._pressure(b, a) for b in foe] for a in own]
        pairs = list(combinations(range(6), 2))
        answers = []
        for lead in pairs:
            a, b = lead
            opening = []
            for x, y in pairs:
                allies, foes = (own[a], own[b]), (foe[x], foe[y])
                synergy = self._support(allies, foes) - self._support(foes, allies)
                attack = max(outgoing[a][x]+outgoing[b][y], outgoing[a][y]+outgoing[b][x],
                             outgoing[a][x]+outgoing[b][x], outgoing[a][y]+outgoing[b][y])
                danger = max(incoming[a][x]+incoming[b][y], incoming[a][y]+incoming[b][x],
                             incoming[a][x]+incoming[a][y], incoming[b][x]+incoming[b][y])
                opening.append((attack - danger) / 2 + synergy)
            for back in combinations([i for i in range(6) if i not in lead], 2):
                four = lead + back
                coverage = fmean(max(outgoing[i][j] for i in four) for j in range(6))
                values = []
                for k, (x, y) in enumerate(pairs):
                    exposure = min(max(incoming[i][x], incoming[i][y]) for i in back)
                    values.append(opening[k] + .45 * coverage - .35 * exposure)
                worst = min(range(len(values)), key=values.__getitem__)
                scores = sorted(values)
                score = .5 * fmean(scores) + .5 * fmean(scores[:4])
                answers.append({"lead": [team[i]["species"] for i in lead],
                                "back": [team[i]["species"] for i in back],
                                "danger_lead": [opponents[j]["species"] for j in pairs[worst]],
                                "score": round(score, 4)})
        answers.sort(key=lambda row: -row["score"])
        first = answers[0]
        return [first, next(row for row in answers if row["lead"] != first["lead"])]


def rank_compositions(plans, field, engine):
    """Minimize relative regret across scouting opponents within the feasible pool."""
    if not plans or not field:
        return plans[:3]
    for plan in plans:
        plan["matchups"] = []
        for entry in field:
            top = engine.preview(plan["team"], entry["team"])[0]
            plan["matchups"].append({**top, "opponent": [r["species"] for r in entry["team"]],
                                     "weight": entry["weight"]})
    best = [max(p["matchups"][i]["score"] for p in plans) for i in range(len(field))]
    for plan in plans:
        rows = plan["matchups"]
        for row, maximum in zip(rows, best):
            row["regret"] = round(maximum - row["score"], 4)
        average = sum(r["weight"] * r["regret"] for r in rows) / sum(r["weight"] for r in rows)
        plan["matchup_regret"] = .5 * average + .5 * max(r["regret"] for r in rows)
    ordered = sorted(plans, key=lambda p: (p["matchup_regret"], -p["score"], p["item_purchase_vp"]))
    selected = [ordered[0]]
    while len(selected) < min(3, len(ordered)):
        # An alternative earns its place by covering a weakness in the displayed sixes.
        def gain(p):
            return max(min(s["matchups"][i]["regret"] for s in selected) - r["regret"]
                       for i, r in enumerate(p["matchups"]))
        selected.append(max((p for p in ordered if p not in selected), key=gain))
    return selected
