"""Independent read-only audit of the frozen 48-cell route acceptance wave.

Does not run or modify a match or reinterpret an absent/censored outcome.
"""
import argparse
import gzip
import hashlib
import json
import math
import statistics
from pathlib import Path

from recovery_availability_report import report, read

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / "tests/fixtures/competitive/md-recovery-panel-v1.json").read_bytes())
SEEDS = (60317, 61031)
ROLES = ("trainer", "opponent")
ARMS = ("stock", "stable")


def plan():
    rows = [r for r in META["rosters"] if r["primary"] == "top"]
    if len(rows) != 6 or len({r["event"] for r in rows}) != 6:
        raise ValueError("Expected six high-placing independent source events")
    out = []
    for i, r in enumerate(rows):
        for j, seed in enumerate(SEEDS):
            for k, role in enumerate(ROLES):
                for arm in ARMS[::-1] if (i+j+k) % 2 else ARMS:
                    out.append(dict(roster=r["id"], event=r["event"], seed=seed,
                                    role=role, arm=arm, bring=r["orders"][(i+j) % 2]))
    return out


def key(r):
    return tuple(r[k] for k in ("roster", "seed", "role", "arm"))


def dist(values):
    return ({"n":len(values), "p50":statistics.median(values),
             "p95":sorted(values)[math.ceil(.95*len(values))-1]} if values
            else {"n":0, "p50":None, "p95":None})


def require(ok, why):
    if not ok:
        raise ValueError(why)


