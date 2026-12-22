"""Refit on frozen public logs and compare with the archived engine on later games."""

import argparse
import json
from pathlib import Path
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src/python"))

from kirlia.engine.artifacts import digest, read, write
from kirlia.engine.bundle import build_catalog, fit_bundle, load_bundle
from kirlia.engine.corpus import build_corpus, load_split, when
from kirlia.engine.evaluate import scorecard
from kirlia.engine.models import comparison, execution_metrics, outcome_metrics, policy_loss


def package_engine(out):
    runtime = ROOT / "src/python"
    fixtures = ROOT / "tests/fixtures/engine"
    files = {"SHOWDOWN-LICENSE": ROOT / "data/SHOWDOWN-LICENSE",
             "held-out-scorecard.json": out / "held-out-scorecard.json",
             "runtime/kirlia/__init__.py": runtime / "kirlia/__init__.py"}
    for path in (runtime / "kirlia/engine").glob("*.py"):
        files["runtime/" + path.relative_to(runtime).as_posix()] = path
    for path in (out / "models").rglob("*"):
        if path.is_file():
            files[path.relative_to(out).as_posix()] = path
    for name in ("turn-item.json", "field.json", "preview.json"):
        files["fixtures/" + name] = fixtures / name
    target = out / "kirlia-doubles-offline.zip"
    stage = target.with_suffix(".zip.tmp")
    with ZipFile(stage, "w") as archive:
        for name, path in sorted(files.items()):
            archive.writestr(ZipInfo(name), path.read_bytes(), compress_type=ZIP_DEFLATED)
    stage.replace(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--fresh", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    out = args.out
    fixtures = ROOT / "tests/fixtures/engine"
    config_path = fixtures / "audit-config.json"
    config = read(config_path)
    historical = args.archive / "inputs/pilot-replays.json"
    old = read(historical)
    fresh = read(args.fresh)
    if (old["rules"] != fresh["rules"] or fresh["cutoffs_utc"] != config["cutoffs_utc"]
            or any(when(row["played_at"]) >= when(config["cutoffs_utc"]["development"]) for row in old["records"])):
        raise ValueError("Mismatched rules or historical sample crosses development boundary")
    combined = {**fresh, "records": old["records"] + fresh["records"]}
    checksum = write(out / "combined.json.gz", combined)
    manifest = {"schema": 1, "population": "showdown_public_upload_audit", "rules": config["rules"],
                "cutoffs_utc": config["cutoffs_utc"], "sheet_mode_filter": config["pilot_sheet_mode"],
                "replays": {"path": "combined.json.gz", "sha256": checksum}}
    write(out / "sources.json", manifest)
    cat, frozen, _ = load_bundle(args.archive / "pilot/models")
    build_catalog(fixtures / "sources.json", out / "catalog")
    splits = build_corpus(cat, out / "sources.json", out / "corpus")
    fit_bundle(out / "corpus", config_path, out / "catalog", out / "models")
    cat, model, _ = load_bundle(out / "models")
    test = load_split(out / "corpus", "test")
    card = scorecard(cat, model, "test", test, splits)
    rows = test["actions"]
    def losses(weights):
        return policy_loss(weights["execution"], rows, weights["execution_mode"], weights["temperature"])
    prior, proposed = losses(frozen), losses(model)
    if [group for group, _ in prior] != [group for group, _ in proposed]:
        raise ValueError("Unpaired held-out execution labels")
    card["paired_vs_frozen_policy"] = comparison([(group, a-b) for (group, a), (_, b) in zip(prior, proposed)], config)
    card["frozen_policy"] = execution_metrics(frozen["execution"], rows, frozen["execution_mode"], frozen["temperature"])
    card["source_sha256"] = {key: digest(path.read_bytes()) for key, path in
                             (("historical_archive", historical), ("new_archive", args.fresh), ("config", config_path))}
    frozen_value = "symmetric_logistic" if frozen["outcome_accepted"] else "side_only"
    card["frozen_outcome"] = outcome_metrics(frozen, rows, frozen_value)
    dev_rows = load_split(out / "corpus", "development")["actions"]
    card["development_execution"] = {mode: execution_metrics(model["execution"], dev_rows, mode, 1.)
                                     for mode in ("linear", "contextual")}
    card["split_sizes"] = splits["splits"]
    card["preview_prior_accepted"] = model["preview_prior_accepted"]
    card["frozen_model_id"] = frozen["model_id"]
    write(out / "held-out-scorecard.json", card)
    package_engine(out)
    print(json.dumps({"selected": model["execution_mode"], "heldout": card["paired_vs_frozen_policy"]}))


if __name__ == "__main__":
    main()
