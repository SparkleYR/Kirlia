"""Verify the complete paired development campaigns. No player data or inference."""
from __future__ import annotations

import argparse
from collections import Counter
from itertools import product
import gzip
import json
from math import ceil
from pathlib import Path

ROSTERS = ("snow-1", "commander-1", "trick-room-1", "rain-1")
ARMS = {"plan-challenger": (43109, 43112), "terminal-gate": (43141, 43173)}


def q(data, f):
    if not data:
        return None
    return sorted(data)[ceil(len(data) * f) - 1]


def summarize(rows, arm):
    seeds = ARMS[arm]
    expected = set(product(ROSTERS, seeds, ("trainer", "opponent"), ("actor", arm)))
    lookup = {(g["roster"], g["seed"], g["role"], g["arm"]): g for g in rows}
    assert len(rows) == len(expected) and set(lookup) == expected, "incomplete or duplicate cells"
    for g in rows:
        assert g.get("replay_verified") is True and g["score"] in (0, .5, 1)
        assert g["turns"] >= 1 and g["decisions"] and len(g["hash"]) == 64
        assert g["bring"] == ("1234" if g['seed'] == seeds[0] else "1256")
        for d in g["decisions"]:
            assert 0 <= d["calls"] <= 480 and (d["first"] is None or d["first"] < 3000)
    scores = {mode: {} for mode in ("actor", arm)}
    for mode, stats in scores.items():
        games = [g for g in rows if g["arm"] == mode]
        dec = [d for g in games for d in g["decisions"]]
        first = [d["first"] for d in dec if d["first"] is not None]
        final = [d["final"] for d in dec]
        assert all(d["first"] is not None or d["fallback"] for d in dec)
        stats.update(games=len(games), score=sum(g["score"] for g in games), draws=sum(g["score"] == .5 for g in games),
                     rosters={r: sum(g["score"] for g in games if g["roster"] == r) for r in ROSTERS},
                     decisions=len(dec), generic=sum(d["fallback"] for d in dec), expired=sum(d["expired"] for d in dec),
                     native_calls=sum(d["calls"] for d in dec), changed=sum(d["changed"] for d in dec),
                     grids_accepted=sum(bool(d["progress"]) for d in dec),
                     first_median_p95_ms=[round(q(first, f), 2) for f in (.5, .95)],
                     final_median_p95_ms=[round(q(final, f), 2) for f in (.5, .95)],
                     full_game_cpu_s=round(sum(g["cpu_ms"] for g in games)/1000, 2),
                     worker_completions=dict(Counter(d.get("completion") or "unrecorded" for d in dec)))
    diffs = [(scores[arm]["rosters"][r] - scores["actor"]["rosters"][r]) / 4 for r in ROSTERS]
    draws = [100 * sum(v) / len(v) for v in product(diffs, repeat=len(diffs))]
    pairs = [(g, lookup[(g["roster"], g["seed"], g["role"], "actor")]) for g in rows if g["arm"] == arm]
    return dict(arms=scores, paired_points=100*sum(diffs)/len(diffs), roster_bootstrap_95_points=[q(draws, .025), q(draws, .975)],
                same_native_outcome=sum(a["score"] == b["score"] for a,b in pairs),
                identical_transcript=sum(a["hash"] == b["hash"] for a,b in pairs))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--v1", type=Path); p.add_argument("--v2", type=Path); p.add_argument("--save", type=Path)
    p.add_argument("--read", type=Path); args=p.parse_args()
    if args.read:
        if args.v1 or args.v2 or args.save:
            p.error("--read is separate from import")
        with gzip.open(args.read, "rt",encoding="utf-8") as f:
            payload=json.load(f)
        assert payload["schema"] == 1
    else:
        if not args.v1 or not args.v2:
            p.error("need both --v1 DIR --v2 DIR")
        payload={"schema":1, "studies":{}}
        for arm, folder in zip(ARMS,(args.v1,args.v2)):
            rows=[]
            for path in sorted(folder.glob("*.jsonl")):
                rows.extend(json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l)
            payload["studies"][arm]=rows
    assert set(payload["studies"]) == set(ARMS)
    summary={k:summarize(v,k) for k,v in payload["studies"].items()}
    if args.save:
        with args.save.open("xb") as out:
            out.write(gzip.compress(json.dumps(payload,sort_keys=True,separators=(",",":")).encode(),mtime=0))
    print(json.dumps(summary,indent=2,sort_keys=True))


if __name__ == "__main__":
    main()
