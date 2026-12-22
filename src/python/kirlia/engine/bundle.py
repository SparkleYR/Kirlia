"""Build and validate self-contained offline model bundles."""

from pathlib import Path
from shutil import copyfile

from .artifacts import SCHEMA, check_schema, checked, digest, encode, plain, read, write
from .catalog import RulesKey, coverage_ledger, load_catalog
from .corpus import EXECUTION_FEATURES, VALUE_FEATURES, load_split
from .models import JOINT_FEATURES, fit_models


ACTION_SCHEMA = {
    "schema": SCHEMA, "kinds": ["move", "switch", "replace", "pass", "wait"], "identity": ["side", "roster", "slot", "occupancy"],
    "pair_slots": [0, 1], "target": ["actor_reference", "automatic_relation"],
    "known_unknown_contract": "null denotes an unknown submitted field; an empty item denotes no held item; lifecycle states use explicit values.",
}


def build_catalog(manifest, output):
    manifest, output = Path(manifest), Path(output)
    metadata = check_schema(read(manifest))
    catalog = load_catalog(metadata["rules"], manifest)
    output.mkdir(parents=True, exist_ok=True)
    source = manifest.parent / metadata["snapshot"]["path"]
    target = output / "snapshot.json.gz"
    if source.resolve() != target.resolve():
        copyfile(source, target)
    ledger_sha = write(output / "coverage-ledger.json.gz", coverage_ledger(catalog))
    metadata["snapshot"]["path"] = target.name
    metadata["ledger"] = {"path": "coverage-ledger.json.gz", "sha256": ledger_sha}
    write(output / "manifest.json", metadata)
    return metadata


def fit_bundle(corpus, config_path, catalog_dir, output):
    corpus, output, catalog_dir = map(Path, (corpus, output, catalog_dir))
    config = check_schema(read(config_path))
    metadata = check_schema(read(corpus / "manifest.json"))
    rules = RulesKey(**metadata["rules"])
    catalog = load_catalog(rules, catalog_dir)
    if catalog.checksum != metadata["catalog_sha256"] or RulesKey(**config["rules"]).mechanics != rules.mechanics:
        raise ValueError("Catalog or configuration has a different rule lineage")
    built = build_catalog(catalog_dir / "manifest.json", output / "catalog")
    ledger = checked(output / "catalog" / built["ledger"]["path"], built["ledger"]["sha256"])
    events, examples = {}, {}
    partitions = [load_split(corpus, split) for split in ("train", "development", "calibration")]
    for name, partition in zip(("train", "development", "calibration"), partitions):
        for event, count in partition["counts"].items():
            examples.setdefault(event, {})[name] = count
        for event in partition["unknown_events"]:
            key = event["event"]
            entry = events.setdefault(key, {"state": "unknown_or_conflict", "examples": 0, "affected": set(), "first_example": event})
            entry["examples"] += 1
            entry["affected"].add(event["affected"])
    ledger["observed_events"] = {"counts_by_development_partition": examples, "unsupported": events}
    model = fit_models(*partitions, config, catalog=catalog)
    files = {"weights.json": write(output / "weights.json", model),
             "experiment.json": write(output / "experiment.json", config),
             "training-splits.json": write(output / "training-splits.json", metadata),
             "action-schema.json": write(output / "action-schema.json", ACTION_SCHEMA),
             "coverage-ledger.json.gz": write(output / "coverage-ledger.json.gz", ledger),
             "catalog/manifest.json": digest((output / "catalog/manifest.json").read_bytes())}
    result = {"schema": SCHEMA, "engine_version": "0.2.0-offline", "rules": rules, "model_id": model["model_id"], "files": files,
              "catalog_sha256": catalog.checksum, "runtime_dependencies": [], "scoring_status": "provisional"}
    write(output / "manifest.json", result)
    return result


def load_bundle(path, rules_key=None):
    path = Path(path)
    header = check_schema(read(path / "manifest.json"))
    if header.get("engine_version") not in {"0.1.1-offline", "0.2.0-offline"}:
        raise ValueError("Unsupported offline engine bundle version")
    bundled = RulesKey(**header["rules"])
    requested = bundled if rules_key is None else rules_key if isinstance(rules_key, RulesKey) else RulesKey(**rules_key)
    if requested.mechanics != bundled.mechanics:
        raise ValueError("Model rules or patch mismatch")
    expected_files = {"weights.json", "experiment.json", "training-splits.json", "action-schema.json", "coverage-ledger.json.gz", "catalog/manifest.json"}
    if set(header["files"]) != expected_files:
        raise ValueError("Incomplete bundle file inventory")
    inputs = {name: check_schema(checked(path / name, sha)) for name, sha in header["files"].items()}
    catalog = load_catalog(requested, path / "catalog")
    if catalog.checksum != header["catalog_sha256"]:
        raise ValueError("Bundle catalog mismatch")
    model = inputs["weights.json"]
    model_id = digest(encode({key: value for key, value in model.items() if key != "model_id"}))
    if model_id != model["model_id"] or model_id != header["model_id"]:
        raise ValueError("Bundle model identity mismatch")
    if model["feature_schema"] != plain({"execution": EXECUTION_FEATURES, "outcome": VALUE_FEATURES, "joint": JOINT_FEATURES}):
        raise ValueError("Feature schema mismatch")
    if inputs["action-schema.json"] != ACTION_SCHEMA:
        raise ValueError("Legal action vocabulary mismatch")
    if inputs["experiment.json"] != model["config"]:
        raise ValueError("Bundle experiment configuration mismatch")
    return catalog, model, inputs["training-splits.json"]
