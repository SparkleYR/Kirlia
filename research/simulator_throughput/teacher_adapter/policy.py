"""Frozen lightweight research policy over one SeatView only.

Not an esports model: deterministic coverage and availability comparator.
No simulator object, opposing request/registration or future RNG input.
"""
import hashlib,re
from public_view import SeatView

POLICY_VERSION="public-teacher-frozen-rule-v1"
GUARD={"protect","detect","wideguard","quickguard"}
TEMPO={"tailwind","trickroom","auroraveil","reflect","lightscreen","followme","ragepowder","partingshot","swordsdance","calmmind","nastyplot","dragondance"}
TACTICAL={"fakeout","grassyglide","bulletpunch","suckerpunch","iceshard","aquajet","extremespeed","firstimpression"}

def _noise(salt,view,part):
    raw=hashlib.sha256(f"{POLICY_VERSION}:{salt}:{view.seat}:{view.turn}:{part}".encode()).digest()
    return int.from_bytes(raw[:2],"big")/65536

def select(view:SeatView,salt:int):
    if not view.menu:
        raise ValueError("No public raw command")
    r=view.request
    if r.get("teamPreview"):
        options=["team 1234","team 1243","team 1256","team 1265"]
        cmd=options[(salt+view.seat)%len(options)]
        if cmd not in view.menu:raise ValueError("Unexpected preview menu")
        return cmd
    if r.get("forceSwitch"):
        return max(view.menu,key=lambda c:(_noise(salt,view,c),c))
    def score(cmd):
        total=0.
        for i,x in enumerate(cmd.split(", ")):
            if x=="pass":continue
            if x.startswith("switch "):
                total += (5 if (view.turn+i+salt)%7==0 else -5) + _noise(salt,view,x)
                continue
            m=re.match(r"^move (\d+)(?: (-?[12]))?(?: (mega(?:x|y)?))?$",x)
            if not m:raise ValueError("unexpected raw option")
            move=r["active"][i]["moves"][int(m.group(1))-1]["id"]
            n=4
            if move in GUARD:n=10 if (view.turn+i+salt)%4==0 else 0
            elif move in TEMPO:n=12 if view.turn==1 or (view.turn+salt)%5==2 else 1
            elif move in TACTICAL:n=7
            elif move=="revivalblessing":n=45 if any(p["condition"].endswith(" fnt") for p in r["side"]["pokemon"]) else -12
            elif move=="encore":n=7 if view.turn>1 and view.turn%3==0 else 0
            if m.group(2) and int(m.group(2))<0 and move not in GUARD|TEMPO and move not in {"helpinghand","heal pulse","pollenpuff"}:n-=20
            if m.group(3):n+=22
            total+=n+_noise(salt,view,x)
        return total
    return max(view.menu,key=lambda x:(score(x),x))
