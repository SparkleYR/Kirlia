"""Describe the cached M-C move predictor's blind spots on its original test games."""
import hashlib
import json
from collections import Counter
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src/python"))
from kirlia.advisor import LiveAdvisor
from kirlia.replay_learning import ReplayMoveModel, examples


def main():
    directory = ROOT / "out/meta"
    artifact = (directory / "replay-model.json").read_bytes()
    report = json.loads((ROOT / "src/python/kirlia/resources/replay-evaluation.json").read_text())
    if hashlib.sha256(artifact).hexdigest() != report["artifact_sha256"]:
        raise ValueError("Cached training artifact differs from the packaged evaluation")
    model = json.loads(artifact)
    predictor = ReplayMoveModel(model)
    advisor = LiveAdvisor(ROOT / "out/champions.db")
    counts = Counter()
    by_category = {"status": Counter(), "damaging": Counter()}
    for entry in model["source_manifest"]:
        if entry["split"] != "test":
            continue
        path = directory / "replays" / (entry["id"] + ".json")
        replay = json.loads(path.read_text(encoding="utf-8"))
        if hashlib.sha256(replay["log"].encode()).hexdigest() != entry["sha256"]:
            raise ValueError(f"Replay differs from the training manifest at {path.name}")
        counts["games"] += 1
        after_first_turn = replay["log"].partition("|turn|")[2].splitlines()
        for event in ("switch", "cant", "faint"):
            counts["games_with_" + event] += any(line.startswith(f"|{event}|") for line in after_first_turn)
        counts["games_with_rock_slide"] += any(
            line.startswith("|move|") and line.split("|")[3] == "Rock Slide" for line in after_first_turn
        )
        for row in examples(replay, advisor.data["species"]):
            species, move, context = row["species"], row["move"], row["context"]
            pool = [m for m in advisor.data["species"][species]["learnset"] if m in advisor.data["moves"]]
            scores = predictor.distribution(species, context, pool, advisor.meta.profile(species).get("moves", {}))
            ranked = sorted(scores, key=scores.get, reverse=True)
            counts["unseen_context"] += context not in model["context_counts"]
            counts["below_live_species_threshold"] += sum(model["species_counts"].get(species, {}).values()) < 20
            category = "status" if advisor.data["moves"][move]["category"] == "Status" else "damaging"
            metrics = by_category[category]
            metrics["actual"] += 1
            metrics["ranked_first"] += move in ranked[:1]
            metrics["ranked_top_three"] += move in ranked[:3]
    if counts["games"] != report["test_replays"] or sum(m["actual"] for m in by_category.values()) != report["test_actions"]:
        raise ValueError("Test partition size differs from the packaged evaluation")
    print(json.dumps({"counts": counts, "by_executed_move_category": by_category}, indent=2))


if __name__ == "__main__":
    main()
