"""Versioned raw choice grammar from own request only, for offline M-D.

This is deliberately not an omniscient legal-mask reader. Explicit target
locations (including empty slots) are preserved. Unsupported request states
fail closed. Cross-check this menu's sets against native accepted commands.
"""
from itertools import permutations, product

SCHEMA = "md-7aa-own-request-raw-menu-v1"


class UnsupportedRequest(RuntimeError):
    pass


def fainted(mon):
    return mon.get("condition", "").endswith(" fnt")


def locations(move_target, slot):
    ally = -2 if slot == 0 else -1
    self_loc = -1 - slot
    if move_target in ("normal", "any"):
        return [ally, 1, 2]
    if move_target == "adjacentFoe":
        return [1, 2]
    if move_target == "adjacentAlly":
        return [ally]
    if move_target == "adjacentAllyOrSelf":
        return [ally, self_loc]
    # Targetless spread, self, field, random-normal and other requests.
    return [None]


def raw_menu(request):
    if request.get("wait") is True:
        return []
    mons = request.get("side", {}).get("pokemon")
    if not isinstance(mons, list) or not 2 <= len(mons) <= 6:
        raise UnsupportedRequest("missing own side")
    if request.get("teamPreview"):
        take = request.get("maxChosenTeamSize")
        if take != 4 or len(mons) != 6:
            raise UnsupportedRequest("not M-D pick four")
        return sorted("team " + "".join(map(str, order)) for order in permutations(range(1, 7), take))
    bench = [i + 1 for i, mon in enumerate(mons) if not mon["active"] and not fainted(mon)]
    forced = request.get("forceSwitch")
    if forced is not None:
        if len(forced) != 2 or not any(forced):
            raise UnsupportedRequest("unexpected forced slots")
        reviving = [i for i, needed in enumerate(forced) if needed and mons[i].get("reviving")]
        if reviving:
            if sum(forced) != 1 or len(reviving) != 1:
                raise UnsupportedRequest("joint revival/replacement not yet qualified")
            targets = [i + 1 for i, m in enumerate(mons) if fainted(m)]
            opts = [f"switch {i}" for i in targets]
            if not bench:
                opts.append("pass")
            if not opts:
                raise UnsupportedRequest("revival without any target")
            rows=[]
            for x in opts:
                commands=["pass", "pass"]
                commands[reviving[0]]=x
                rows.append(", ".join(commands))
            return sorted(set(rows))
        need = min(len(bench), sum(forced))
        slots = [([f"switch {j}" for j in bench]+["pass"] if f else ["pass"]) for f in forced]
        out=[]
        for rows in product(*slots):
            switches=[r for r in rows if r.startswith("switch ")]
            if len(switches)==need and len(set(switches))==need:
                out.append(", ".join(rows))
        if not out:
            raise UnsupportedRequest("no forced replacement")
        return sorted(set(out))
    active = request.get("active")
    if not isinstance(active,list) or len(active)!=2:
        raise UnsupportedRequest("not doubles move request")
    slots=[]
    for i, state in enumerate(active):
        if state is None or fainted(mons[i]) or mons[i].get("commanding"):
            slots.append(["pass"])
            continue
        opts=[]
        mega=[""]
        if state.get("canMegaEvo"):
            mega.append(" mega")
        if state.get("canMegaEvoX"):
            mega.append(" megax")
        if state.get("canMegaEvoY"):
            mega.append(" megay")
        if any(state.get(x) for x in ("canTerastallize","canDynamax","canZMove")):
            raise UnsupportedRequest("not Champions Mega-only request")
        for num,move in enumerate(state.get("moves",[]),1):
            if move.get("disabled"):
                continue
            for loc in locations(move.get("target"), i):
                for gimmick in mega:
                    opts.append("move "+str(num)+(f" {loc}" if loc is not None else "")+gimmick)
        if not state.get("trapped"):
            opts += [f"switch {i}" for i in bench]
        if not opts:
            raise UnsupportedRequest("no move option")
        slots.append(opts)
    out=[]
    for rows in product(*slots):
        switches=[x for x in rows if x.startswith("switch ")]
        if len(switches)!=len(set(switches)):
            continue
        if sum(x.endswith((" mega"," megax"," megay")) for x in rows)>1:
            continue
        out.append(", ".join(rows))
    if not out:
        raise UnsupportedRequest("empty menu")
    return sorted(set(out))
