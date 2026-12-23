#!/usr/bin/env python3
"""Pack only declassified inputs plus training labels. Never export world builds/seeds in these JSONL sets."""
import collections, hashlib, json, pathlib, statistics, sys, math
from pathlib import Path
def load(p): return json.loads(p.read_text())
def p95(xs): return sorted(xs)[math.ceil(.95*len(xs))-1] if xs else None
def pack(directory, output):
    directory, output=Path(directory),Path(output)
    output.mkdir(parents=True,exist_ok=True)
    rows=[load(p) for p in directory.glob("public-*.json")]
    assert all(set(x["context"])=={"seat","public_prefix","own_registration","own"} for x in rows)
    rows.sort(key=lambda x:(x["roster_group"],x["context"]["seat"],x["rev"]))
    report={"total":len(rows),"splits":{},"confirmed":None}
    for split in ("train","calibrate","evaluate"):
        group=[x for x in rows if x["split"]==split]
        counts=collections.Counter(str(x["paired_world_kind"]) for x in group)
        abstain=collections.Counter(x["abstain_reason"] or "preferred" for x in group)
        cases=[a for x in group for a in x["labels"]]
        usable=[a for a in cases if a["eligible"]]
        codes=[r for x in group for r in load(directory/f'oracle-{x["id"]}.json').get("teacher",[])]
        n=[r["completed_blocks"] for r in codes]
        ms=[r["elapsed_ms"] for r in codes]
        # Rows are candidate labels + declassified inputs only. Fields such as
        # paired_world_kind/worlds/target/preferred are supervision metadata,
        # NEVER permissible as student inference features.
        f=output/f"{split}.jsonl"
        f.write_text("".join(json.dumps(x,separators=(',',':'))+"\n" for x in group))
        report["splits"][split]={"positions":len(group),"independent_synthetic_groups":len({x["roster_group"] for x in group}),"alternate_types":counts,"gates":abstain,"evaluated_intersection":len(cases),"usable_labels":len(usable),"unknown_legal_actions":sum(x.get("unknown_count",len(x["legal"])) if x.get("unknown_count") is not None else len(x["legal"]) for x in group),
                                "world_runs":len(codes),"matched_blocks":sum(n),"blocks_median":statistics.median(n) if n else None,"terminal_rollouts":sum(r["terminal_rollouts"] for r in codes),"unpaired_terminal_rollouts":sum(r["unpaired_terminal_rollouts"] for r in codes),"native_calls":sum(r["native_calls"] for r in codes),"rollout_repairs":sum(r["rollout_repairs"] for r in codes),"elapsed_sum_ms":sum(ms),"elapsed_median_ms":statistics.median(ms) if ms else None,"elapsed_p95_ms":p95(ms),"wall_returns_after_18s":sum(v>=18000 for v in ms),"sha256":hashlib.sha256(f.read_bytes()).hexdigest()}
    c=[load(p) for p in directory.glob("confirm-*.json")]
    report["confirmation"]={}
    for split in ("train","calibrate","evaluate"):
        g=[x for x in c if x["split"]==split]
        paired=[v for x in g for v in x["worlds"]]
        report["confirmation"][split]={"cases":len(g),"confirmed":sum(x["confirmed"] for x in g),"conflicts":sum(x["conflict"] for x in g),"paired_continuations":sum(v["paired_samples"] for v in paired),"anchor_points":sum(v["anchor"] for v in paired),"alternative_points":sum(v["alternative"] for v in paired),"native_repairs":sum(y["repairs"] for v in paired for p in v["pairs"] for y in (p["anchor"],p["alternative"]))}
    (output/"summary.json").write_text(json.dumps(report,indent=2)+"\n")
if __name__=="__main__":pack(*sys.argv[1:])
