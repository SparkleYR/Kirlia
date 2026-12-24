"""Acquire and compile the pinned simulator without installing a game server."""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
REVISION = "1242c1e2d9763ba5b85d33f13aecb89bae19ae3d"
DEFAULT_PATH = ROOT / "out/showdown/simulator"
RUNTIMES = {
    "M-C": (REVISION, DEFAULT_PATH, "gen9championsvgc2026regmc"),
    "M-D": ("362d3972f02ecc7a1cf69de7d4415e37754202df", ROOT / "out/engine/md/upstream", "gen9championsvgc2026regmd"),
    "M-D-live": ("7aa073fb2e466ad984fa24619312f87e42543a46", ROOT / "out/engine/md-live/upstream", "gen9championsvgc2026regmd"),
}


def run(command, cwd=ROOT, **kwargs):
    subprocess.run(command, cwd=cwd, check=True, **kwargs)


def setup(path=None, regulation="M-C"):
    expected, default_path, format_id = RUNTIMES[regulation]
    path = Path(path or default_path).resolve()
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        run(["git", "clone", "--depth", "1", "https://github.com/smogon/pokemon-showdown.git", str(path)])
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=path, text=True).strip()
    if revision != expected:
        dirty = subprocess.check_output(["git", "status", "--porcelain"], cwd=path, text=True)
        if dirty:
            raise RuntimeError("Simulator checkout has local changes; use a clean destination")
        run(["git", "fetch", "origin", expected, "--depth", "1"], cwd=path)
        run(["git", "checkout", "--detach", expected], cwd=path)
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise RuntimeError("Node.js >=22.18 and npm are required")
    if not (ROOT / "node_modules/esbuild").is_dir():
        run([npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund"])
    env = dict(os.environ, NODE_PATH=str(ROOT / "node_modules"))
    run(["node", "build"], cwd=path, env=env)
    # The bridge verifies this at startup, together with Git HEAD.
    (path / "kirlia-runtime.json").write_text(json.dumps({
        "repository": "smogon/pokemon-showdown", "revision": expected,
        "format_id": format_id,
    }, indent=2) + "\n", encoding="utf-8")
    print(f"Kirlia simulator ready: {path} ({expected})")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--path", type=Path)
    parser.add_argument("--regulation", choices=RUNTIMES, default="M-C")
    args = parser.parse_args()
    setup(args.path, args.regulation)
