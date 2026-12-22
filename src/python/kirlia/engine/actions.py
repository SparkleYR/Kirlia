"""Generate paired commands for a particular owner, request and occupancy."""

from dataclasses import dataclass, replace
from itertools import product
from urllib.parse import quote

from .catalog import identifier
from .corpus import when
from .views import ActorRef, PlayerView, other


CHOICE = frozenset(("choiceband", "choicespecs", "choicescarf"))
SINGLE_TARGETS = frozenset(("normal", "any", "adjacentFoe", "adjacentAlly", "adjacentAllyOrSelf"))
NON_SELECTED_TARGETS = frozenset(("allAdjacentFoes", "allAdjacent", "all", "allies", "allySide", "foeSide", "allyTeam", "randomNormal", "scripted", "self"))


def ref_id(ref):
    return f"{ref.side}{'ab'[ref.slot]}:{ref.occupancy}:{quote(ref.roster, safe='')}"


@dataclass(frozen=True)
class Command:
    kind: str
    side: str
    slot: int
    actor: ActorRef | None = None
    move: str | None = None
    target: ActorRef | str | None = None
    destination: str | None = None
    mega: str | None = None
    prerequisites: tuple = ()
    execution_risk: tuple = ()

    @property
    def id(self):
        source = ref_id(self.actor) if self.actor else f"{self.side}{'ab'[self.slot]}"
        target = ref_id(self.target) if isinstance(self.target, ActorRef) else self.target
        details = [source, self.kind]
        if self.move:
            details.extend((self.move, target or "auto"))
        if self.destination:
            details.append(quote(self.destination, safe=""))
        if self.mega:
            details.append("mega=" + self.mega)
        return "/".join(details)


@dataclass(frozen=True)
class Pair:
    commands: tuple[Command, Command]

    @property
    def id(self):
        return "+".join(command.id for command in self.commands)

    @property
    def prerequisites(self):
        return tuple(sorted({condition for command in self.commands for condition in command.prerequisites}))

    @property
    def executable(self):
        return not any(command.execution_risk for command in self.commands)


@dataclass(frozen=True)
class LegalActions:
    revision: str
    verified: tuple[Pair, ...]
    conditional: tuple[Pair, ...]
    exclusions: tuple


def targets(view, actor, relation):
    def available(ref):
        return ref is not None and not view.member(ref)["facts"].get("occupied", False)

    foes = [ref for ref in view.slots[other(actor.side)] if available(ref)]
    partner = view.actor(actor.side, 1 - actor.slot)
    ally = [partner] if available(partner) else []
    if relation in {"normal", "any"}:
        return tuple(foes + ally)
    if relation == "adjacentFoe":
        return tuple(foes)
    if relation == "adjacentAlly":
        return tuple(ally)
    if relation == "adjacentAllyOrSelf":
        return tuple(ally + [actor])
    if relation == "self":
        return (actor,)
    return (relation,) if relation in NON_SELECTED_TARGETS else ()


def applicable_unknowns(view, cmd):
    actor_path = f"slot/{cmd.side}/{cmd.slot}"
    dependencies = {"battle", "request", actor_path}
    if cmd.actor:
        dependencies.add(f"actor/{cmd.actor.side}/{cmd.actor.roster}")
    if isinstance(cmd.target, ActorRef):
        dependencies.add(f"slot/{cmd.target.side}/{cmd.target.slot}")
    elif cmd.kind == "move" and cmd.target in {"allAdjacent", "allAdjacentFoes", "randomNormal"}:
        dependencies.update(f"slot/{other(cmd.side)}/{slot}" for slot in (0, 1))
        if cmd.target == "allAdjacent":
            dependencies.add(f"slot/{cmd.side}/{1 - cmd.slot}")
    if cmd.kind in {"switch", "replace"}:
        dependencies.add(f"bench/{cmd.side}")
    if cmd.mega:
        dependencies.add(f"mega/{cmd.side}")
    return tuple("event:" + event["id"] for event in view.unknown_events if dependencies.intersection(event["affected"]))


