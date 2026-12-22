#!/usr/bin/env python3
"""Verify bundled data or stage an immutable Showdown Champions reference snapshot.

Only the Python standard library is needed. Network operations use authenticated
`gh api`. Fetching never modifies the legacy data or the generated database.
"""

import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import quote


REPOSITORY = "smogon/pokemon-showdown"
ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MANIFEST = ROOT / "data/source_manifest.json"
BASE_FILES = tuple(f"data/{name}.ts" for name in (
    "abilities", "items", "learnsets", "moves", "pokedex", "typechart",
))
CHAMPIONS_FILES = tuple(f"data/mods/champions/{name}.ts" for name in (
    "abilities", "conditions", "formats-data", "items", "learnsets", "moves",
    "rulesets", "scripts",
))
REFERENCE_FILES = BASE_FILES + CHAMPIONS_FILES + ("config/formats.ts", "LICENSE")


def git_blob_sha1(data):
    """Hash source text as Git does, accepting checkout CRLF conversion."""
    data = data.replace(b"\r\n", b"\n")
    return hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest()


def gh_json(endpoint):
    result = subprocess.run(
        ["gh", "api", endpoint], check=True, capture_output=True, timeout=60,
    )
    return json.loads(result.stdout)


def read_manifest(path):
    manifest = json.loads(Path(path).read_text(encoding="utf-8"))
    if manifest.get("schema_version") != 1 or manifest.get("repository") != REPOSITORY:
        raise ValueError("Unsupported source manifest schema or repository")
    if manifest.get("kind") not in ("legacy-generic", "champions-reference"):
        raise ValueError("Unknown source manifest kind")
    files = manifest.get("files")
    if not isinstance(files, dict) or not files:
        raise ValueError("Manifest must list source files")
    for name, entry in files.items():
        # Both separators matter on Windows. Keep manifest paths portable.
        if not re.fullmatch(r"[A-Za-z0-9_./-]+", name) or any(
            part in ("", ".", "..") for part in name.split("/")
        ) or ":" in name or "\\" in name:
            raise ValueError(f"Invalid source path: {name}")
        if not isinstance(entry, dict) or not re.fullmatch(
            r"[0-9a-f]{40}", entry.get("git_blob_sha1", "")
        ):
            raise ValueError(f"Invalid Git blob hash: {name}")
    if manifest["kind"] == "champions-reference":
        if not re.fullmatch(r"[0-9a-f]{40}", manifest.get("revision", "")):
            raise ValueError("Reference snapshots must record a full commit SHA")
        if not set(REFERENCE_FILES).issubset(files):
            raise ValueError("Reference snapshot is missing required Champions sources")
    return manifest


def source_path(root, name):
    root = root.resolve()
    path = (root / name).resolve()
    if not path.is_relative_to(root):
        raise ValueError(f"Source path escapes its root: {name} ({path} outside {root})")
    return path


def verify(manifest, root):
    failures = []
    for name, entry in manifest["files"].items():
        path = source_path(Path(root), name)
        if not path.is_file():
            failures.append(f"Missing: {name}")
        elif git_blob_sha1(path.read_bytes()) != entry["git_blob_sha1"]:
            failures.append(f"Changed: {name}")
    return failures


def upstream_tree(ref):
    commit = gh_json(f"repos/{REPOSITORY}/commits/{quote(ref, safe='')}")
    revision = commit["sha"]
    if not re.fullmatch(r"[0-9a-f]{40}", revision):
        raise ValueError("GitHub returned an invalid commit SHA")
    tree = gh_json(f"repos/{REPOSITORY}/git/trees/{revision}?recursive=1")
    if tree.get("truncated"):
        raise ValueError("GitHub returned an incomplete source tree")
    return commit, {entry["path"]: entry for entry in tree["tree"]}


def compare(manifest, tree):
    results = []
    for name, entry in manifest["files"].items():
        upstream = entry.get("upstream_path", name)
        current = tree.get(upstream)
        status = "missing" if current is None else (
            "same" if current["sha"] == entry["git_blob_sha1"] else "changed"
        )
        results.append({"file": name, "upstream_path": upstream, "status": status,
                        "bundled_blob": entry["git_blob_sha1"],
                        "upstream_blob": current["sha"] if current else None})
    return results


