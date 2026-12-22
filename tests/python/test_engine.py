"""Independent offline engine contract and release regressions."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from kirlia.engine import (RulesKey, choose_four, infer_opponent, legal_joint_actions, load_catalog,
                           propose_sixes, recommend_pair, reduce_events, validate_set, validate_team)
from kirlia.engine.artifacts import digest, encode, read, write
from kirlia.engine.advice import reply_classes, scenario_score
from kirlia.engine.bundle import build_catalog, fit_bundle, load_bundle
from kirlia.engine.catalog import coverage_ledger
from kirlia.engine.corpus import SPLITS, build_corpus, public_examples
from kirlia.engine.events import import_limitless
from kirlia.engine.models import fit_linear, partial_loss


FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "engine"
BASE = read(FIXTURES / "turn.json")
RULES = RulesKey(**BASE["rules"])
CATALOG = load_catalog(RULES, FIXTURES / "sources.json")


def position(name="turn"):
    return read(FIXTURES / (name + ".json"))


def view_of(data, perspective="p1"):
    return reduce_events(data["rules"], perspective, data["own_sheet"] if perspective == "p1" else [], data["preview"], data["events"])


def event(index, kind, **fields):
    return {"id": f"test-{index}", "at": f"2026-12-03T06:02:{index:02d}Z", "kind": kind, **fields}


def request(index, phase, selected, slots=(0, 1)):
    return event(index, "request", side="p1", audience="p1", request={"kind": phase, "slots": slots, "selected": selected, "state_complete": True})


def advice(data):
    view = view_of(data)
    model = {"config": {"budget": {"belief_hypotheses": 12}}}
    return recommend_pair(CATALOG, view, legal_joint_actions(CATALOG, view), infer_opponent(CATALOG, view, model), model)


class CatalogTests(unittest.TestCase):
    def test_authored_registration_cases(self):
        chomp, primarina, scizor, emolga, umbreon, greninja = position()["own_sheet"]
        self.assertEqual(validate_team(CATALOG, [chomp, primarina, scizor, emolga, umbreon, greninja]).status, "legal")
        self.assertEqual(validate_set(CATALOG, {**greninja, "ability": "protean"}).rule_id, "registration.ability_lock")
        self.assertEqual(validate_set(CATALOG, {**primarina, "moves": ["xscissor"]}).rule_id, "registration.move_edge")
        self.assertEqual(validate_set(CATALOG, {**emolga, "moves": ["tailwind"]}).status, "legal")
        self.assertEqual(validate_set(CATALOG, {**umbreon, "moves": ["wonderroom"]}).status, "legal")
        self.assertEqual(validate_set(CATALOG, {**chomp, "item": "sitrusberry"}).status, "legal")
        self.assertEqual(validate_team(CATALOG, [{**chomp, "item": "sitrusberry"}, primarina, scizor, emolga, umbreon, greninja]).rule_id, "registration.item_clause")
        self.assertEqual(validate_set(CATALOG, {**chomp, "item": "mystery"}).status, "unresolved")
        self.assertEqual(validate_set(CATALOG, {**chomp, "points": {"hp": 33}}).rule_id, "registration.stat_points")
        self.assertEqual(validate_set(CATALOG, {**chomp, "item": "heatranite"}).status, "legal")
        self.assertEqual(CATALOG.mega_forms("garchomp", "heatranite"), ())
        self.assertEqual(CATALOG.mega_forms("heatran", "heatranite"), ("heatranmega",))
        self.assertEqual(CATALOG.mega_forms("tatsugiridroopy", "tatsugirinite"), ("tatsugiridroopymega",))
        self.assertEqual(CATALOG.mega_forms("tatsugiristretchy", "tatsugirinite"), ("tatsugiristretchymega",))

    def test_audited_patch_static_values_and_relations(self):
        self.assertEqual(CATALOG.moves["rockslide"]["accuracy"], 95)
        self.assertEqual(CATALOG.moves["rockslide"]["secondary"], {"chance": 20, "volatileStatus": "flinch"})
        self.assertAlmostEqual((.95 * .20) ** 2, .0361)
        report = coverage_ledger(CATALOG)
        self.assertEqual(report["relations"]["official_species"]["counts"]["independently_verified"], 288)
        self.assertEqual(report["relations"]["official_items"]["counts"]["independently_verified"], 178)
        self.assertEqual(report["relations"]["published_patch"]["counts"]["independently_verified"], 40)
        self.assertEqual(report["anti_join"]["official_species_without_resolved_movepool"], [])
        self.assertTrue(report["unevaluated_expressions"])

    def test_dynamic_lists_are_not_truncated(self):
        moves = {f"move{i}": {} for i in range(205)}
        abilities = {f"ability{i}": {} for i in range(12)}
        data = {"schema": 1, "revision": "synthetic-array-regression", "aliases": {}, "species": {"synthetic": {"registration": True, "ability_slots": dict(enumerate(abilities)), "moves": moves, "required_items": []}},
                "moves": moves, "items": {}, "abilities": abilities, "natures": {"hardy": {}}, "official": {"items": []}}
        catalog = load_catalog(RULES, data)
        sample = {"species": "synthetic", "ability": "ability11", "moves": ["move204"], "item": "", "nature": "hardy", "points": {}}
        self.assertEqual(validate_set(catalog, sample).status, "legal")
        self.assertEqual(len(catalog.species["synthetic"]["moves"]), 205)


class VisibilityAndCommandsTests(unittest.TestCase):
    def test_independent_twenty_four_exact_command_ids(self):
        data = position()
        data["own_sheet"][0]["moves"] = ["stompingtantrum", "dragonclaw"]
        data["own_sheet"][1]["moves"] = ["moonblast", "aquajet"]
        data["events"].append(request(1, "turn", ["chomp", "p", "s"]))
        snapshot = read(FIXTURES / "md-static.json.gz")
        for move in ("stompingtantrum", "dragonclaw", "moonblast", "aquajet"):
            snapshot["moves"][move]["target"] = "adjacentFoe"
        cat = load_catalog(RULES, snapshot)
        left = [f"p1a:1:chomp/move/{move}/{foe}" for move in ("stompingtantrum", "dragonclaw") for foe in ("p2a:1:h", "p2b:1:l")] + ["p1a:1:chomp/switch/s"]
        right = [f"p1b:1:p/move/{move}/{foe}" for move in ("moonblast", "aquajet") for foe in ("p2a:1:h", "p2b:1:l")] + ["p1b:1:p/switch/s"]
        expected = {a + "+" + b for a in left for b in right} - {left[-1] + "+" + right[-1]}
        view = view_of(data)
        actual = legal_joint_actions(cat, view)
        self.assertEqual(len(actual.verified), 24)
        self.assertEqual({pair.id for pair in actual.verified}, expected)
        self.assertEqual(actual.conditional, ())
        committed = legal_joint_actions(cat, view, left[-1])
        self.assertEqual({pair.id for pair in committed.verified}, {left[-1] + "+" + choice for choice in right[:-1]})

    def test_replacements_and_target_faint(self):
        data = position()
        data["events"].extend([event(1, "faint", side="p1", slot=0, roster="chomp"), request(2, "replace", ["chomp", "p", "s", "e"], (0,))])
        pairs = legal_joint_actions(CATALOG, view_of(data)).verified
        self.assertEqual({pair.id for pair in pairs}, {"p1a/replace/s+p1b:1:p/pass", "p1a/replace/e+p1b:1:p/pass"})
        data["events"].extend([event(3, "faint", side="p1", slot=1, roster="p"), request(4, "replace", ["chomp", "p", "s", "e"])])
        pairs = legal_joint_actions(CATALOG, view_of(data)).verified
        self.assertEqual({pair.id for pair in pairs}, {"p1a/replace/e+p1b/replace/s", "p1a/replace/s+p1b/replace/e"})
        data = position()
        data["events"].append(event(1, "faint", side="p2", slot=0, roster="h"))
        pairs = legal_joint_actions(CATALOG, view_of(data)).verified
        self.assertFalse(any("/p2a:1:h" in pair.id for pair in pairs))

    def test_switch_identity_and_temporary_move(self):
        data = position()
        data["events"].extend([event(1, "switch", side="p1", slot=0, roster="s"), event(2, "temporary_move", side="p1", slot=1, roster="p", move="xscissor", via="mimic-message", expires="2026-12-03T06:02:04Z")])
        pairs = legal_joint_actions(CATALOG, view_of(data)).verified
        self.assertTrue(any("p1b:1:p/move/xscissor/" in pair.id for pair in pairs))
        self.assertTrue(any("p1a:2:s/move/uturn/" in pair.id for pair in pairs))
        data["events"].append(event(5, "field", field="turn", value=3))
        pairs = legal_joint_actions(CATALOG, view_of(data)).verified
        self.assertFalse(any("p1b:1:p/move/xscissor/" in pair.id or "p1b:1:p/move/uturn/" in pair.id for pair in pairs))

    def test_second_mega_and_bad_stone(self):
        data = position()
        data["own_sheet"][0]["item"] = "garchompite"
        data["own_sheet"][1] = {**data["own_sheet"][1], "species": "latias", "item": "latiasite", "ability": "levitate", "moves": ["psychic", "protect"]}
        data["preview"]["p1"][1]["species"] = "latias"
        pairs = legal_joint_actions(CATALOG, view_of(data)).verified
        self.assertTrue(any("mega=garchompmega" in pair.id for pair in pairs))
        self.assertTrue(any("mega=latiasmega" in pair.id for pair in pairs))
        self.assertTrue(all(pair.id.count("mega=") <= 1 for pair in pairs))
        data["events"].append(event(1, "mega", side="p1", slot=0, roster="chomp", form="garchompmega"))
        self.assertFalse(any("mega=" in pair.id for pair in legal_joint_actions(CATALOG, view_of(data)).verified))

    def test_private_item_evidence_and_closed_preview(self):
        open_view = view_of(position("turn-open"))
        private = position("turn-private-item")
        self.assertEqual(open_view.revision, view_of(private).revision)
        self.assertNotEqual(view_of(position("turn-open"), "p2").revision, view_of(private, "p2").revision)
        data = position()
        original = view_of(data)
        data["preview"]["p2"][0]["shared"] = {"ability": "bogus", "item": "airballoon", "points": {"hp": 32}}
        self.assertEqual(original.revision, view_of(data).revision)
        self.assertEqual(advice(position("turn-open"))["decision_id"], advice(private)["decision_id"])

    def test_partial_unknown_only_taints_dependent_commands(self):
        data = position("turn-gap")
        actions = legal_joint_actions(CATALOG, view_of(data))
        self.assertTrue(actions.verified and actions.conditional)
        self.assertTrue(all("/p2a:1:h" not in pair.id for pair in actions.verified))
        self.assertTrue(all("event:e8" in pair.prerequisites for pair in actions.conditional))

    def test_event_corrections_and_chronology(self):
        data = position("turn-item")
        data["events"].append(event(1, "correction", corrects="e7", replacement={"value": "shucaberry"}))
        view = view_of(data)
        self.assertEqual(view.roster["p2"]["h"]["facts"]["current_item"], "shucaberry")
        self.assertEqual(view.evidence["p2/h/current_item"], "test-1")
        data["events"][0], data["events"][1] = data["events"][1], data["events"][0]
        with self.assertRaisesRegex(ValueError, "chronological"):
            view_of(data)

    def test_slot_swap_equivariance(self):
        data = position()
        initial = legal_joint_actions(CATALOG, view_of(data))
        for entry in data["events"]:
            if entry.get("kind") == "enter":
                entry["slot"] = 1 - entry["slot"]
        actual = legal_joint_actions(CATALOG, view_of(data))

        def without_slots(output):
            return {frozenset((cmd.actor.roster, cmd.kind, cmd.move, getattr(cmd.target, "roster", cmd.target), cmd.destination) for cmd in pair.commands) for pair in output.verified}

        self.assertEqual(without_slots(initial), without_slots(actual))

    def test_partial_command_states_assault_vest_and_item_transfer(self):
        data = position()
        data["own_sheet"][0]["item"] = "assaultvest"
        data["events"].append(event(1, "fact", side="p1", slot=0, roster="chomp", field="possibly_trapped", value=True))
        pairs = legal_joint_actions(CATALOG, view_of(data)).verified
        self.assertFalse(any("p1a:1:chomp/move/protect/" in pair.id for pair in pairs))
        self.assertTrue(any("p1a:1:chomp/switch/" in pair.id and not pair.executable for pair in pairs))
        data["events"].extend([event(2, "fact", side="p1", slot=0, roster="chomp", field="current_item", value="sitrusberry"),
                               event(3, "fact", side="p1", slot=0, roster="chomp", field="choice_lock", value="dragonclaw")])
        switch_results = legal_joint_actions(CATALOG, view_of(data))
        self.assertTrue(any("p1a:1:chomp/move/protect/" in pair.id for pair in switch_results.verified))
        data["events"].append(event(4, "fact", side="p1", slot=1, roster="p", field="occupied", value=True))
        self.assertTrue(all(pair.commands[1].kind == "pass" for pair in legal_joint_actions(CATALOG, view_of(data)).verified))

    def test_bench_input_permutation_does_not_reorder_commands(self):
        data = position()
        first = legal_joint_actions(CATALOG, view_of(data))
        data["own_sheet"].reverse()
        data["preview"]["p1"].reverse()
        data["events"][-1]["request"]["selected"].reverse()
        second = legal_joint_actions(CATALOG, view_of(data))
        self.assertEqual(tuple(pair.id for pair in first.verified), tuple(pair.id for pair in second.verified))


class OfflinePipelineTests(unittest.TestCase):
    def test_vectorized_training_matches_reference_gradient(self):
        try:
            import numpy as np
        except ImportError:
            self.skipTest("Optional NumPy training backend")
        from kirlia.engine.training import fit_conditional
        examples = [([.2, .3], [[1., 0.], [0., 1.]], {1}),
                    ([.1, .9, .6], [[-.5, 0.], [.1, 1.], [1., 1.]], {0})]
        np.testing.assert_allclose(fit_conditional(examples, 10), fit_linear(examples, 2, 10), atol=1e-12)

    def test_source_sheet_denominator_includes_rejected_records(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = read(FIXTURES / "corpus.json")
            manifest["sheet_mode_filter"] = "closed"
            manifest["records"][0]["sheet_mode"] = "open"
            write(root / "source.json", manifest)
            built = build_corpus(CATALOG, root / "source.json", root / "result")
            self.assertEqual(built["source_sheet_modes"], {"closed": 5, "open": 1})
            self.assertEqual(built["rejected"]["separate_sheet_population:open"], 1)

    def test_missing_request_and_explicit_wait_are_distinct(self):
        data = position()
        data["events"] = [entry for entry in data["events"] if entry["kind"] != "request"]
        unknown = legal_joint_actions(CATALOG, view_of(data))
        self.assertEqual(unknown.verified, ())
        self.assertIn("missing_visible_request", unknown.exclusions)
        data["events"].append(request(1, "wait", ["chomp", "p", "s", "e"], ()))
        self.assertEqual(len(legal_joint_actions(CATALOG, view_of(data)).verified), 1)

    def test_preview_uses_only_promoted_prior(self):
        data = position("preview")
        args = CATALOG, data["own_six"], data["opponent_preview"], "closed"
        counts = {"preview_leads": {data["opponent_preview"][0]: 1000}}
        self.assertEqual(choose_four(*args, counts), choose_four(*args))
        accepted = choose_four(*args, {**counts, "preview_prior_accepted": True})
        self.assertNotEqual(accepted["recommended"]["expected_score"], choose_four(*args)["recommended"]["expected_score"])

    def test_limitless_event_labels_only_verified_play(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            files = {}
            sample = position()["own_sheet"]
            source = {"details": {"id": "fixture-event", "game": "VGC", "isPublic": True, "format": "M-D", "date": "2026-12-02T17:00:00Z", "platform": "Switch"},
                      "standings": [{"player": ident, "placing": index + 1, "decklist": sample} for index, ident in enumerate(("a", "b"))],
                      "pairings": [{"phase": 1, "round": 1, "table": 1, "player1": "a", "player2": "b", "winner": "a"},
                                   {"phase": 1, "round": 2, "table": 1, "player1": "a", "player2": "b", "winner": "a"},
                                   {"phase": 1, "round": 3, "table": None, "player1": "a", "winner": -1}]}
            for key, value in source.items():
                path = root / (key + ".json")
                files[key] = {"path": path.name, "sha256": write(path, value)}
            tournament = {"id": "fixture-event", "sheet_mode": "open", "patch_evidence": "fixture organizer and final bracket", "verified_regulation": "M-D", "verified_patch": "1.3.0",
                          "finished_at": "2026-12-02T17:20:00Z", "files": files, "played_matches": [{"key": "1:1:1", "played": True, "evidence": "fixture confirmed play"}]}
            records, reasons = import_limitless(CATALOG, {"events": [tournament]}, root, cutoff="2026-12-03T07:00:00Z")
            self.assertEqual(reasons, {"unadjudicated_result": 1, "bye_unplayed_or_missing_pairing_team": 1})
            self.assertEqual(len(records[0]["series"]), 1)
            self.assertEqual(len(records[0]["decisions"]), 12)
            self.assertTrue(all(not row["masks"]["submission"] for row in records[0]["decisions"]))

    def test_censored_joint_loss(self):
        self.assertAlmostEqual(partial_loss([.12, .18, .20, .5], {0, 1, 2}), .6931471805599453)
        self.assertIsNone(partial_loss([.5, .5], set()))

    def test_public_prefix_mask_ignores_future_item(self):
        lines = ["|switch|p1a:|Primarina, L50|100/100", "|switch|p1b:|Scizor, L50|100/100", "|switch|p2a:|Heatran, L50|100/100", "|turn|4",
                 "|move|p1a:|Protect|p1a:", "|faint|p1b:", "|turn|5", "|-item|p2a:|Air Balloon", "|win|p1"]

        def parsed(lines):
            log = "\n".join(lines) + "\n"
            return public_examples(CATALOG, {"id": "toy", "group": "toy", "log": log, "canonical_sha256": digest(log.encode()), "source": "fixture", "sheet_mode": "public_unknown"})[0]

        first = parsed(lines)
        lines[7] = "|-item|p2a:|Shuca Berry"
        second = parsed(lines)
        self.assertEqual(encode(first[0]), encode(second[0]))
        self.assertEqual(first[0]["slots"]["p1a"]["label"], "protect")
        self.assertIsNone(first[0]["slots"]["p1b"]["label"])
        self.assertNotIn("p1b", first[2]["slots"])
        self.assertFalse(first[0]["masks"]["submission"])

    def test_split_hashes_and_bundle_checksum(self):
        with TemporaryDirectory() as tmp:
            out = Path(tmp)
            build_catalog(FIXTURES / "sources.json", out / "catalog")
            build_corpus(CATALOG, FIXTURES / "corpus.json", out / "corpus")
            altered = read(FIXTURES / "corpus.json")
            altered["records"].reverse()
            write(out / "shuffled.json", altered)
            build_corpus(CATALOG, out / "shuffled.json", out / "other")
            for split in SPLITS:
                self.assertEqual((out / "corpus" / (split + ".json.gz")).read_bytes(), (out / "other" / (split + ".json.gz")).read_bytes())
            fit_bundle(out / "corpus", FIXTURES / "baseline.json", out / "catalog", out / "models")
            load_bundle(out / "models")
            with self.assertRaisesRegex(ValueError, "patch mismatch"):
                load_bundle(out / "models", {**BASE["rules"], "patch": "1.2.2"})
            (out / "models/weights.json").write_bytes(b"{}")
            with self.assertRaisesRegex(ValueError, "Checksum mismatch"):
                load_bundle(out / "models")

    def test_preview_and_unfamiliar_six_generation(self):
        input_data = position("preview")
        preview = choose_four(CATALOG, input_data["own_six"], input_data["opponent_preview"], "closed")
        self.assertEqual(preview["coverage"], {"own": 360, "opponent": 360, "paired": 129600})
        self.assertEqual(len(set(preview["recommended"]["command"])), 4)
        field = position("field")
        teams = propose_sixes(CATALOG, field, budget={"team_beam": 12, "team_candidates": 60})
        self.assertEqual(teams["species_scanned"], 288)
        self.assertTrue(teams["teams"])
        self.assertTrue(all(validate_team(CATALOG, entry["team"]).status == "legal" for entry in teams["teams"]))

    def test_item_reveal_changes_pair_and_explanation(self):
        blank = advice(position("turn-open"))
        seen = advice(position("turn-item"))
        self.assertIn("stompingtantrum/p2a:1:h", blank["recommendation"]["id"])
        self.assertNotIn("stompingtantrum/p2a:1:h", seen["recommendation"]["id"])
        self.assertIn("air_balloon_ground_immunity", {entry.id for entry in seen["evidence"] if "e7" in entry.supported_by})
        self.assertNotIn("air_balloon_ground_immunity", {entry.id for entry in blank["evidence"] if entry.observed})
        self.assertGreater(len(seen["likely_replies"]), 1)

    def test_reply_aggregation_preserves_mass_and_expected_score(self):
        view = view_of(position("turn-open"))
        models = {"config": {"budget": {"belief_hypotheses": 6}}}
        belief = infer_opponent(CATALOG, view, models)
        scenarios = {row["id"]: row for row in belief.scenarios}
        grouped = reply_classes(CATALOG, view, belief, scenarios)
        self.assertLess(len(grouped), len(belief.replies))
        self.assertAlmostEqual(sum(reply.mass for reply in grouped) + belief.residual, 1.)
        actions = legal_joint_actions(CATALOG, view)
        for pair in (actions.verified[0], next(value for value in actions.verified if "/protect/" in value.id)):
            def benefit(replies):
                return sum(reply.mass * scenario_score(CATALOG, view, pair, reply.pair, scenarios[reply.scenario])[0] for reply in replies)

            self.assertAlmostEqual(benefit(grouped), benefit(belief.replies))


if __name__ == "__main__":
    unittest.main()
