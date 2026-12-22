"""Time-ordered fixture and public-replay corpora with separate label masks."""

from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
import re

from .artifacts import check_schema, checked, digest, encode, read, write
from .catalog import RulesKey, identifier


SPLITS = ("train", "development", "calibration", "test")
EXECUTION_FEATURES = ("status", "spread", "priority", "power_100", "stab", "opening", "actor_low_hp", "opponent_count", "revealed")
VALUE_FEATURES = ("remaining", "hp_midpoint", "statuses", "speed_control", "active_count")
ACTOR = re.compile(r"^(p[12])([ab]):")
PIVOT = frozenset(("uturn", "voltswitch", "flipturn", "partingshot", "chillyreception", "shedtail", "batonpass", "teleport"))
PUBLIC_METADATA = frozenset(("", "t:", "gametype", "player", "gen", "tier", "rated", "rule", "clearpoke", "teampreview", "teamsize", "start", "upkeep", "win", "tie"))
REPRESENTED_EVENTS = frozenset(("-activate", "-ability", "-endability", "-item", "-enditem", "-weather", "-fieldstart", "-fieldend", "-start", "-end", "-singleturn", "-singlemove", "-boost", "-unboost", "-setboost", "-clearboost", "-clearallboost", "-clearnegativeboost", "-crit", "-supereffective", "-resisted", "-immune", "-fail", "-miss", "-hitcount", "-prepare", "-mustrecharge", "-notarget", "-nothing", "-mega", "-transform", "-formechange", "-cureteam", "-swapsideconditions", "swap", "poke", "showteam", "teamsheet"))


def when(value):
    result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if result.utcoffset() is None:
        raise ValueError("Timestamp must include an offset")
    return result


def split_for(date, cutoffs):
    time = when(date)
    if time < when(cutoffs["eligibility"]):
        return None
    return next((name for name, boundary in zip(SPLITS, ("development", "calibration", "test")) if time < when(cutoffs[boundary])), "test")


def hp_interval(detail):
    token = detail.split()[0] if detail else ""
    if token == "0":
        return (0.0, 0.0)
    if re.fullmatch(r"\d+/\d+", token):
        num, den = map(int, token.split("/"))
        if den > 0 and 0 <= num <= den:
            # A public bar is quantized. A displayed numerator of 100 can include full HP.
            return (max(0.0, (num - 1) / den), num / den)
    return (0.0, 1.0)


def execution_features(catalog, candidate, species, turn, hp, opponents, previous):
    move = catalog.moves[candidate]
    return [float(move.get("category") == "Status"), float(move.get("target") in {"allAdjacent", "allAdjacentFoes"}),
            float(move.get("priority", 0)), float(move.get("basePower", 0)) / 100,
            float(identifier(move.get("type")) in catalog.species.get(species, {}).get("types", ())),
            float(turn <= 2), float(hp < .35), opponents / 2, float(candidate in previous)]


