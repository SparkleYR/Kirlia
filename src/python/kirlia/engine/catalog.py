"""Patch-scoped registration, static relations and source dispositions."""

from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
import re

from .artifacts import check_schema, checked, digest, encode, freeze, read


def identifier(value):
    return re.sub(r"[^a-z0-9]", "", str(value or "").lower())


@dataclass(frozen=True)
class RulesKey:
    regulation: str
    patch: str
    format: str
    sheet_mode: str

    def __post_init__(self):
        if self.sheet_mode not in {"closed", "open", "public_unknown"}:
            raise ValueError("Unknown sheet mode")

    @property
    def mechanics(self):
        return self.regulation, self.patch, self.format


@dataclass(frozen=True)
class Verdict:
    status: str
    rule_id: str
    detail: str = ""


@dataclass(frozen=True)
class Catalog:
    rules: RulesKey
    revision: str
    checksum: str
    data: Mapping
    sources: Mapping

    @property
    def species(self):
        return self.data["species"]

    @property
    def moves(self):
        return self.data["moves"]

    @property
    def eligible_items(self):
        return frozenset(row["id"] for row in self.data["official"]["items"])

    def resolve(self, table, name):
        key = identifier(name)
        if key in self.data[table]:
            return key
        return identifier(self.data["aliases"].get(key, key))

    def mega_forms(self, species, item):
        return tuple(sorted(key for key, row in self.species.items()
                            if row["attainable"] and species in row.get("activation_from", (row["changes_from"],))
                            and item in row["required_items"] and "Mega" in row["name"]))


def load_catalog(rules_key, snapshot):
    """Load a source manifest, built catalog directory, or explicit in-memory snapshot."""
    rules = rules_key if isinstance(rules_key, RulesKey) else RulesKey(**rules_key)
    if isinstance(snapshot, Mapping):
        data = check_schema(snapshot)
        checksum = digest(encode(data))
        sources = {}
    else:
        path = Path(snapshot)
        manifest = path / "manifest.json" if path.is_dir() else path
        sources = check_schema(read(manifest))
        source_rules = RulesKey(**sources["rules"])
        if rules.mechanics != source_rules.mechanics:
            raise ValueError("Catalog rules or patch mismatch")
        entry = sources["snapshot"]
        checksum = entry["sha256"]
        data = check_schema(checked(manifest.parent / entry["path"], checksum))
        if data["revision"] != sources["revision"]:
            raise ValueError("Catalog revision mismatch")
    return Catalog(rules, data["revision"], checksum, freeze(data), freeze(sources))


STATS = frozenset(("hp", "atk", "def", "spa", "spd", "spe"))
LEGAL = Verdict("legal", "registration.pinned_scope")


def validate_set(catalog, submitted):
    unknown = []
    form = catalog.resolve("species", submitted.get("species"))
    row = catalog.species.get(form)
    if row is None:
        return Verdict("unresolved", "registration.unknown_species", form)
    if not row["registration"]:
        return Verdict("illegal", "registration.ineligible_form", form)
    ability = submitted.get("ability")
    if ability is None:
        unknown.append("ability")
    elif catalog.resolve("abilities", ability) not in row["ability_slots"].values():
        return Verdict("illegal", "registration.ability_lock" if form == "greninjabond" else "registration.ability_edge", str(ability))
    item = submitted.get("item")
    if item is None:
        unknown.append("item")
    elif item:
        item_id = catalog.resolve("items", item)
        if item_id not in catalog.data["items"]:
            unknown.append("unknown_item:" + item_id)
        elif item_id not in catalog.eligible_items:
            return Verdict("illegal", "registration.item_eligibility", item_id)
    if item is not None and row["required_items"] and catalog.resolve("items", item) not in row["required_items"]:
        return Verdict("illegal", "registration.required_item", form)
    moves = submitted.get("moves")
    if moves is None:
        unknown.append("moves")
    else:
        moves = tuple(catalog.resolve("moves", move) for move in moves)
        if not 1 <= len(moves) <= 4 or len(set(moves)) != len(moves):
            return Verdict("illegal", "registration.move_count")
        for move in moves:
            if move not in catalog.moves:
                unknown.append("unknown_move:" + move)
            elif move not in row["moves"]:
                if not row["moves"]:
                    unknown.append("learnset:" + form)
                else:
                    return Verdict("illegal", "registration.move_edge", f"{form}/{move}")
    nature = submitted.get("nature")
    if nature is None:
        unknown.append("nature")
    elif identifier(nature) not in catalog.data["natures"]:
        unknown.append("unknown_nature:" + identifier(nature))
    points = submitted.get("points")
    if points is None:
        unknown.append("points")
    elif (not isinstance(points, Mapping) or set(points) - STATS
          or any(type(value) is not int or not 0 <= value <= 32 for value in points.values())
          or sum(points.values()) > 66):
        return Verdict("illegal", "registration.stat_points")
    if submitted.get("evs") is not None or submitted.get("ivs") is not None:
        unknown.append("cross_game_spread")
    if submitted.get("level", 50) not in (None, 50):
        return Verdict("illegal", "registration.level_50")
    return Verdict("unresolved", "registration.missing_or_unknown", ", ".join(unknown)) if unknown else LEGAL


