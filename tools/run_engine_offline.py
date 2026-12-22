"""Run the Doubles engine end to end in fresh, network-denied Python processes."""

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import platform
from shutil import copyfile
import statistics
import subprocess
import sys
from time import perf_counter


ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests/fixtures/engine"
NO_NETWORK = """
import runpy, sys
def deny(event, args):
    if event in {'socket.connect', 'socket.getaddrinfo', 'socket.gethostbyname', 'socket.gethostbyname_ex', 'socket.getnameinfo'}:
        raise RuntimeError('Network access is disabled for the offline engine run')
sys.addaudithook(deny)
module = sys.argv.pop(1)
runpy.run_module(module, run_name='__main__', alter_sys=True)
"""


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes((json.dumps(data, sort_keys=True, indent=2, allow_nan=False) + "\n").encode())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--replays", type=Path)
    parser.add_argument("--baseline-freeze", type=Path)
    parser.add_argument("--development-only", action="store_true")
    args = parser.parse_args()
    out = args.out.resolve()
    if (out / "release.json").exists():
        parser.error("Use a new output directory to retain the scored release")
    out.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "PYTHONPATH": str(ROOT / "src/python"), "PYTHONHASHSEED": "0"}
    commands = []

    def cli(name, *params):
        cmd = [sys.executable, "-c", NO_NETWORK, "kirlia.engine", name, *map(str, params)]
        commands.append(["python", "-m", "kirlia.engine", name, *map(str, params)])
        result = subprocess.run(cmd, cwd=ROOT, env=env, check=True, capture_output=True, text=True, encoding="utf-8")
        return json.loads(result.stdout)

    catalog = out / "catalog"
    cli("catalog", "--manifest", FIXTURES / "sources.json", "--out", catalog)
    config = FIXTURES / "baseline.json"
    recipe = json.loads(config.read_bytes())
    inputs = {"fixture": FIXTURES / "corpus.json"}
    if args.replays:
        frozen = out / "inputs/pilot-replays.json"
        frozen.parent.mkdir(exist_ok=True)
        copyfile(args.replays, frozen)
        pilot = frozen.parent / "pilot-manifest.json"
        archive = json.loads(frozen.read_bytes())
        if archive["rules"] != recipe["rules"] or archive["cutoffs_utc"] != recipe["cutoffs_utc"]:
            raise ValueError("Pilot cache differs from the frozen split protocol")
        write(pilot, {"schema": 1, "population": "showdown_public_upload_pilot", "rules": recipe["rules"], "cutoffs_utc": recipe["cutoffs_utc"], "sealed": False, "sheet_mode_filter": recipe["pilot_sheet_mode"], "replays": {"path": frozen.name, "sha256": sha(frozen)}})
        inputs["pilot"] = pilot

    if args.baseline_freeze:
        stage = out / "historical-mc"
        stage.mkdir(exist_ok=True)
        for name in ("baseline.json", "mc-audit.stdout.json", "mc-audit.stderr.txt"):
            source = args.baseline_freeze / name
            if source.exists():
                copyfile(source, stage / name)

    try:
        for name, manifest in inputs.items():
            run = out / name
            print(f"Building {name} catalog-linked corpus and models", flush=True)
            cli("corpus", "--catalog", catalog, "--manifest", manifest, "--out", run / "corpus")
            cli("fit", "--catalog", catalog, "--corpus", run / "corpus", "--config", config, "--out", run / "models")
            cli("evaluate", "--models", run / "models", "--corpus", run / "corpus", "--split", "development", "--out", run / "evaluation")
        if args.development_only:
            write(out / "development-run.json", {"schema": 1, "commands": commands, "test_evaluation_run": False})
            return

        unit = subprocess.run([sys.executable, "-c", NO_NETWORK, "unittest", "discover", "-s", "tests/python", "-p", "test_engine*.py", "-v"], cwd=ROOT, env=env, capture_output=True)
        (out / "contract-tests.txt").write_bytes(unit.stdout + unit.stderr)
        unit.check_returncode()
        examples = {}
        models = out / ("pilot" if "pilot" in inputs else "fixture") / "models"
        for name, command, item in (("portfolio", "team", "field"), ("preview", "preview", "preview"), ("turn", "advise", "turn"),
                                    ("turn-open", "advise", "turn-open"), ("turn-item", "advise", "turn-item"), ("turn-private-item", "advise", "turn-private-item"), ("turn-gap", "advise", "turn-gap")):
            label = "--field" if command == "team" else "--position"
            first = cli(command, "--models", models, label, FIXTURES / (item + ".json"))
            second = cli(command, "--models", models, label, FIXTURES / (item + ".json"))
            if first != second:
                raise ValueError(f"Fresh-process example mismatch: {name}")
            write(out / "examples" / (name + ".json"), first)
            examples[name] = first
        if examples["turn-open"]["decision_id"] != examples["turn-private-item"]["decision_id"]:
            raise ValueError("Private-item visibility gate failed")
        if examples["turn-open"]["recommendation"]["id"] == examples["turn-item"]["recommendation"]["id"]:
            raise ValueError("Public-item interaction gate failed")
        golden_path = FIXTURES / "goldens.json"
        if golden_path.exists():
            golden = json.loads(golden_path.read_bytes())
            for name, expected in golden["recommendation"].items():
                if examples[name]["recommendation"]["id"] != expected:
                    raise ValueError(f"Golden recommendation mismatch: {name}")
            for name, count in golden["coverage"].items():
                if examples[name]["verified_commands"] != count:
                    raise ValueError(f"Golden verified-command coverage mismatch: {name}")
            for name, count in golden["expected_conditional"].items():
                if examples[name]["conditional_commands"] != count:
                    raise ValueError(f"Golden conditional-command coverage mismatch: {name}")
        runtimes = []
        for _ in range(10):
            start = perf_counter()
            cli("advise", "--models", models, "--position", FIXTURES / "turn.json")
            runtimes.append(perf_counter() - start)
        profile = {"schema": 1, "python": sys.version, "platform": platform.platform(), "cpu": os.getenv("PROCESSOR_IDENTIFIER") or platform.processor(), "logical_cpus": os.cpu_count(),
                   "gpu_used": False, "external_runtime_dependencies": [], "network_guard": "CPython audit hook denies socket connection and DNS events in child processes",
                   "fixture_advise_wall_seconds": {"samples": len(runtimes), "p50": statistics.median(runtimes), "p95": sorted(runtimes)[math.ceil(.95 * len(runtimes)) - 1], "includes_fresh_process_and_bundle_load": True}}
        write(out / "hardware.json", profile)
        runtime = out / "runtime/kirlia"
        (runtime / "engine").mkdir(parents=True, exist_ok=True)
        copyfile(ROOT / "src/python/kirlia/__init__.py", runtime / "__init__.py")
        for source in (ROOT / "src/python/kirlia/engine").glob("*.py"):
            copyfile(source, runtime / "engine" / source.name)
        copyfile(ROOT / "data/SHOWDOWN-LICENSE", out / "SHOWDOWN-LICENSE")
        for source in FIXTURES.glob("*.json"):
            (out / "fixtures").mkdir(exist_ok=True)
            copyfile(source, out / "fixtures" / source.name)
        for name in inputs:
            run = out / name
            print(f"Scoring finalized {name} holdout", flush=True)
            cli("evaluate", "--models", run / "models", "--corpus", run / "corpus", "--split", "test", "--out", run / "evaluation")
        files = {file.relative_to(out).as_posix(): sha(file) for file in sorted(out.rglob("*")) if file.is_file()}
        source_paths = sorted((ROOT / "src/python/kirlia/engine").glob("*.py")) + sorted((ROOT / "tools").glob("*engine*")) + sorted(FIXTURES.glob("*")) + [ROOT / "tests/python/test_engine.py"]
        write(out / "release.json", {"schema": 1, "release": "md-1.3.0-offline-0.2.0", "status": "offline_contract_release_only", "rules": recipe["rules"],
                                    "files_sha256": files, "source_sha256": {file.relative_to(ROOT).as_posix(): sha(file) for file in source_paths if file.is_file()},
                                    "commands": commands, "separate_independent_seal": False, "saturation_established": False})
        print(out / "release.json", flush=True)
    except subprocess.CalledProcessError as error:
        print(error.stderr.decode(errors="replace") if isinstance(error.stderr, bytes) else error.stderr, file=sys.stderr)
        raise


if __name__ == "__main__":
    main()
