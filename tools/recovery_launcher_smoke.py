"""Exercise the baseline, experimental local controllers and replay launchers in a fresh GitHub Actions checkout."""
import hashlib
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def launch(mode):
    if os.name == "nt":
        # No variable user input enters this command string. cmd builtins
        # read from NUL at the launcher's final pause, not the CI console.
        name = {"watch": "Watch and save offline practice.cmd",
                "survival": "Watch early survival practice.cmd",
                "switch": "Watch switch exposure practice.cmd",
                "guard": "Watch guard endgame practice.cmd",
                "reserve": "Watch threat-aware practice.cmd",
                "replay": "Replay last offline practice.cmd"}[mode]
        command = f'cmd.exe /d /c call "{name}"'
    else:
        command = (["node", "tools/practice_spread_watch.cjs"] if mode == "reserve"
                   else ["node", "tools/practice_guard_watch.cjs"] if mode == "guard"
                   else ["node", "tools/practice_switch_watch.cjs"] if mode == "switch"
                   else ["node", "tools/recovery_watch.cjs", mode])
    done = subprocess.run(command, cwd=ROOT, stdin=subprocess.DEVNULL, timeout=180,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          env={**os.environ, "KIRLIA_PRACTICE_SEED": "14051"})
    text = done.stdout.decode("utf-8", errors="replace")
    if done.returncode:
        raise RuntimeError(f"{mode} exited with {done.returncode}: {text[-2000:]}")
    return text


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise SystemExit("This check uses an ephemeral CI checkout; use the launchers for normal practice.")
    folder = ROOT / "out/watched-practice"
    if folder.exists() and any(folder.iterdir()):
        raise SystemExit("Refusing to read or replace existing saved practice.")
    saved = {}
    for mode, controller in (("watch", "public-actor"), ("survival", "survival-challenger"),
                             ("switch", "switch-entry-challenger"), ("guard", "guard-terminal-challenger"),
                             ("reserve", "public-actor-with-spread-reserve")):
        launch(mode)
        files = set(folder.glob("practice-*.json"))
        new = files - set(saved)
        if len(new) != 1 or len(files) != len(saved) + 1:
            raise RuntimeError(f"{mode}: expected one new saved match")
        file = new.pop()
        data = file.read_bytes()
        record = json.loads(data)
        if (record.get("seed") != 14051
            or record.get("offline_policy", {}).get("side") != "trainer"
            or record["offline_policy"].get("controller") != controller
            or not record["offline_policy"].get("decisions")
            or record.get("practice_constraints", {}).get("guard_menu") != "native"
            or not record.get("opponent", "").startswith("recovery-top-")
            or record.get("report", {}).get("status") != "complete"):
            raise RuntimeError(f"{mode} did not finish a local practice battle")
        saved[file] = data
        if ("Replay verified against the pinned simulator." not in launch("replay")
            or any(path.read_bytes() != old for path, old in saved.items())):
            raise RuntimeError(f"{mode}: replay failed or rewrote saved practice")
        print(f"{mode} and replay passed; SHA-256:", hashlib.sha256(data).hexdigest())


if __name__ == "__main__":
    main()
