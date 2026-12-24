"""Audited declassification boundary; no native or Rust simulator objects."""
from dataclasses import dataclass
import json
from menu import SCHEMA,raw_menu

VIEW_VERSION="md-teacher-public-view-v1"

def _id(x):
    return ''.join(ch for ch in str(x or '').lower() if ch.isalnum())

def public_prefix(lines):
    # Header ordering differs. Retain visible preview species and public battle
    # events, strip only pre-start bookkeeping plus timestamp/empty lines. Never
    # read omniscient, split, private request or player opponent-request channels.
    result=[]
    started=False
    for line in lines:
        if not line or line=='|' or line.startswith('|t:|'):
            continue
        if line.startswith(('|split|','|request|','|sideupdate|','|updatepoke|','|choice|')):
            raise ValueError("private protocol line in public prefix")
        if line=='|start':
            started=True
        if started or line.startswith('|poke|'):
            result.append(line)
    return result

def own_request(req,seat):
    # Copy a narrow own-side schema; caller must use that seat's request only.
    if not isinstance(req,dict) or req.get("side",{}).get("id") != f"p{seat+1}":
        raise ValueError("not this player's request")
    side=req["side"]
    mons=[]
    for m in side["pokemon"]:
        x={k:m.get(k) for k in ("ident","details","condition")}
        for k in ("active","commanding","reviving"):
            x[k]=bool(m.get(k))
        x["item"]=_id(m.get("item"));x["ability"]=_id(m.get("ability"));x["baseAbility"]=_id(m.get("baseAbility"))
        x["stats"]={k:int(v) for k,v in m.get("stats",{}).items()}
        x["moves"]=[_id(mv) for mv in m.get("moves",[])]
        mons.append(x)
    out={"side":{"id":side["id"],"pokemon":mons}}
    for k in ("wait","teamPreview"):
        if req.get(k):out[k]=True
    if "maxChosenTeamSize" in req:
        out["maxChosenTeamSize"]=req["maxChosenTeamSize"]
    if "forceSwitch" in req:
        out["forceSwitch"]=[bool(x) for x in req["forceSwitch"]]
    if "active" in req:
        slots=[]
        for s in req["active"]:
            if s is None:
                slots.append(None);continue
            slot={"moves":[{"id":_id(m.get("id",m.get("move"))),"target":m.get("target"),"pp":m.get("pp"),"maxpp":m.get("maxpp"),"disabled":bool(m.get("disabled"))} for m in s.get("moves",[])]}
            for k in ("trapped","maybeTrapped","canMegaEvo","canMegaEvoX","canMegaEvoY","canTerastallize","canDynamax","canZMove"):
                if s.get(k):slot[k]=True
            slots.append(slot)
        out["active"]=slots
    return out

@dataclass(frozen=True,slots=True)
class SeatView:
    seat:int
    turn:int
    request:dict
    menu:tuple
    prefix:tuple
    version:str=VIEW_VERSION
    menu_schema:str=SCHEMA

    def fingerprint(self):
        return json.dumps({"seat":self.seat,"turn":self.turn,"request":self.request,"menu":self.menu,"prefix":self.prefix,"version":self.version,"menu_schema":self.menu_schema},sort_keys=True,separators=(',',':'),ensure_ascii=False)

def snapshot(req,seat,turn,spectator):
    normalized=own_request(req,seat)
    return SeatView(seat,turn,normalized,tuple(raw_menu(normalized)),tuple(public_prefix(spectator)))