def legal_joint_actions(catalog, view: PlayerView, commitment=None):
    if catalog.rules.mechanics != view.rules.mechanics:
        raise ValueError("Action catalog rules mismatch")
    side, request = view.perspective, view.request
    phase = request["kind"]
    exclusions = []
    if phase == "unknown":
        return LegalActions(view.revision, (), (), ("missing_visible_request",))
    if phase == "preview":
        return LegalActions(view.revision, (), (), ("preview_requires_choose_four",))
    active = {ref.roster for ref in view.slots[side] if ref}
    selected = request.get("selected")
    selected_set = set(selected) if selected is not None else None
    if selected_set is not None and (not active <= selected_set or len(selected_set) > 4 or not selected_set <= view.roster[side].keys()):
        return LegalActions(view.revision, (), (), ("invalid_selected_roster",))
    reserve = sorted(ident for ident, member in view.roster[side].items() if ident not in active
                     and not member["facts"].get("fainted") and (selected_set is None or ident in selected_set))
    requested = tuple(request.get("slots", (0, 1) if phase == "turn" else ()))
    if len(set(requested)) != len(requested) or any(type(slot) is not int or slot not in (0, 1) for slot in requested):
        return LegalActions(view.revision, (), (), ("invalid_request_slots",))
    complete = request.get("state_complete") is True

    def allowed(slot):
        actor = view.actor(side, slot)
        if slot not in requested or phase == "wait":
            return [Command("wait" if phase == "wait" else "pass", side, slot, actor)]
        if phase == "turn" and actor is None:
            return [Command("pass", side, slot)]
        member = view.member(actor) if actor else {"submitted": {}, "facts": {}}
        sheet, facts = member["submitted"], member["facts"]
        if facts.get("occupied") or facts.get("recharge") and phase == "turn":
            return [Command("pass", side, slot, actor)]
        options = []
        if phase in {"replace", "pivot"} or not facts.get("trapped"):
            switch_conditions = () if selected_set is not None else ("selected_four_unknown",)
            if not complete and phase == "turn" and "trapped" not in facts:
                switch_conditions += ("trap_state_unknown",)
            risk = ("hidden_trap_possible",) if phase == "turn" and facts.get("possibly_trapped") else ()
            options.extend(Command("replace" if phase in {"replace", "pivot"} else "switch", side, slot, actor, destination=ident, prerequisites=switch_conditions, execution_risk=risk) for ident in reserve)
        else:
            exclusions.append(f"slot:{slot}:trapped")
        if phase in {"replace", "pivot"}:
            if not reserve or len(reserve) < len(requested):
                conditions = () if selected_set is not None else ("selected_four_unknown",)
                options.append(Command("pass", side, slot, actor, prerequisites=conditions))
            return options
        species = catalog.resolve("species", sheet.get("species"))
        submitted = sheet.get("moves")
        current_item = facts.get("current_item", sheet.get("item"))
        item = catalog.resolve("items", current_item)
        item_active = facts.get("item_state") not in {"consumed", "lost", "suppressed", "absent", "transferred"}
        actor_form = catalog.resolve("species", facts.get("form", species))
        row = catalog.species.get(species, {})
        pp = facts.get("pp", {})
        temp = {move: record for move, record in facts.get("temporary_moves", {}).items() if record.get("expires") and view.timestamp and when(record["expires"]) > when(view.timestamp)}
        if submitted is None:
            exclusions.append(f"slot:{slot}:missing_equipped_moves")
            submitted = facts.get("revealed_moves", ())
        known_pool = {catalog.resolve("moves", move) for move in submitted} | set(temp)
        locks = {identifier(facts.get("encore"))}
        if item_active and item in CHOICE:
            locks.add(identifier(facts.get("choice_lock")))
        locks.discard("")
        disabled = {identifier(value) for value in facts.get("disabled", ())}
        for move_id in sorted(known_pool):
            move = catalog.moves.get(move_id)
            if not move or not row or (move_id not in row["moves"] and move_id not in temp):
                exclusions.append(f"slot:{slot}:unverified_actor_move:{move_id}")
                continue
            conditions = []
            if move_id not in pp and not complete:
                conditions.append("remaining_pp_unknown")
            remaining = pp.get(move_id)
            if isinstance(remaining, (tuple, list)):
                if remaining[0] == 0 and remaining[-1] > 0:
                    conditions.append("positive_pp_unverified")
                remaining = remaining[-1]
            if remaining == 0 or move_id in disabled or (locks and locks != {move_id}):
                exclusions.append(f"slot:{slot}:pp_disabled_or_locked:{move_id}")
                continue
            status = move.get("category") == "Status"
            if status and (facts.get("taunted") or (item == "assaultvest" and item_active)):
                exclusions.append(f"slot:{slot}:status_restricted:{move_id}")
                continue
            if not complete and (status and "taunted" not in facts or item in CHOICE and "choice_lock" not in facts):
                conditions.append("lock_state_unknown")
            if current_item is None and status and "known_legal" not in facts:
                conditions.append("held_item_unknown")
            if sheet.get("moves") is None and move_id not in temp:
                conditions.append("equipped_move_unverified")
            relation = move.get("target")
            for target in targets(view, actor, relation):
                command = Command("move", side, slot, actor, move_id, target, prerequisites=tuple(conditions))
                options.append(command)
                if item_active and view.mega_used[side] is not True:
                    for form in catalog.mega_forms(actor_form, item):
                        mega_conditions = command.prerequisites + (("side_mega_budget_unknown",) if view.mega_used[side] is None else ())
                        options.append(replace(command, mega=form, prerequisites=mega_conditions))
            if relation not in SINGLE_TARGETS | NON_SELECTED_TARGETS:
                exclusions.append(f"slot:{slot}:unknown_target_relation:{move_id}:{relation}")
        if not any(option.kind == "move" for option in options) and request.get("struggle_slots") and slot in request["struggle_slots"] and "struggle" in catalog.moves:
            options.append(Command("move", side, slot, actor, "struggle", "randomNormal"))
        return options

    left, right = allowed(0), allowed(1)
    if commitment is not None:
        expected = commitment.id if isinstance(commitment, Command) else commitment
        matches = [option for option in left + right if option.id == expected]
        if len(matches) != 1:
            return LegalActions(view.revision, (), (), tuple(exclusions + ["commitment_stale_or_incompatible"]))
        if matches[0].slot == 0:
            left = matches
        else:
            right = matches
    verified, conditional = [], []
    for first, second in product(left, right):
        if first.destination and first.destination == second.destination:
            continue
        if first.mega and second.mega:
            continue
        if phase in {"replace", "pivot"} and sum(cmd.kind == "replace" for cmd in (first, second)) != min(len(reserve), len(requested)):
            continue
        pair = Pair(tuple(replace(cmd, prerequisites=tuple(sorted(set(cmd.prerequisites + applicable_unknowns(view, cmd))))) for cmd in (first, second)))
        (conditional if pair.prerequisites else verified).append(pair)
    return LegalActions(view.revision, tuple(sorted(verified, key=lambda row: row.id)), tuple(sorted(conditional, key=lambda row: row.id)), tuple(sorted(set(exclusions))))