def audit(header, rows, attempts, check_sources=False, allow_incomplete=False):
    expected = plan()
    require(header["plan"] == expected and header["panel_sha"] == META["sha256"], "Prospective schedule mismatch")
    require(header["ids"] == [r["id"] for r in META["rosters"] if r["primary"]=="top"]
            and tuple(header["seeds"])==SEEDS and tuple(header["arms"])==ARMS
            and tuple(header["roles"])==ROLES, "Prospective source IDs or policy schedule mismatch")
    require(header["gate"] == {"service_delta_min":.1, "zero_call_miss_ratio_max":.5, "nonworse_service":True,
                               "nonworse_wins":True,"zero_integrity_failures":True,"corroboration_required":True},
            "Prospective route gate changed")
    sources=header["source_hashes"]
    require(all(f in sources for f in ("tools/recovery_availability_slots.cjs","tools/recovery_availability_bot.cjs",
                                         "tools/recovery_actor.cjs","tools/recovery_decision.cjs","tools/offline_arena.cjs")),
            "Required source lock absent")
    if check_sources:
        for name,digest in sources.items():
            p=ROOT/name
            require(p.is_relative_to(ROOT) and p.resolve().is_relative_to(ROOT.resolve()),"Source path escapes checkout")
            raw=p.read_bytes()
            if p.suffix.lower() in (".cjs",".js",".py",".json",".toml",".txt"):
                raw=raw.replace(b"\r\n",b"\n")
            require(hashlib.sha256(raw).hexdigest()==digest,"Committed source drift: "+name)
    bykey={key(p):p for p in expected}
    # Every attempted first cell has one fsynced START; a terminal row has
    # exactly one matching end marker. A process interrupted between these
    # records remains unscored, including when the match may have reached end.
    starts,ends={},{}
    for a in attempts:
        k=key(a)
        require(k in bykey and all(a[x]==v for x,v in bykey[k].items()) and a["attempt"]==1,"Unknown attempt")
        if a["status"]=="started":
            require(k not in starts,"Duplicate first start");starts[k]=a
        elif a["status"] in ("complete","failed"):
            require(k in starts and k not in ends,"Unpaired/duplicate attempt end");ends[k]=a
        else:raise ValueError("Unknown attempt status")
    rowmap={key(r):r for r in rows}
    require(len(rowmap)==len(rows),"Duplicate terminal rows")
    for k,r in rowmap.items():
        require(k in starts and r["attempt"]==1 and all(r[x]==v for x,v in bykey[k].items()),"Terminal row without registered first attempt")
        # A checkpoint may arrive after its row but before the following end
        # marker. That is partial operational evidence, not a complete trial.
        if k in ends:
            require((ends[k]["status"]=="complete")==bool(r["complete"] and r["replay_verified"]),"Attempt/terminal status mismatch")
    require(set(ends)<=set(rowmap),"Attempt ended without a terminal/failed row")
    if len(rows)!=48 or len(starts)!=48 or len(ends)!=48 or any(not r["complete"] or not r["replay_verified"] for r in rows):
        if not allow_incomplete:raise ValueError("All 48 verified first-attempt rows and end markers required")
        return {"recorded":len(rows),"starts":len(starts),"ends":len(ends),
                "verified_terminal":sum(r["complete"] and r["replay_verified"] for r in rows),
                "failed":sum(not r["complete"] or not r["replay_verified"] for r in rows),
                "pending_or_interrupted":len(set(starts)-set(ends)), "promotion_gate":False}
    native=report(header,rows)
    warm={}
    opening_diff=0
    for arm in ARMS:
        chosen=[r for r in rows if r["arm"]==arm]
        warm[arm]={slot:dist([r["setup"][slot]["warm_wait_ms"] for r in chosen
                              if isinstance(r["setup"].get(slot),dict) and "warm_wait_ms" in r["setup"][slot]])
                   for slot in ("actor","verifier")}
        for r in chosen:
            for d in r["decisions"]:
                require(type(d["native_calls"]) is int and 0<=d["native_calls"]<=480,"Noninteger native use")
                require(math.isfinite(d["final_ms"]) and d["final_ms"]>=0,"Invalid final clock")
                if d["first_valid_ms"] is not None:
                    require(math.isfinite(d["first_valid_ms"]) and 0<=d["first_valid_ms"]<3000
                            and d["first_valid_ms"]<=d["final_ms"],"Accepted late/invalid first return")
                if r["arm"]=="stable":
                    for slot in ("actor","verifier"):
                        if d.get(slot+"_preserved_undispatched"):
                            require(not d.get(slot+"_dispatch_attempted") and not d.get(slot+"_input_posted")
                                    and d.get(slot+"_native_calls")==0,"Preserved a dispatched stage")
                        if d.get(slot+"_running_retired"):
                            require(d.get(slot+"_input_posted") is True,"Unposted job marked running-retired")
            if arm=="stock":
                k=key({**r,"arm":"stable"});other=rowmap[k]
                require(r["preview_commands"]==other["preview_commands"],"Different paired preview")
                opening_diff+=r["decisions"][0]["command_sha"]!=other["decisions"][0]["command_sha"]
    stable=native["arms"]["stable"]
    init_timeouts_observed=sum(stable[s+"_setup_timeouts_total"] for s in ("actor","verifier"))
    return {"verified_first_attempts":48,"exact_grid_verified":True,"source_hashes_checked":check_sources,
            "paired_first_command_differences":opening_diff,"paired_first_commands":24,
            "warmup_slot_ms":warm,"stable_initialization_timeouts_observed_at_move_returns":init_timeouts_observed,
            "stock_exact_internal_initialization_timeout_count":None,
            "preregistered_gate_met":native["gate_met"],
            "operational_adoption_possible_pending_independent_review":bool(native["gate_met"] and not init_timeouts_observed),
            "automatic_promotion":False,
            "limits":["Opening command hashes compare the first move request only; later states may diverge.",
                      "Stable initialization-timeout counters are sampled at move returns; stock does not expose an exact comparator.",
                      "The process accounting is reaped child-tree CPU, not total OS/device CPU. A hard process-group timeout alone cannot prove retirement of a separately detached auxiliary child; failed/unverified attempts never pass the gate."]}


def attempts_read(file):
    op=gzip.open if file.suffix==".gz" else open
    with op(file,"rt",encoding="utf-8") as f:return [json.loads(x) for x in f if x.strip()]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("campaign",type=Path);p.add_argument("attempts",type=Path)
    p.add_argument("--check-sources",action="store_true");p.add_argument("--allow-incomplete",action="store_true")
    a=p.parse_args();print(json.dumps(audit(*read(a.campaign),attempts_read(a.attempts),a.check_sources,a.allow_incomplete),indent=2))


if __name__=="__main__":main()
