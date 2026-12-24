"""Offline paired tournament support challenge; no phone recordings are read."""
import argparse, gzip, itertools, json, math, statistics
from collections import Counter
from pathlib import Path

ARMS = ("actor", "support")
POS = ("progress-2", "recovery-tailwind", "recovery-top-3", "recovery-trickroom")
NEG = "progress-6"
SEEDS = {7147, 28397}

def q(values, p):
    values = sorted(values)
    return values[math.ceil(p * len(values)) - 1] if values else None

def distribution(xs):
    # Tiny samples: enumerate the exact nonparametric roster bootstrap.
    return [round(100 * q(v, p), 1) for p in (.025, .975)] if (v := [
        statistics.mean(sample) for sample in itertools.product(xs, repeat=len(xs))]) else []

def summarize(rows, wanted, crossed=False):
    subset = [r for r in rows if r["id"] in wanted]
    seeds = {11483, 59221} if crossed else SEEDS
    orders = (0, 1) if crossed else (None,)
    cells = {(r["id"], r["seed"], r.get("order"), r["seat"], r["arm"]): r for r in subset}
    expected = set(itertools.product(wanted, seeds, orders, (0, 1), ARMS))
    if len(subset) != len(cells) or set(cells) != expected or not all(r.get("replay") is True for r in subset):
        raise ValueError("Incomplete, duplicated or unreplayed first-attempt panel")
    stats = {}
    for arm in ARMS:
        z = [r for r in subset if r["arm"] == arm]
        d = [x for r in z for x in r["policy"]]
        valid = [r["first"] for r in d if r["first"] is not None]
        screens = [s for r in z for s in r["study"]["screens"]]
        stats[arm] = dict(wins=sum(r["score"] for r in z), games=len(z), decisions=len(d),
                          fallback=sum(x["fall"] for x in d), expired=sum(x["expired"] for x in d),
                          first_ms=[round(float(statistics.median(valid))), round(q(valid,.95))],
                          final_ms=[round(float(statistics.median(x["final"] for x in d))), round(q([x["final"] for x in d],.95))],
                          native_calls=sum(x["calls"] for x in d),
                          cpu_s_per_game=round(statistics.mean(r["cpu_ms"] for r in z)/1000,2),
                          screens=len(screens),encore_screens=sum(x["encore_targets"]>0 for x in screens),
                          fake_screens=sum(x["fake_targets"]>0 for x in screens), overrides=sum(x["changed"] for x in d),
                          forced_opponent_encores=sum(r["study"].get("opponent_overrides",0) for r in z),
                          events=dict(sum((Counter(r["study"]["counts"]) for r in z),Counter())),
                          reasons=dict(Counter(x for r in z for x in r["study"]["reasons"])))
    by_roster={}; flipped=changed_open=0
    for rid in wanted:
        p=[(cells[rid,seed,o,seat,"actor"],cells[rid,seed,o,seat,"support"]) for seed,o,seat in itertools.product(seeds,orders,(0,1))]
        if any(a["bring"]!=b["bring"] or a["encore_sheet"]!=b["encore_sheet"] for a,b in p):
            raise ValueError("Unmatched bring or sheet")
        by_roster[rid]=[sum(x["score"] for x in t) for t in zip(*p)]
        flipped+=sum(a["score"]!=b["score"] for a,b in p)
        changed_open+=sum(a["early"][0]["cmd"]!=b["early"][0]["cmd"] for a,b in p)
    deltas=[(b-a)/(2*len(orders)*len(seeds)) for a,b in by_roster.values()]
    return dict(arms=stats,by_roster=by_roster,changed_openings=changed_open,changed_results=flipped,
                paired_delta_pp=round(statistics.mean(deltas)*100,1),
                illustrative_roster_interval_pp=distribution(deltas) if len(wanted)>1 else None)

def load(paths):
    out=[]
    for p in paths:
        with (gzip.open(p,"rt") if p.suffix==".gz" else open(p)) as h:
            out.extend(json.loads(l) for l in h if l.strip())
    return out

if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument("data",type=Path,nargs="+")
    rows=load(ap.parse_args().data)
    reports = {}
    keys = {(r.get("projection_sha256","original-aff6f10"),r.get("opponent_policy","actor"),bool(r.get("crossed"))) for r in rows}
    for projection,policy,crossed in sorted(keys):
        group = [r for r in rows if r.get("projection_sha256","original-aff6f10")==projection and r.get("opponent_policy","actor")==policy and bool(r.get("crossed"))==crossed]
        name=projection[:16]+"/"+policy+("/crossed" if crossed else "/paired")
        reports[name]={"Encore registrations": summarize(group,POS,crossed)}
        if not crossed:
            reports[name]["negative control"] = summarize(group,[NEG])
    print(json.dumps(reports,indent=2))
