"""Source integrity, revision pinning and atomic snapshot regression tests."""

import base64
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("manage_sources", ROOT / "data/manage_sources.py")
sources = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sources)


class TestBundledSources(unittest.TestCase):
    def test_legacy_sources_match_recorded_hashes(self):
        manifest = sources.read_manifest(sources.DEFAULT_MANIFEST)
        self.assertEqual(sources.verify(manifest, ROOT), [])

    def test_line_endings_do_not_report_a_data_update(self):
        self.assertEqual(sources.git_blob_sha1(b"a\r\nb\r\n"), sources.git_blob_sha1(b"a\nb\n"))

    def test_missing_and_modified_files_are_reported(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "modified.ts").write_bytes(b"new")
            manifest = {"files": {name: {"git_blob_sha1": sources.git_blob_sha1(b"old")}
                                  for name in ("modified.ts", "missing.ts")}}
            self.assertEqual(sources.verify(manifest, root), ["Changed: modified.ts", "Missing: missing.ts"])

    def test_manifest_rejects_paths_outside_snapshot(self):
        for name in ("../escape", "/absolute", "C:/absolute", "data\\escape", "data/../../escape"):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temp:
                path = Path(temp) / "manifest.json"
                path.write_text(json.dumps({"schema_version": 1, "kind": "legacy-generic",
                    "repository": sources.REPOSITORY, "files": {name: {"git_blob_sha1": "a" * 40}}}))
                with self.assertRaises(ValueError):
                    sources.read_manifest(path)

    def test_compare_reports_same_changed_and_missing(self):
        manifest = {"files": {
            "a.ts": {"git_blob_sha1": "a" * 40, "upstream_path": "data/a.ts"},
            "b.ts": {"git_blob_sha1": "b" * 40},
            "c.ts": {"git_blob_sha1": "c" * 40},
        }}
        result = sources.compare(manifest, {"data/a.ts": {"sha": "a" * 40}, "b.ts": {"sha": "d" * 40}})
        self.assertEqual([row["status"] for row in result], ["same", "changed", "missing"])


class TestSnapshotFetch(unittest.TestCase):
    def setUp(self):
        self.contents = {name: (name + "\n").encode() for name in sources.REFERENCE_FILES}
        self.tree = {name: {"type": "blob", "sha": sources.git_blob_sha1(raw)}
                     for name, raw in self.contents.items()}
        self.commit = {"sha": "1" * 40, "commit": {"committer": {"date": "2026-10-27T15:59:21Z"}}}

    def blob(self, endpoint):
        sha = endpoint.rsplit("/", 1)[1]
        raw = next(raw for raw in self.contents.values() if sources.git_blob_sha1(raw) == sha)
        return {"encoding": "base64", "content": base64.b64encode(raw).decode()}

    def test_fetch_records_one_revision_and_all_champions_sources(self):
        with tempfile.TemporaryDirectory() as temp, \
             patch.object(sources, "upstream_tree", return_value=(self.commit, self.tree)) as upstream, \
             patch.object(sources, "gh_json", side_effect=self.blob):
            output = Path(temp) / "snapshot"
            sources.fetch_snapshot("master", output)
            upstream.assert_called_once_with("master")
            manifest = sources.read_manifest(output / "source_manifest.json")
            self.assertEqual(manifest["revision"], "1" * 40)
            self.assertFalse(manifest["database_compatible"])
            self.assertEqual(set(manifest["files"]), set(sources.REFERENCE_FILES))
            self.assertEqual(sources.verify(manifest, output), [])

    def test_failed_download_does_not_publish_partial_snapshot(self):
        with tempfile.TemporaryDirectory() as temp, \
             patch.object(sources, "upstream_tree", return_value=(self.commit, self.tree)), \
             patch.object(sources, "gh_json", side_effect=OSError("network unavailable")):
            output = Path(temp) / "snapshot"
            with self.assertRaises(OSError):
                sources.fetch_snapshot("master", output)
            self.assertEqual(list(Path(temp).iterdir()), [])

    def test_corrupt_download_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp, \
             patch.object(sources, "upstream_tree", return_value=(self.commit, self.tree)), \
             patch.object(sources, "gh_json", return_value={"encoding": "base64", "content": "YmFk"}):
            output = Path(temp) / "snapshot"
            with self.assertRaisesRegex(ValueError, "hash mismatch"):
                sources.fetch_snapshot("master", output)
            self.assertFalse(output.exists())

    def test_existing_destination_is_preserved(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            sentinel = output / "existing.txt"
            sentinel.write_text("keep")
            with self.assertRaises(FileExistsError):
                sources.fetch_snapshot("master", output)
            self.assertEqual(sentinel.read_text(), "keep")

    def test_missing_champions_override_is_rejected(self):
        del self.tree["data/mods/champions/scripts.ts"]
        with tempfile.TemporaryDirectory() as temp, \
             patch.object(sources, "upstream_tree", return_value=(self.commit, self.tree)):
            with self.assertRaisesRegex(ValueError, "lacks required files"):
                sources.fetch_snapshot("master", Path(temp) / "snapshot")

    def test_incomplete_github_tree_is_rejected(self):
        with patch.object(sources, "gh_json", side_effect=[self.commit, {"truncated": True}]):
            with self.assertRaisesRegex(ValueError, "incomplete source tree"):
                sources.upstream_tree("master")


if __name__ == "__main__":
    unittest.main()