def public_examples(catalog, record):
    """Read public execution, preserving censored submissions and executed recipients."""
    log = record["log"]
    if digest(log.encode()) != record["canonical_sha256"]:
        raise ValueError(f"Canonical log checksum mismatch: {record['id']}")
    active, known, preview, prior_moves = {}, {}, defaultdict(list), defaultdict(set)
    speed_control = {"p1": 0, "p2": 0}
    counts, unknown = Counter(), []
    rows, preview_rows = [], []
    prefix, turn_rows, executed = b"", {}, {}
    winner = None
    turn = 0
    saw_action = False
    leads = {}

    def flush():
        for side, row in turn_rows.items():
            slot_rows = row["slots"]
            for slot, slot_row in slot_rows.items():
                observation = executed.get(slot, {})
                move = observation.get("executed_move")
                slot_row["observation"] = observation
                slot_row["label"] = move if move in slot_row["candidates"] and not observation.get("called") else None
                counts["execution_identified" if slot_row["label"] else "execution_censored"] += 1
            rows.append(row)

    for line in log.splitlines():
        fields = line.split("|")
        if len(fields) < 2:
            continue
        event, args = fields[1], fields[2:]
        counts[event or "blank"] += 1
        prefix += (line + "\n").encode()
        match = ACTOR.match(args[0]) if args else None
        slot = match[1] + match[2] if match else None
        side = match[1] if match else None
        if event == "poke" and len(args) >= 2:
            preview[args[0]].append(catalog.resolve("species", args[1].split(",")[0]))
        elif event in {"switch", "drag", "replace"} and slot and len(args) >= 3:
            form = catalog.resolve("species", args[1].split(",")[0])
            if event == "replace" and slot in active:
                # Illusion reveals invalidate actor attribution across the ambiguous interval.
                old = active.pop(slot)
                known.pop((side, old["identity"]), None)
                for old_row in rows + list(turn_rows.values()):
                    if slot in old_row["slots"] and old_row["slots"][slot]["identity"] == old["identity"]:
                        old_row["slots"][slot]["label"] = None
                        old_row["slots"][slot]["identity_uncertain"] = True
                counts["identity_replacements"] += 1
            if turn > 0 and slot in turn_rows.get(side, {}).get("slots", {}) and slot not in executed:
                if event == "switch" and not saw_action:
                    executed[slot] = {"possible_voluntary_switch": form}
                else:
                    executed[slot] = {"replacement_pivot_or_forced": form}
            identity = form
            creature = {"identity": identity, "species": form, "hp": hp_interval(args[2]), "status": args[2].split()[1:2], "fainted": args[2].startswith("0 fnt")}
            active[slot] = creature
            known[(side, identity)] = creature
        elif event in {"detailschange", "-formechange", "-transform"} and slot in active:
            form = catalog.resolve("species", args[1].split(",")[0]) if len(args) > 1 and event != "-transform" else None
            active[slot]["species"] = form if form in catalog.species else ""
        elif event == "swap" and slot:
            other = side + ("b" if slot.endswith("a") else "a")
            first, second = active.pop(slot, None), active.pop(other, None)
            if first is not None:
                active[other] = first
            if second is not None:
                active[slot] = second
        elif event in {"-damage", "-heal", "-sethp"} and slot in active and len(args) >= 2:
            active[slot]["hp"] = hp_interval(args[1])
        elif event == "faint" and slot in active:
            active[slot].update(fainted=True, hp=(0., 0.))
            del active[slot]
        elif event in {"-status", "-curestatus"} and slot in active and len(args) >= 2:
            active[slot]["status"] = [args[1]] if event == "-status" else []
        elif event in {"-sidestart", "-sideend"} and len(args) >= 2 and identifier(args[1].split(":")[-1]) == "tailwind":
            speed_control[args[0][:2]] = int(event == "-sidestart")
        elif event == "move" and slot and len(args) >= 2:
            saw_action = True
            move = catalog.resolve("moves", args[1])
            called = any(field.startswith("[from]") for field in args[3:])
            if slot not in executed:
                executed[slot] = {"executed_move": move, "recipient": args[2][:3] if len(args) > 2 and ACTOR.match(args[2]) else None, "called": called, "pivot": move in PIVOT}
            if not called and slot in active:
                prior_moves[(side, active[slot]["identity"])].add(move)
        elif event == "cant" and slot:
            saw_action = True
            executed.setdefault(slot, {"interrupted": args[1] if len(args) > 1 else "unknown"})
        elif event == "turn" and args:
            flush()
            turn = int(args[0])
            executed, turn_rows = {}, {}
            saw_action = False
            if turn == 1:
                leads = {side: [active[key]["identity"] for key in (side + "a", side + "b") if key in active] for side in ("p1", "p2")}
            resources = {}
            for own in ("p1", "p2"):
                seen = [member for (owner, _), member in known.items() if owner == own]
                unrevealed = max(0, 4 - len(seen))
                resources[own] = [4 - sum(member["fainted"] for member in seen),
                                  (sum(sum(member["hp"]) / 2 for member in seen) + unrevealed * .5),
                                  sum(bool(member["status"]) for member in seen), speed_control[own],
                                  sum(key.startswith(own) for key in active)]
            prefix_sha = digest(prefix)
            for own, foe in (("p1", "p2"), ("p2", "p1")):
                slots = {}
                opponents = sorted(member["species"] for key, member in active.items() if key.startswith(foe))
                for key, member in sorted(active.items()):
                    if not key.startswith(own):
                        continue
                    form = member["species"]
                    moves = sorted(catalog.species.get(form, {}).get("moves", {}))
                    previous = prior_moves[(own, member["identity"])]
                    slots[key] = {"identity": member["identity"], "species": form, "opponents": opponents, "status": member["status"][:], "hp": member["hp"], "candidates": moves,
                                  "features": [execution_features(catalog, move, form, turn, sum(member["hp"]) / 2, len(opponents), previous) for move in moves]}
                turn_rows[own] = {"group": record["group"], "id": f"{record['id']}:{turn}:{own}", "source": record["source"], "sheet_mode": record["sheet_mode"], "turn": turn, "side": own, "prefix_sha256": prefix_sha,
                                  "slots": slots, "values": [a - b for a, b in zip(resources[own], resources[foe])], "masks": {"submission": False, "target_submission": False, "equipped_set": False, "execution": bool(slots)}}
        elif event == "win" and args:
            winner = args[0] if args[0] in {"p1", "p2"} else None
        elif event == "tie":
            winner = "tie"
        elif event not in PUBLIC_METADATA | REPRESENTED_EVENTS | {"poke", "-sidestart", "-sideend"}:
            unknown.append({"event": event, "raw": line, "turn": turn, "affected": slot or "battle"})
    flush()
    for row in rows:
        for slot_row in row["slots"].values():
            if slot_row.get("identity_uncertain"):
                slot_row["label"] = None
        row["outcome"] = .5 if winner == "tie" else float(winner == row["side"]) if winner else None
        row["masks"]["outcome"] = winner is not None
    for own, foe in (("p1", "p2"), ("p2", "p1")):
        selected = sorted(form for (owner, form) in known if owner == own)
        if len(preview[own]) == len(preview[foe]) == 6 and any(not catalog.species.get(form, {}).get("registration") for form in preview[own] + preview[foe]):
            counts["preview_outside_registration_scope"] += 1
            continue
        if len(preview[own]) == len(preview[foe]) == 6 and len(leads.get(own, [])) == 2 and all(form in preview[own] for form in leads[own] + selected):
            preview_rows.append({"group": record["group"], "side": own, "own": preview[own], "opponent": preview[foe], "leads": leads[own], "brought_visible": selected, "bring_four_observed": len(selected) == 4, "sheet_mode": record["sheet_mode"]})
    return rows, preview_rows, counts, unknown