def validate_team(catalog, team):
    if len(team) != 6:
        return Verdict("illegal", "registration.bring_six")
    bases, items, unresolved = set(), set(), []
    for submitted in team:
        verdict = validate_set(catalog, submitted)
        if verdict.status == "illegal":
            return verdict
        if verdict.status == "unresolved":
            unresolved.append(verdict.detail)
        form = catalog.resolve("species", submitted.get("species"))
        base = catalog.species.get(form, {}).get("base", form)
        if base and base in bases:
            return Verdict("illegal", "registration.species_clause", base)
        bases.add(base)
        item = catalog.resolve("items", submitted.get("item"))
        if item and item in items:
            return Verdict("illegal", "registration.item_clause", item)
        if item:
            items.add(item)
    return Verdict("unresolved", "registration.team_missing", "; ".join(unresolved)) if unresolved else LEGAL


PATCH_ADDITIONS = {
    "psychup": "absol alakazam altaria annihilape audino castform cofagrigus drampa liepard mawile mrmime musharna roserade slurpuff starmie weavile rotom rotomfan rotomfrost rotomheat rotommow rotomwash".split(),
    "playrough": "espeon flareon glaceon jolteon leafeon umbreon vaporeon".split(),
    "roost": ["beedrill", "hydreigon"], "slackoff": ["emboar"], "tailwind": ["emolga"], "wonderroom": ["umbreon"],
}
PATCH_ACCURACY = {"rockslide": 95, "screech": 100, "metalsound": 100, "steelwing": 100, "frostbreath": 100}
STATUSES = ("independently_verified", "represented_only", "unknown_or_conflict", "inapplicable")
BATTLE_GAPS = {
    "rules": ("ranked-timer-tie-parity", "bo3-cross-game-knowledge", "official-hidden-registration-constraints"),
    "identity": ("disguise-identity-resolution", "derived-stat-rounding", "dynamic-types-and-weight"),
    "sets_items": ("item-transfer-choice-lock", "ability-suppression", "battle-bond-trigger"),
    "moves": ("rock-slide-independent-spread-branches", "psych-up-boost-copy", "called-and-copied-effect-order", "priority-terrain-and-target-access"),
    "combatants": ("protect-streak", "substitute-hp", "commander-switch-replacement", "stall-counters-and-pp-pressure"),
    "field_order": ("wonder-room-damage", "spread-guard", "weather-suppression", "simultaneous-entry-order", "residual-order"),
    "cross_effects": ("flash-fire-mega", "stalwart-substitute-redirection", "immunity-redirection", "priority-speed-control"),
    "uncertainty": ("hidden-trap-execution", "censored-switch-voluntary-versus-pivot", "private-submission-labels"),
}


