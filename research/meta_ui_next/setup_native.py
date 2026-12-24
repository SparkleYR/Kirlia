"""Build a distinct pinned mechanics-first M-D practice simulator. Never changes old native directories."""
import json, os, pathlib, shutil, subprocess

ROOT = pathlib.Path(__file__).resolve().parents[2]
DEST = ROOT / "out/engine/md-next/upstream"
PIN = "7aa073fb2e466ad984fa24619312f87e42543a46"
FORMAT = "gen9championsvgc2026regmd"

def run(argv, cwd=ROOT, **kwargs):
    return subprocess.run(argv, cwd=cwd, check=True, **kwargs)

def setup():
    if not DEST.exists():
        DEST.parent.mkdir(parents=True, exist_ok=True)
        run(["gh", "repo", "clone", "smogon/pokemon-showdown", str(DEST), "--", "--depth", "1"])
        run(["git", "fetch", "origin", PIN, "--depth", "1"], cwd=DEST)
        run(["git", "checkout", "--detach", PIN], cwd=DEST)
    else:
        actual = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=DEST, text=True).strip()
        if actual != PIN:
            raise RuntimeError("Separate next-practice directory is not at the expected revision. Preserve the current directory; use a fresh checkout.")
    run(["git", "diff", "--quiet", "HEAD", "--", "sim", "data", "lib", "config/formats.ts"], cwd=DEST)
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise RuntimeError("Node.js >=22.18 and npm required")
    if not (ROOT/"node_modules/esbuild").is_dir():
        run([npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund"])
    env = dict(os.environ, NODE_PATH=str(ROOT/"node_modules"))
    run(["node", "build"], cwd=DEST, env=env)
    (DEST/"kirlia-runtime.json").write_text(json.dumps({"repository":"smogon/pokemon-showdown","revision":PIN,"format_id":FORMAT,"scope":"next-offline-mechanics-only"}, indent=2)+"\n", encoding="utf-8")
    print("Separate M-D mechanics simulator ready:", DEST, PIN)

if __name__ == "__main__":
    setup()
