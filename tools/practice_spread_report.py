"""Check matched, completed native M-D games; summarize outage studies separately."""
import argparse
import gzip
import json
from collections import Counter
from itertools import product
from math import ceil
from pathlib import Path


IDS = ("progress-2", "progress-6", "progress-3", "progress-5")


def quantile(xs, p):
    return round(sorted(xs)[ceil(p * len(xs)) - 1], 2) if xs else None


def summarize(games, mode):
    intermittent = mode != "total"
    ids = ("recovery-top-6", "recovery-top-3", "recovery-top-1", "recovery-top-4") if mode == "sealed" else ("recovery-top-3", "recovery-tailwind", "recovery-top-2", "recovery-top-4") if mode == "confirm" else ("progress-2",) if mode == "repair" else IDS
    seeds = (64217, 64709) if mode == "sealed" else (62971, 63529) if mode == "confirm" else (61943, 62311) if mode == "first-two" else (61943,)
    by = {(g["id"], g["seed"], g["seat"], g["arm"]): g for g in games}
    assert len(by) == len(games) and set(by) == set(product(ids, seeds, (0, 1), ("stock", "reserve")))
    for g in games:
        assert g["replay"] and len(g["hash"]) == 64 and g["score"] in (0, .5, 1)
        assert g["deadline_ms"] == (3000 if intermittent else 150)
        ds = g["study"]["decisions"]
        assert len(ds) == len(g["policy"])
        for i, (d, r) in enumerate(zip(ds, g["policy"])):
            assert bool(d["kind"]) == r["fall"]
            if d["actor_timeout"]:
                assert d["kind"] and d["native"] == 0
                assert not intermittent or i < 2
            if d["kind"] == "public-spread-reserve":
                assert d["changed"] and r["first"] is None
    out = {}
    for mode in ("stock", "reserve"):
        gs = [g for g in games if g["arm"] == mode]
        ds = [d for g in gs for d in g["study"]["decisions"]]
        out[mode] = {
            "wins": sum(g["score"] == 1 for g in gs), "draws": sum(g["score"] == .5 for g in gs),
            "games": len(gs), "decisions": len(ds), "fallbacks": sum(bool(d["kind"]) for d in ds),
            "by_roster_points": {i: sum(g["score"] for g in gs if g["id"] == i) for i in ids},
            "kind": dict(Counter(d["kind"] or "computed" for d in ds)),
            "injected_silent_cutoffs": sum(d["actor_timeout"] for d in ds),
            "final_deadline_misses": sum(d["deadline_missed"] for d in ds),
            "actor_first_p50_p95_ms": [quantile([d["first"] for g in gs for d in g["policy"] if d["first"] is not None], p) for p in (.5, .95)],
            "backup_ready_p50_p95_ms": [quantile([d["available"] for d in ds if d["available"] is not None], p) for p in (.5, .95)],
            "final_p50_p95_ms": [quantile([d["final"] for d in ds], p) for p in (.5, .95)],
            "tested_alternative": sum(d.get("reason") == "compared current-HP spread threat" for d in ds),
            "cpu_seconds_full_matches": round(sum(g["cpu_ms"] for g in gs)/1000, 2),
            "opponent_fallbacks": sum(d["fall"] for g in gs for d in g["opponent"]),
            "opponent_decisions": sum(len(g["opponent"]) for g in gs),
        }
    diff = [(out["reserve"]["by_roster_points"][r] - out["stock"]["by_roster_points"][r]) / (2 * len(seeds)) for r in ids]
    boot = [sum(row) / len(row) * 100 for row in product(diff, repeat=len(diff))]
    return dict(arms=out, points_difference_pct=round(sum(diff)/len(diff)*100, 2),
                roster_bootstrap_95_pct=[quantile(boot, p) for p in (.025, .975)],
                compared_games=len(by)//2, replay_verified=len(games), transcript_changes=sum(
                    by[k]["hash"] != by[(*k[:3], "stock")]["hash"] for k in by if k[3] == "reserve"))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--mode", choices=("first-two", "confirm", "sealed", "repair", "total"), default="total")
    p.add_argument("files", nargs="+", type=Path)
    a = p.parse_args()
    rows = []
    for f in a.files:
        with (gzip.open(f, "rt", encoding="utf8") if f.suffix == ".gz" else f.open(encoding="utf8")) as src:
            rows.extend(json.loads(line) for line in src)
    print(json.dumps(summarize(rows, a.mode), indent=2))