def fetch_snapshot(ref, output):
    output = Path(output).resolve()
    if output.exists():
        raise FileExistsError(f"Snapshot destination already exists: {output}")
    commit, tree = upstream_tree(ref)
    missing = [name for name in REFERENCE_FILES if name not in tree]
    if missing:
        raise ValueError(f"Upstream revision lacks required files: {', '.join(missing)}")
    revision = commit["sha"]
    # Include any additional Champions files introduced in future revisions.
    names = sorted(set(REFERENCE_FILES) | {
        name for name, entry in tree.items()
        if name.startswith("data/mods/champions/") and entry["type"] == "blob"
    })
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".kirlia-sources-", dir=output.parent) as temp:
        staging = Path(temp) / "snapshot"
        staging.mkdir()
        # Resolve and create the destination tree before concurrent writes. This
        # also avoids Windows canonicalization racing new ancestor directories.
        targets = {name: source_path(staging, name) for name in names}
        for path in targets.values():
            path.parent.mkdir(parents=True, exist_ok=True)

        def download(name):
            expected = tree[name]["sha"]
            blob = gh_json(f"repos/{REPOSITORY}/git/blobs/{expected}")
            if blob.get("encoding") != "base64":
                raise ValueError(f"Unsupported GitHub blob encoding: {name}")
            raw = base64.b64decode(blob["content"])
            if git_blob_sha1(raw) != expected:
                raise ValueError(f"Downloaded hash mismatch: {name}")
            targets[name].write_bytes(raw)
            return name, {"git_blob_sha1": expected}

        with ThreadPoolExecutor(max_workers=4) as pool:
            files = dict(pool.map(download, names))
        manifest = {
            "schema_version": 1, "kind": "champions-reference",
            "repository": REPOSITORY, "revision": revision,
            "revision_date": commit["commit"]["committer"]["date"],
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
            "database_compatible": False,
            "note": "Raw reference sources; resolve Dex inheritance, callbacks, legality and Champions PP before importing.",
            "files": files,
        }
        manifest_path = staging / "source_manifest.json"
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        failures = verify(read_manifest(manifest_path), staging)
        if failures:
            raise ValueError("; ".join(failures))
        staging.rename(output)
    return manifest


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("verify", help="Verify local source hashes, offline")
    check.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    check.add_argument("--root", type=Path, help="Default: project root for legacy, manifest directory for snapshots")
    diff = commands.add_parser("compare", help="Compare recorded hashes to an upstream revision")
    diff.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    diff.add_argument("--ref", default="master")
    fetch = commands.add_parser("fetch", help="Stage raw Champions reference sources in a new directory")
    fetch.add_argument("--ref", required=True, help="Commit SHA, tag or branch; resolved once and recorded")
    fetch.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        if args.command == "fetch":
            manifest = fetch_snapshot(args.ref, args.output)
            print(f"Staged {len(manifest['files'])} files at {manifest['revision']} in {args.output}")
            print("Raw reference snapshot only; database and engine support are unchanged.")
            return 0
        manifest = read_manifest(args.manifest)
        if args.command == "verify":
            root = args.root or (ROOT if manifest["kind"] == "legacy-generic" else args.manifest.resolve().parent)
            failures = verify(manifest, root)
            print("\n".join(failures) if failures else f"Verified {len(manifest['files'])} source files ({manifest['kind']})")
            return int(bool(failures))
        commit, tree = upstream_tree(args.ref)
        results = compare(manifest, tree)
        print(json.dumps({"revision": commit["sha"], "files": results}, indent=2))
        return int(any(row["status"] != "same" for row in results))
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        message = error.stderr.decode("utf-8", errors="replace").strip() if isinstance(error, subprocess.CalledProcessError) and error.stderr else str(error)
        parser.exit(2, f"Source operation failed: {message}\n")


if __name__ == "__main__":
    raise SystemExit(main())
