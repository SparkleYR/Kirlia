"""Immutable player-view reduction. Prefix facts are never simulated forward."""

from collections.abc import Mapping
from dataclasses import dataclass

from .artifacts import digest, encode, freeze
from .catalog import RulesKey, identifier
from .corpus import when


SIDES = ("p1", "p2")
SUBMITTED_FIELDS = frozenset(("species", "ability", "item", "moves", "nature", "points", "level"))
SHARED_SHEET = frozenset(("species", "ability", "item", "moves", "level"))
TURN_FIELDS = frozenset(("pp", "disabled", "taunted", "encore", "choice_lock", "trapped", "possibly_trapped", "occupied", "recharge", "status", "hp", "boosts", "current_types", "ability_suppressed", "protect_streak", "fresh", "known_legal"))
PERSISTENT_FIELDS = frozenset(("current_ability", "current_item", "item_state", "form", "fire_boost", "pp", "status", "hp"))
FACT_FIELDS = TURN_FIELDS | PERSISTENT_FIELDS | {"fainted", "revealed_moves", "revealed_item", "revealed_ability", "temporary_moves", "move_history"}
REQUEST_KINDS = frozenset(("turn", "replace", "pivot", "wait", "preview"))


def other(side):
    return SIDES[1] if side == SIDES[0] else SIDES[0]


@dataclass(frozen=True, order=True)
class ActorRef:
    side: str
    roster: str
    slot: int
    occupancy: int


@dataclass(frozen=True)
class PlayerView:
    rules: RulesKey
    perspective: str
    revision: str
    timestamp: str | None
    roster: Mapping
    slots: Mapping
    request: Mapping
    fields: Mapping
    mega_used: Mapping
    unknown_events: tuple
    evidence: Mapping

    def actor(self, side, slot):
        return self.slots[side][slot]

    def member(self, ref):
        return self.roster[ref.side][ref.roster]


