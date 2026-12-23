"""Verify the measured arena, or restore it in an explicitly detached study checkout."""
import argparse
import gzip
import hashlib
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
ARENA = ROOT / "tools/offline_arena.cjs"
SNAPSHOT = ROOT / "docs/evidence/recovery-measured-arena-v1.cjs.gz"
MEASURED = "e87e6f3d6844fd6ef927066f184feedbb070279a1f1f2b9235432f83ef77037a"
SHIPPED = "edde6d0058cbad894915b988d89d560937d000908967d02865e728187c6e1d4a"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--use-measured", action="store_true",
                        help="restore exactly one release file in a separate detached Git worktree")
    args = parser.parse_args()
    source = gzip.decompress(SNAPSHOT.read_bytes())
    if digest(source) != MEASURED:
        parser.error("Archived measured arena digest differs")
    current = digest(ARENA.read_bytes().replace(b"\r\n", b"\n"))
    state = {MEASURED: "measured", SHIPPED: "shipped"}.get(current, "other")
    if not args.use_measured:
        print("Archived snapshot verified. This checkout's arena is " + state + ".")
        return
    if state == "measured":
        print("Already using the exact measured source.")
        return
    if state != "shipped":
        parser.error("Refusing to overwrite an edited or different release")
    def git(*command):
        return subprocess.run(["git", *command], cwd=ROOT, capture_output=True, text=True)
    here = git("rev-parse", "--absolute-git-dir")
    common = git("rev-parse", "--path-format=absolute", "--git-common-dir")
    if (here.returncode or common.returncode or here.stdout.strip() == common.stdout.strip()
        or git("symbolic-ref", "--quiet", "HEAD").returncode != 1):
        parser.error("Use a separate detached Git worktree, not a development branch")
    state = git("status", "--porcelain", "--", "tools/offline_arena.cjs")
    if state.returncode or state.stdout.strip():
        parser.error("Refusing to replace edited or staged arena source")
    ARENA.write_bytes(source)
    if digest(ARENA.read_bytes()) != MEASURED:
        raise RuntimeError("Restore did not verify")
    print("Restored the measured arena. No weights, data or other source changed.")


if __name__ == "__main__":
    main()
