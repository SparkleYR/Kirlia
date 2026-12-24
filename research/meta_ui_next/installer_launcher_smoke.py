"""Actual Windows installer launcher, Linux equivalent, fresh exact offline import.

Run only in a disposable checkout after the direct pinned native build. Build
the public source pack locally from that clean shallow checkout; import into a
different root with a space in its directory and ZIP path. No old native path,
external account, live game, or network fallback involved.
"""
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

import native_package
import setup_native as native

ROOT = pathlib.Path(__file__).resolve().parents[2]
LAUNCHER = "Install next offline practice.cmd"

def invoke(root, package=None, timeout=240):
    env = dict(os.environ, GITHUB_ACTIONS="true")
    if os.name == "nt":
        command = f'cmd.exe /d /c call "{LAUNCHER}"'
        if package is not None:
            command += f' "{package}"'
    else:
        command = [sys.executable, "research/meta_ui_next/setup_native.py"]
        if package is not None:
            command += ["--offline-package", str(package)]
    result = subprocess.run(command, cwd=root, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, timeout=timeout, env=env)
    return result.returncode, result.stdout.decode("utf-8", errors="replace")

def main():
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise SystemExit("Use only in an ephemeral CI checkout")
    upstream = ROOT / "out/engine/md-next/upstream"
    marker = (upstream / "kirlia-runtime.json").read_bytes()
    native.verify_source(upstream)
    assert json.loads(marker) == native.MARKER

    # Double-click path for an already installed exact runtime. No extra
    # GitHub transfer, no destructive reinstall, and no interactive prompt.
    code, text = invoke(ROOT)
    assert code == 0 and "simulator already ready:" in text, text

    # Fresh independent offline drag/drop path, not just a mocked argument
    # parser or an already built runtime that could ignore malformed ZIP input.
    with tempfile.TemporaryDirectory(prefix="installer smoke ", dir=ROOT / "out") as tmp:
        base = pathlib.Path(tmp)
        root = base / "separate Kirlia checkout"
        root.mkdir()
        package = base / "verified native source pack.zip"
        digest = native_package.create(upstream, package)
        for rel in (LAUNCHER, "package.json", "package-lock.json", "research/meta_ui_next/setup_native.py"):
            dest = root / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / rel, dest)
        shutil.copytree(ROOT / "node_modules", root / "node_modules")
        fresh = root / "out/engine/md-next/upstream"

        bad = base / "invalid source pack.zip"
        bad.write_bytes(b"not a native source package")
        code, text = invoke(root, bad, 60)
        assert code != 0 and "Cannot read offline native package" in text, text
        assert not fresh.exists(), "Invalid dropped package must not publish a runtime"

        code, text = invoke(root, package)
        assert code == 0 and "simulator ready:" in text, text
        assert fresh.is_dir() and not fresh.is_symlink()
        native.verify_source(fresh, offline_import=True)
        native.smoke(fresh, native.build_env(root, offline=True))
        assert json.loads((fresh / "kirlia-runtime.json").read_text(encoding="utf-8")) == native.MARKER
        assert native.git(["remote"], fresh, capture=True) == ""
        code, text = invoke(root)
        assert code == 0 and "simulator already ready:" in text, text
        print("Fresh offline source ZIP launcher verified", digest, "exact pin", native.PIN)

    native.verify_source(upstream)
    assert (upstream / "kirlia-runtime.json").read_bytes() == marker
    print("Original exact runtime preserved; installer direct and offline launchers verified.")

if __name__ == "__main__":
    main()