def coverage_ledger(catalog):
    """Separately count file fields, relations and mechanic assertions."""
    data = catalog.data
    dispositions = {}
    for file, objects in data["inventory"].items():
        unresolved = {tuple(hook["path"].split(".", 2)[:2]) for hook in data["hooks"] if hook["file"] == file}
        groups = {name: [] for name in STATUSES}
        for ident, fields in objects.items():
            for field in fields:
                state = "unknown_or_conflict" if (ident, field) in unresolved or ((ident,) in unresolved and field == "$value") else "represented_only"
                groups[state].append(f"{ident}.{field}")
        dispositions[file] = summary(groups)
    gaps = []
    relations = {section: {name: [] for name in STATUSES} for section in ("official_species", "official_items", "form_move", "form_ability", "form_type", "activation_item", "type", "alias", "published_patch")}

    def record(section, ident, state):
        relations[section][state].append(ident)

    for section, rows, table in (("official_species", data["official"]["pokemon"], catalog.species), ("official_items", data["official"]["items"], data["items"])):
        repeated = set(duplicates(row["id"] for row in rows))
        for row in rows:
            state = "independently_verified" if row["id"] in table and row["id"] not in repeated else "unknown_or_conflict"
            record(section, row["id"], state)
    for form, row in catalog.species.items():
        if not row["registration"] and not row["attainable"]:
            continue
        if not row["moves"]:
            gaps.append({"id": f"learnset:{form}", "state": "unknown_or_conflict", "capability": "registration"})
        for move in row["moves"]:
            state = "independently_verified" if form in PATCH_ADDITIONS.get(move, ()) else "represented_only"
            record("form_move", f"{form}/{move}", state if move in catalog.moves else "unknown_or_conflict")
        for slot, ability in row["ability_slots"].items():
            state = "independently_verified" if (form, ability) == ("greninjabond", "battlebond") else "represented_only"
            record("form_ability", f"{form}/{slot}/{ability}", state if ability in data["abilities"] else "unknown_or_conflict")
        for kind in row.get("types") or ():
            record("form_type", f"{form}/{kind}", "represented_only" if kind in data["types"] else "unknown_or_conflict")
        for item in row["required_items"]:
            record("activation_item", f"{form}/{item}", "represented_only" if item in catalog.eligible_items else "unknown_or_conflict")
    for defend, row in data["types"].items():
        for attack, code in row["damageTaken"].items():
            state = "represented_only" if identifier(attack) in data["types"] and identifier(attack) != "stellar" and defend != "stellar" else "inapplicable"
            record("type", f"{defend}/{attack}/{code}", state)
    for alias, name in data["aliases"].items():
        value = identifier(name)
        tables = (catalog.species, catalog.moves, data["items"], data["abilities"], data["natures"], data["formats_index"] if "formats_index" in data else {})
        record("alias", f"{alias}/{value}", "represented_only" if any(value in table for table in tables) else "unknown_or_conflict")
    for move, forms in PATCH_ADDITIONS.items():
        for form in forms:
            record("published_patch", f"learnset:{form}/{move}", "independently_verified" if move in catalog.species.get(form, {}).get("moves", {}) else "unknown_or_conflict")
    for move, expected in PATCH_ACCURACY.items():
        record("published_patch", f"accuracy:{move}", "independently_verified" if catalog.moves[move]["accuracy"] == expected else "unknown_or_conflict")
    record("published_patch", "secondary:rockslide/flinch", "independently_verified" if catalog.moves["rockslide"].get("secondary", {}).get("chance") == 20 else "unknown_or_conflict")
    for name in ("flashfire", "stalwart"):
        record("published_patch", f"battle_semantics:{name}", "unknown_or_conflict")
    for family, names in BATTLE_GAPS.items():
        for name in names:
            gaps.append({"id": name, "family": family, "state": "unknown_or_conflict", "capability": "advice", "source": "construction-guide", "effective_from": "2026-12-02T07:00:00Z", "fixture": None, "examples": 0})

    upstream_species = {key for key, row in catalog.species.items() if row["available"] and not row["battle_only"]}
    upstream_items = {key for key, row in data["items"].items() if not row.get("isNonstandard")}
    official_species = {row["id"] for row in data["official"]["pokemon"]}
    eligible_items = catalog.eligible_items
    return {"schema": 1, "rules": catalog.rules, "revision": catalog.revision, "catalog_sha256": catalog.checksum,
            "raw_fields_by_file": dispositions, "relations": {key: summary(value) for key, value in relations.items()},
            "anti_join": {"official_species_unmapped": sorted(official_species - catalog.species.keys()), "official_species_without_resolved_movepool": sorted(key for key in official_species if not catalog.species.get(key, {}).get("moves")), "official_species_absent_upstream_available": sorted(official_species - upstream_species), "upstream_available_species_absent_official": sorted(upstream_species - official_species), "upstream_items_absent_official": sorted(upstream_items - eligible_items), "official_items_absent_upstream_available": sorted(eligible_items - upstream_items), "duplicate_source_fields": data["duplicates"], "duplicate_official_codes": duplicates(row["code"] for row in data["official"]["pokemon"]), "duplicate_normalized_official_species": duplicates(row["id"] for row in data["official"]["pokemon"]), "duplicate_official_items": duplicates(row["id"] for row in data["official"]["items"])},
            "unevaluated_expressions": data["hooks"], "mechanic_gaps": gaps,
            "scope": "Listed eligibility IDs, enumerated source-object fields and relations. Source representation and release notice agreement describe static facts. Client callback parity and unobserved effects have independent denominators."}


def duplicates(values):
    return sorted(key for key, count in Counter(values).items() if count > 1)


def summary(groups):
    count = sum(map(len, groups.values()))
    return {"denominator": count, "counts": {key: len(value) for key, value in groups.items()},
            "percent": {key: round(100 * len(value) / count, 6) if count else None for key, value in groups.items()}, "rows": groups}
