"""Run the public Python suite with named, audited optional skips.

Private recordings/models and the optional neural prototype are not
distributed CI prerequisites. Missing public runtime/data is never an
accepted skip. The GitHub job summary records exact skipped test IDs.
"""
import os
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
# Explicit test/reason pairs: a resource failure in unrelated tests is not
# covered by a broad reason match. Update this list only after reviewing the
# new optional prerequisite. CI passes with fewer skips when available.
OPTIONAL_SKIPS = {
    "test_actor.ActorTests.test_both_partners_remain_in_all_pair_variants": {
        "practice sheets required"},
    "test_actor.ActorTests.test_held_out_partitions": {"local field cache required"},
    "test_decision_stability.DecisionStability.test_recorded_decisions": {"local completed games"},
    "test_decision_stability.DecisionStability.test_sun_decisions": {"local completed sun game"},
    "test_doubles_regression.Doubles.test_full_rain_trace": {"completed local rain trace"},
    "test_manual_policy.ManualPolicy.test_boosted_mimikyu_exposes_a_faster_ko_and_guard": {
        "Requires the local M-D simulator and catalog"},
    "test_manual_policy.ManualPolicy.test_md_preview_covers_the_official_registration_list": {
        "Requires the local M-D simulator and catalog"},
    "test_manual_policy.ManualPolicy.test_partial_preview_and_missing_set_fall_back": {
        "Requires the local M-D simulator and catalog"},
    "test_manual_policy.ManualPolicy.test_uses_paired_models_only_for_manual_recommendations": {
        "Requires the local M-D simulator and catalog"},
    "unittest.loader.ModuleSkipped.test_model": {
        "Optional neural prototype requires PyTorch; core VGC training is tested separately"},
    "test_ranked_replay.RankedReplay.test_failed_preview_and_nicknamed_opponent_through_live_entrypoint": {
        "Local M-D bundle required"},
    "test_ranked_replay.RankedReplay.test_visible_numbered_tabs_for_all_four_selections": {
        "Local M-D bundle required"},
    "test_ranked_replay.RankedTargetReplay.test_corviknight_endgame_uses_observed_boost_and_targets": {
        "Ranked Corviknight trace required"},
    "test_ranked_replay.RankedTargetReplay.test_countdown_obscuring_close_combat": {
        "Local timed target screen and Windows OCR required"},
    "test_ranked_replay.RankedTargetReplay.test_ranked_timeout_screens_through_windows_ocr": {
        "Optional ranked timeout images and Windows OCR required"},
}


def accepted_skip(test_id, reason):
    return reason in OPTIONAL_SKIPS.get(test_id, ())


def check_public_assets():
    from kirlia.advisor import LiveAdvisor
    from kirlia.icons import IconRecognizer
    from kirlia.data import Catalog
    from kirlia.engine.catalog import load_catalog
    from kirlia.simulator.client import SimulatorClient, FORMAT, MD_FORMAT
    import json

    # Unlike import-time READY guards, these checks fail if a required
    # artifact is missing or the pinned catalog revision cannot be loaded.
    for name, fmt in (("champions.db", FORMAT), ("champions-md.db", MD_FORMAT)):
        db = ROOT / "out" / name
        if not db.is_file():
            raise RuntimeError(f"Required catalog missing: {db}")
        with SimulatorClient(format=fmt) as client, Catalog(db) as installed:
            if installed.metadata.get("format_id") != client.format:
                raise RuntimeError(f"Wrong regulation catalog: {db}")
            advisor = LiveAdvisor(db)
            if not advisor.data["species"] or not advisor.data["moves"]:
                raise RuntimeError(f"Empty catalog: {db}")
    source = ROOT / "tests/fixtures/engine/sources.json"
    catalog = load_catalog(json.loads(source.read_text(encoding="utf-8"))["rules"], source)
    registration = {row["id"] for row in catalog.data["official"]["pokemon"]}
    if len(registration) != 288:
        raise RuntimeError("Unexpected M-D registration list")
    icons = IconRecognizer(advisor.data["species"], registration=registration)
    if icons.missing:
        raise RuntimeError("Missing pinned preview templates: " + ", ".join(icons.missing))
    print(f"Public runtime verified: both regulation catalogs, {len(registration)} preview registrations")


def report(result):
    lines = [f"Python tests: {result.testsRun}; failures: {len(result.failures)}; "
             f"errors: {len(result.errors)}; skipped: {len(result.skipped)}",
             "", "| Test | Reason | Classification |", "| --- | --- | --- |"]
    unexpected = []
    for test, reason in result.skipped:
        test_id = test.id()
        accepted = accepted_skip(test_id, reason)
        if not accepted:
            unexpected.append(test_id)
        kind = "Optional, not distributed in public CI" if accepted else "Unexpected (fails CI)"
        lines.append(f"| `{test_id}` | {reason.replace('|', '&#124;')} | {kind} |")
    summary = "\n".join(lines)
    print(summary)
    if target := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(target, "a", encoding="utf-8") as output:
            output.write("\n## Public Python verification\n\n" + summary + "\n")
    return result.wasSuccessful() and not unexpected


def main():
    os.chdir(ROOT)
    # Running a file under tools/ puts that subdirectory at sys.path[0].
    # Preserve root-relative imports used by the original -m unittest entry.
    sys.path.insert(0, str(ROOT))
    check_public_assets()
    suite = unittest.defaultTestLoader.discover(str(ROOT / "tests/python"))
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if report(result) else 1


if __name__ == "__main__":
    sys.exit(main())