def reduce_events(rules_key, perspective, own_sheet, preview, public_prefix):
    rules = rules_key if isinstance(rules_key, RulesKey) else RulesKey(**rules_key)
    if perspective not in SIDES:
        raise ValueError("Invalid viewing side")
    roster, evidence = {side: {} for side in SIDES}, {}
    for side in SIDES:
        for row in preview.get(side, ()):
            ident = str(row["id"])
            if ident in roster[side]:
                raise ValueError("Duplicate roster identity")
            sheet = row.get("shared", {}) if rules.sheet_mode == "open" else {}
            roster[side][ident] = {"submitted": {**{key: value for key, value in sheet.items() if key in SHARED_SHEET}, "species": row.get("species")}, "facts": {}}
            for key in roster[side][ident]["submitted"]:
                evidence[f"{side}/{ident}/submitted/{key}"] = f"preview:{side}:{ident}"
    for row in own_sheet:
        ident = str(row["id"])
        member = roster[perspective].setdefault(ident, {"submitted": {}, "facts": {}})
        member["submitted"].update({key: value for key, value in row.items() if key in SUBMITTED_FIELDS})
        for key in member["submitted"]:
            evidence[f"{perspective}/{ident}/submitted/{key}"] = f"own-sheet:{ident}"

    visible = []
    by_id = {}
    seen_ids = set()
    last_time = None
    timestamp = None
    for event in public_prefix:
        audience = event.get("audience", "public")
        if audience not in ("public", perspective):
            continue
        ident = str(event["id"])
        event_time = when(event["at"])
        if ident in seen_ids or (last_time is not None and event_time < last_time):
            raise ValueError("Visible events must be unique and chronological")
        seen_ids.add(ident)
        last_time, timestamp = event_time, event["at"]
        if event["kind"] == "correction":
            target = str(event["corrects"])
            if target not in by_id:
                raise ValueError("Correction target is outside the visible prefix")
            old = visible[by_id[target]]
            patch = event.get("replacement")
            if not patch or {"id", "at", "audience", "corrects", "evidence_id"} & patch.keys() or patch.get("kind") == "correction":
                raise ValueError("Invalid correction")
            if old.get("audience", "public") != audience:
                raise ValueError("Correction visibility must match the original event")
            visible[by_id[target]] = {**old, **patch, "evidence_id": ident}
        else:
            by_id[ident] = len(visible)
            visible.append(event)

    slots = {side: [None, None] for side in SIDES}
    versions = {side: [0, 0] for side in SIDES}
    mega_used = dict.fromkeys(SIDES, None)
    fields, unknown = {}, []
    request = {"kind": "unknown"}
    for event in visible:
        kind = event["kind"]
        ident = str(event.get("evidence_id", event["id"]))
        side = event.get("side")
        slot = event.get("slot")
        member_id = str(event["roster"]) if "roster" in event else None
        if side is not None and side not in SIDES:
            raise ValueError("Invalid event side")
        if slot is not None and (type(slot) is not int or slot not in (0, 1) or side is None):
            raise ValueError("Invalid active slot")
        ref = slots[side][slot] if slot is not None else None
        if kind in {"enter", "switch"}:
            if not member_id or slot is None:
                raise ValueError("Entry event needs a stable identity and slot")
            if any(actor and actor.roster == member_id for index, actor in enumerate(slots[side]) if index != slot):
                raise ValueError("Roster member cannot occupy both actives")
            member = roster[side].setdefault(member_id, {"submitted": {"species": event.get("species")}, "facts": {}})
            if ref:
                outgoing = roster[side][ref.roster]["facts"]
                for key in set(outgoing) - PERSISTENT_FIELDS - {"revealed_moves", "revealed_item", "revealed_ability", "fainted", "move_history"}:
                    del outgoing[key]
            versions[side][slot] += 1
            slots[side][slot] = ActorRef(side, member_id, slot, versions[side][slot])
            if event.get("species"):
                member["facts"]["form"] = event["species"]
                evidence[f"{side}/{member_id}/form"] = ident
            for key, value in event.get("facts", {}).items():
                if key not in FACT_FIELDS:
                    raise ValueError(f"Unknown entry fact: {key}")
                member["facts"][key] = value
                evidence[f"{side}/{member_id}/{key}"] = ident
            evidence[f"slot/{side}/{slot}"] = ident
        elif kind == "request" and side == perspective and event.get("audience") == perspective:
            payload = event["request"]
            if payload.get("kind") not in REQUEST_KINDS:
                raise ValueError("Unknown request phase")
            request = {**payload, "evidence_id": ident}
        elif kind in {"fact", "expire", "faint", "reveal", "temporary_move", "mega"} and side and (ref or member_id):
            if slot is not None and (ref is None or (member_id and ref.roster != member_id) or event.get("occupancy", ref.occupancy) != ref.occupancy):
                unknown.append({"id": ident, "kind": "stale_actor", "affected": [f"slot/{side}/{slot}"], "raw": event})
                continue
            member_id = ref.roster if ref else member_id
            if member_id not in roster[side]:
                raise ValueError("Event references unknown roster identity")
            facts = roster[side][member_id]["facts"]
            updates = {}
            if kind in {"fact", "expire"}:
                key = event["field"]
                if key in FACT_FIELDS:
                    if kind == "expire":
                        facts.pop(key, None)
                        evidence[f"{side}/{member_id}/{key}"] = ident
                    else:
                        updates[key] = event.get("value")
                else:
                    unknown.append({"id": ident, "kind": kind, "affected": event.get("affected", ["battle"]), "raw": event})
            elif kind == "faint":
                updates.update(fainted=True, hp=(0.0, 0.0))
                if ref:
                    slots[side][slot] = None
                    evidence[f"slot/{side}/{slot}"] = ident
            elif kind == "reveal":
                field = event["field"]
                if field == "move":
                    updates["revealed_moves"] = sorted(set(facts.get("revealed_moves", ())) | {identifier(event["value"])})
                elif field in {"item", "ability"}:
                    updates[f"current_{field}"] = event["value"]
                    if event.get("original", False):
                        updates[f"revealed_{field}"] = event["value"]
                else:
                    unknown.append({"id": ident, "kind": kind, "affected": event.get("affected", ["battle"]), "raw": event})
            elif kind == "temporary_move":
                if not event.get("via") or not event.get("expires"):
                    raise ValueError("Temporary moves need an acquisition path and expiry")
                updates["temporary_moves"] = {**facts.get("temporary_moves", {}), identifier(event["move"]): {"via": event["via"], "expires": event["expires"], "event": ident}}
            elif kind == "mega":
                mega_used[side] = True
                updates["form"] = event["form"]
                evidence[f"mega/{side}"] = ident
            facts.update(updates)
            for field in updates:
                evidence[f"{side}/{member_id}/{field}"] = ident
        elif kind == "field":
            key = event["field"]
            if event.get("value") is None:
                fields.pop(key, None)
            else:
                fields[key] = event["value"]
            evidence[f"field/{key}"] = ident
        elif kind == "mega_budget" and side:
            if type(event.get("used")) is not bool:
                raise ValueError("Mega budget observation needs an explicit boolean")
            mega_used[side] = event["used"]
            evidence[f"mega/{side}"] = ident
        else:
            unknown.append({"id": ident, "kind": kind, "affected": event.get("affected", ["battle"]), "raw": event})
    revision = digest(encode({"rules": rules, "perspective": perspective, "roster": roster, "events": visible, "request": request}))
    return PlayerView(rules, perspective, revision, timestamp, freeze(roster), freeze(slots), freeze(request), freeze(fields), freeze(mega_used), freeze(unknown), freeze(evidence))
