"""Freeze the dirty checkout and rescore the original M-C partition without fitting."""

import argparse
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import subprocess
import sys


ROOT = Path(__file__).resolve().parents[1]


def command(*args):
    return subprocess.check_output(args, cwd=ROOT)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() if hasattr(hashlib, "file_digest") else hashlib.sha256(stream.read()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    target = args.out / "baseline.json"
    if target.exists():
        parser.error("Use a new run directory to preserve the original freeze")
    paths = command("git", "ls-files", "-z", "--cached", "--others", "--exclude-standard").decode().split("\0")
    archived_paths = ["out/champions.db", "out/meta/replay-model.json", "out/tournaments/set-model.json", "out/tournaments/corpus.json"]
    working = {name: digest(ROOT / name) if (ROOT / name).is_file() else None for name in sorted(set(paths) - {""})}
    reports = ROOT / "src/python/kirlia/resources"
    replay = json.loads((reports / "replay-evaluation.json").read_bytes())
    sets = json.loads((reports / "tournament-evaluation.json").read_bytes())
    model_path = ROOT / archived_paths[1]
    missing = []
    raw = {}
    if model_path.is_file():
        model = json.loads(model_path.read_bytes())
        for entry in model["source_manifest"]:
            path = ROOT / "out/meta/replays" / (entry["id"] + ".json")
            name = path.relative_to(ROOT).as_posix()
            if path.is_file():
                raw[name] = digest(path)
            else:
                missing.append({"path": name, "expected_log_sha256": entry["sha256"], "split": entry["split"]})
    else:
        missing.append({"path": archived_paths[1], "expected_sha256": replay["artifact_sha256"]})
    audit = subprocess.run([sys.executable, "tools/audit_replay_coverage.py"], cwd=ROOT, capture_output=True)
    (args.out / "mc-audit.stdout.json").write_bytes(audit.stdout)
    if audit.stderr:
        (args.out / "mc-audit.stderr.txt").write_bytes(audit.stderr)
    result = {
        "head": command("git", "rev-parse", "HEAD").decode().strip(),
        "working_files_sha256": working,
        "archived_files_sha256": {name: digest(ROOT / name) if (ROOT / name).is_file() else None for name in archived_paths},
        "raw_replay_files_sha256": raw,
        "missing_replay_inputs": missing,
        "runtime": {"python": sys.version, "platform": platform.platform(), "cpu": os.getenv("PROCESSOR_IDENTIFIER") or platform.processor(), "logical_cpus": os.cpu_count(), "gpu_used": False, "packages": sorted((item.metadata["Name"], item.version) for item in importlib.metadata.distributions())},
        "experiment": json.loads((ROOT / "tests/fixtures/engine/baseline.json").read_bytes()),
        "mc_audit": {"status": "reproduced" if audit.returncode == 0 else "archival_only", "exit_code": audit.returncode, "stdout_sha256": digest(args.out / "mc-audit.stdout.json"), "packaged_move_metrics": replay["metrics"], "packaged_set_metrics": sets["metrics"]},
        "commands": ["python tools/freeze_engine_baseline.py --out out/engine/md/e0", "python tools/audit_replay_coverage.py", "python -m kirlia.engine catalog --manifest tests/fixtures/engine/sources.json --out out/engine/md/rc1/catalog"],
    }
    target.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(result["mc_audit"]["status"], target)


if __name__ == "__main__":
    main()