def build_corpus(catalog, path, out):
    path, out = Path(path), Path(out)
    manifest = check_schema(read(path))
    if RulesKey(**manifest["rules"]).mechanics != catalog.rules.mechanics:
        raise ValueError("Corpus/catalog patch mismatch")
    import_rejects = {}
    if "replays" in manifest:
        entry = manifest["replays"]
        records = check_schema(checked(path.parent / entry["path"], entry["sha256"]))["records"]
    elif "limitless" in manifest:
        from .events import import_limitless

        entry = manifest["limitless"]
        source_path = path.parent / entry["path"]
        source = check_schema(checked(source_path, entry["sha256"]))
        records, import_rejects = import_limitless(catalog, source, source_path.parent, cutoff=manifest["as_of"])
    else:
        records = manifest.get("records", [])
    source_modes = Counter(row.get("sheet_mode", "unknown") for row in records)
    kind = manifest["population"]
    grouped, duplicates, rejects = defaultdict(list), set(), Counter(import_rejects)
    for record in sorted(records, key=lambda row: (row["played_at"], row["id"])):
        if manifest.get("sheet_mode_filter") and record.get("sheet_mode") != manifest["sheet_mode_filter"]:
            rejects["separate_sheet_population:" + str(record.get("sheet_mode"))] += 1
            continue
        if record.get("format_conflict") or record.get("result_kind") in {"bye", "administrative", "unresolved"}:
            rejects["format_conflict_or_unplayed"] += 1
            continue
        if split_for(record["played_at"], manifest["cutoffs_utc"]) is None:
            rejects["pre_patch"] += 1
            continue
        fingerprint = record.get("canonical_sha256") or digest(encode(record.get("decisions", [])))
        # Include the stable fixture game identity so intentionally repeated hand cases stay separate.
        if kind == "synthetic_contract":
            fingerprint = record["id"]
        if fingerprint in duplicates:
            rejects["duplicate_content"] += 1
            continue
        duplicates.add(fingerprint)
        grouped[record["group"]].append(record)
    data = {split: {"schema": 1, "population": kind, "records": [], "actions": [], "preview": [], "unknown_events": [], "counts": Counter()} for split in SPLITS}
    players, rosters = {split: set() for split in SPLITS}, {split: set() for split in SPLITS}
    for group, records in sorted(grouped.items()):
        assigned = {split_for(row[key], manifest["cutoffs_utc"]) for row in records for key in ("played_at", "started_at") if key in row}
        if len(assigned) != 1:
            rejects["group_crosses_cutoff"] += len(records)
            continue
        split = assigned.pop()
        target = data[split]
        for record in records:
            meta = {key: value for key, value in record.items() if key not in {"log", "decisions"}}
            target["records"].append(meta)
            players[split].update(record.get("players", []))
            rosters[split].update(tuple(sorted(member["species"] for member in row["team"])) for row in record.get("submitted_sixes", ()))
            if "log" in record:
                actions, preview, counts, unknown = public_examples(catalog, record)
                target["preview"].extend(preview)
                rosters[split].update(tuple(sorted(row["own"])) for row in preview)
                target["counts"].update(counts)
                target["unknown_events"].extend({**entry, "game": record["id"]} for entry in unknown)
            else:
                actions = [{**entry, "group": group, "id": f"{record['id']}:{index}", "prefix_sha256": digest(encode(entry["input"]))} for index, entry in enumerate(record.get("decisions", []))]
            target["actions"].extend(actions)
    split_files = {}
    for split, payload in data.items():
        name = split + ".json.gz"
        records = payload["records"]
        split_files[split] = {"path": name, "sha256": write(out / name, payload), "groups": len({row["group"] for row in records}), "games": sum("submitted_sixes" not in row for row in records), "events": sum("submitted_sixes" in row for row in records), "series": sum(len(row.get("series", ())) for row in records), "decisions": len(payload["actions"]), "unknown_events": len(payload["unknown_events"]), "sheets": dict(Counter(row.get("sheet_mode", "fixture") for row in records))}
    result = {"schema": 1, "rules": manifest["rules"], "population": kind, "catalog_sha256": catalog.checksum, "input_sha256": digest(encode(manifest)), "cutoffs_utc": manifest["cutoffs_utc"], "splits": split_files, "rejected": rejects, "source_sheet_modes": source_modes, "train_test_player_overlap": len(players["train"] & players["test"]), "train_test_six_overlap": len(rosters["train"] & rosters["test"]), "sealed": bool(manifest.get("sealed", False))}
    write(out / "manifest.json", result)
    return result


def load_split(directory, split):
    path = Path(directory)
    manifest = check_schema(read(path / "manifest.json"))
    entry = manifest["splits"][split]
    return check_schema(checked(path / entry["path"], entry["sha256"]))
