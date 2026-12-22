"""Pool only complete, identically configured offline tournament decision strata.

Two seeds share the same three rosters. The bootstrap resamples rosters, not turns.
The output contains a whitelist of simulated measurements, no source sheets or weights.
"""
import argparse
import gzip
import json
from pathlib import Path
from itertools import product
from statistics import mean
from report_practice_lean_trial import summarize, percentile

SEEDS = (63301, 63349)
ROSTERS = ["arena7", "fight114", "arena8"]
PANEL = "787bf921905ff2a41364fe6b5c41e94132d08c50e7c40197c6670c8df9bd8ec5"


def gather(paths):
    verified = []
    for path in paths:
        c = json.loads((path / "contract.json").read_text())
        if (c["panel_sha256"], c["rosters"], c["seats"], c["arms"], c["deadline_ms"], c["budget"]) != (
                PANEL, ROSTERS, [1, 2], ["baseline", "expanded", "lean"], 5000, 8192):
            raise ValueError("Unexpected tournament protocol")
        rows = [json.loads(f.read_bytes()) for f in sorted(path.glob("*.json")) if f.name != "contract.json"]
        if len(c["seeds"]) != 1:
            raise ValueError("Expect one separate stratum per seed")
        summarize(c, rows)  # Enforce complete product, consistent clocks and native outcomes.
        verified.append((c, rows))
    if sorted(c["seeds"][0] for c, _ in verified) != list(SEEDS):
        raise ValueError("Require both preregistered independent seeds exactly once")
    stripped = lambda c: {k:v for k,v in c.items() if k != "seeds"}
    if stripped(verified[0][0]) != stripped(verified[1][0]):
        raise ValueError("Model, runner or protocol changed")
    common = {**verified[0][0], "seeds": list(SEEDS)}
    public = []
    for c, rows in verified:
        for r in rows:
            keep = {k:r[k] for k in ("cell","opponent","arm","status","outcome","seat","seed","turns","deadline_ms","budget")}
            keep["decisions"] = [{k:d[k] for k in ("turn","stage","first_valid_ms","total_ms","clock_expired",
                                                  "fallback","nodes","lower_bound_nodes")} for d in r["decisions"]]
            public.append(keep)
    public.sort(key=lambda r:(r["opponent"],r["seed"],r["seat"],r["arm"]))
    return common, public


def report(common, public):
    out = summarize(common, public)
    out["by_seed"] = {seed:summarize({**common,"seeds":[seed]}, [r for r in public if r["seed"] == seed])["by_arm"]
                      for seed in SEEDS}
    diff = [a["lean"]-a["expanded"] for a in out["score_by_roster"].values()]
    reps = [mean(resample) for resample in product(diff,repeat=len(diff))]
    out["lean_minus_expanded"] = {"paired_score_delta":mean(diff),
                                 "descriptive_roster_bootstrap":[percentile(reps,.025),percentile(reps,.975)]}
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--runs", type=Path, nargs=2)
    g.add_argument("--evidence", type=Path)
    p.add_argument("--export", type=Path)
    args = p.parse_args()
    if args.runs:
        common, rows = gather(args.runs)
    else:
        with gzip.open(args.evidence, "rt",encoding="utf-8") as f:
            common = json.loads(next(f))
            rows = [json.loads(line) for line in f]
        if common["panel_sha256"] != PANEL or common["seeds"] != list(SEEDS) or common["rosters"] != ROSTERS:
            raise ValueError("Invalid published cohort")
    result = report(common,rows)
    if args.export:
        with args.export.open("xb") as target, gzip.GzipFile(filename="",fileobj=target,mode="wb",mtime=0) as f:
            for r in [common,*rows]:
                f.write((json.dumps(r,separators=(",",":"),allow_nan=False)+"\n").encode())
    print(json.dumps(result,indent=2,allow_nan=False))


if __name__ == "__main__":
    main()
