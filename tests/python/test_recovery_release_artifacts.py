"""Validate historical public evidence without the private model, network or device."""
import hashlib
import json
import subprocess
import sys
import unittest
from pathlib import Path

from tools import recovery_campaign_report as clock
from tools import recovery_cli_paired_report as actual

ROOT = Path(__file__).resolve().parents[2]
EVIDENCE = ROOT / "docs" / "evidence"


class ReleaseEvidence(unittest.TestCase):
    def test_complete_six_arm_grid_including_missed_recommendations(self):
        contract, games, attempts = clock.load(EVIDENCE / "recovery-campaign-v1.json.gz")
        cells, _ = clock.check(contract, games, attempts, partial=False)
        self.assertEqual(len(cells), 1296)
        self.assertEqual(sum(r["deadline"] == 3000 for r in games), 864)
        self.assertEqual(sum(r["deadline"] == 18000 for r in games), 432)
        self.assertEqual({r["seat"] for r in games}, {1, 2})
        self.assertEqual(len({r["roster"] for r in games}), 18)
        self.assertTrue(all(r["replay_verified"] for r in games))

    def test_shipped_entry_path_outcomes_and_frozen_previews(self):
        contract, games, attempts = actual.load(EVIDENCE / "recovery-cli-paired-v1.json.gz")
        cells, _ = actual.check(contract, games, attempts, partial=False)
        self.assertEqual(len(cells), 144)
        self.assertEqual(len({r["roster"] for r in games}), 12)
        self.assertEqual({r["role"] for r in games}, {"trainer", "opponent"})
        self.assertTrue(all(r["replay_verified"] for r in games))

    def test_experimental_worker_route_exact_first_attempts_and_public_evidence(self):
        results = EVIDENCE / "recovery-availability-v1.jsonl.gz"
        ledger = EVIDENCE / "recovery-availability-v1.attempts.jsonl.gz"
        # Audit the archived contract, not today's version of a runtime file:
        # later versions may legitimately differ from the measured release.
        raw = subprocess.check_output(
            [sys.executable, str(ROOT / "tools/recovery_availability_audit.py"), str(results), str(ledger)],
            cwd=ROOT, text=True,
        )
        checks = json.loads(raw)
        self.assertTrue(checks["exact_grid_verified"])
        self.assertEqual(checks["verified_first_attempts"], 48)
        self.assertEqual(checks["paired_first_commands"], 24)
        self.assertEqual(hashlib.sha256(results.read_bytes()).hexdigest(),
                         "6e533e51c5a879ae9a991e2a82941b34ff5b29534efaf71db975492be54b75bb")
        self.assertEqual(hashlib.sha256(ledger.read_bytes()).hexdigest(),
                         "5512b37d5a8495f19f5075a7506c3bfa427a9821b08c0789b11119da9585e4ea")


    def test_lone_survivor_repair_preserves_identical_prefix_evidence(self):
        archive = EVIDENCE / "recovery-slot-holdout-v1.json.gz"
        self.assertEqual(hashlib.sha256(archive.read_bytes()).hexdigest(),
                         "0d84516783ef0b868dd1f454f0f5cf907b65c19aa2ffc555c3a0ed493d6c1687")
        checks = json.loads(subprocess.check_output(
            [sys.executable, str(ROOT / "tools/recovery_slot_holdout_audit.py"), str(archive)],
            cwd=ROOT, text=True,
        ))
        self.assertEqual(checks["stock_fallbacks"], 16)
        self.assertEqual(checks["same_prior_focus_command_prefix"], checks["stock_fallbacks"])
        self.assertEqual(checks["same_selected_command_as_fallback"], 14)

    def test_measured_arena_snapshot_is_retrievable_independently(self):
        result = subprocess.check_output(
            [sys.executable, str(ROOT / "tools/recovery_measured_arena.py")],
            cwd=ROOT, text=True,
        )
        self.assertIn("Archived snapshot verified.", result)
