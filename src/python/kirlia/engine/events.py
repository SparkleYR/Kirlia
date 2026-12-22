"""Import verified cached event sheets and final matches without fabricating turns."""

from collections import Counter
from pathlib import Path

from .artifacts import checked, digest, encode
from .catalog import validate_team
from .corpus import when


def normalize_sheet(catalog, rows):
    result = []
    if not isinstance(rows, list):
        return result
    for raw in rows:
        def key(table, value):
            return None if value is None else catalog.resolve(table, value)

        # Omitted item, ability, nature and spread stay unknown. An explicit empty item is absent.
        moves = raw.get("attacks", raw.get("moves"))
        result.append({"species": key("species", raw.get("id") or raw.get("name")),
                       "moves": None if moves is None else sorted(key("moves", move) for move in moves),
                       "item": key("items", raw.get("item")), "ability": key("abilities", raw.get("ability")),
                       "nature": key("natures", raw.get("nature")), "points": raw.get("points"), "level": raw.get("level")})
    return result


def import_limitless(catalog, manifest, directory, *, cutoff):
    """Join event data by provider IDs and require explicit played-result adjudication."""
    directory = Path(directory)
    accepted, rejected = [], Counter()
    for event in sorted(manifest.get("events", ()), key=lambda row: row["id"]):
        event_id = event["id"]
        if event.get("sheet_mode") not in {"closed", "open"} or not event.get("patch_evidence"):
            rejected["missing_sheet_or_patch_evidence"] += 1
            continue
        source = event["files"]
        details, standings, pairings = (checked(directory / source[key]["path"], source[key]["sha256"]) for key in ("details", "standings", "pairings"))
        if details.get("id") != event_id or details.get("game") != "VGC" or not details.get("isPublic") or details.get("format") != catalog.rules.regulation or event.get("verified_regulation") != catalog.rules.regulation or event.get("verified_patch") != catalog.rules.patch:
            rejected["format_conflict_or_nonpublic_event"] += 1
            continue
        finished = event.get("finished_at")
        if not finished or when(finished) > when(cutoff) or not any(row.get("placing") is not None for row in standings):
            rejected["not_final_at_cutoff"] += 1
            continue
        if any(row.get("player2") and row.get("winner") is None for row in pairings):
            rejected["unresolved_pairings"] += 1
            continue
        teams = {}
        for row in standings:
            player = row.get("player")
            if not player or not row.get("decklist"):
                rejected["missing_submitted_sheet"] += 1
                continue
            team = normalize_sheet(catalog, row["decklist"])
            status = validate_team(catalog, team)
            if status.status == "illegal":
                rejected[status.rule_id] += 1
                continue
            teams[player] = sorted(team, key=lambda member: member["species"])
        players = {player: digest(encode(["limitless", player]))[:20] for player in teams}
        reviewed = {str(row["key"]): row for row in event.get("played_matches", ()) if row.get("evidence") and row.get("played") is True}
        matches = []
        for row in pairings:
            key = ":".join(str(row.get(field, "")) for field in ("phase", "round", "table"))
            p1, p2 = row.get("player1"), row.get("player2")
            if not p2 or row.get("winner") not in {p1, p2} or p1 not in teams or p2 not in teams:
                rejected["bye_unplayed_or_missing_pairing_team"] += 1
                continue
            if key not in reviewed:
                rejected["unadjudicated_result"] += 1
                continue
            matches.append({"id": f"{event_id}:{key}", "players": [players[p1], players[p2]], "winner": players[row["winner"]],
                            "granularity": "series", "evidence": reviewed[key]["evidence"]})
        if not teams:
            rejected["no_compatible_sheets"] += 1
            continue
        submitted = [{"player": players[player], "team": team, "team_sha256": digest(encode(team))} for player, team in sorted(teams.items())]
        accepted.append({"id": event_id, "group": event_id, "played_at": finished, "started_at": details["date"], "source": "limitless_tournament_sheet",
                         "platform": details.get("platform"), "sheet_mode": event["sheet_mode"], "patch_evidence": event["patch_evidence"], "sources": source,
                         "players": sorted(players.values()), "submitted_sixes": submitted, "series": matches,
                         "decisions": [{"input": {"species": member["species"]}, "submitted_set": member, "masks": {"equipped_set": True, "submission": False, "outcome": False}} for entry in submitted for member in entry["team"]]})
    return accepted, rejected
