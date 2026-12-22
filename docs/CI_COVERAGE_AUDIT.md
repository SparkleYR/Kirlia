# Python CI coverage audit: Windows 3.12, run 7

## Evidence and method

Historical baseline: `a3ee7d64d377d94a4fff1d94ed990c05056df3db`.
GitHub Actions [run 50986886535, job 157407911528](https://github.com/SparkleYR/Kirlia/actions/runs/50986886535/job/157407911528).
The authenticated GitHub job log confirms:

- Windows 3.12 installed Pillow 12.3.0, NumPy 2.5.5, and opencv-python-headless 4.14.0.94 through `.[live]`.
- Both pinned Showdown runtimes built, M-D SQLite was built, and Node bridge tests passed. **No M-C SQLite build step existed.**
- Python command was `python -m unittest discover -s tests/python` (not verbose). It reported **291 tests, one failure, 47 skips**, in 24.388 s. The failure was `test_capture_pipeline.TestCapturePipeline.test_ordered_usb_reads_archive_one_focus_gap_and_recovery`, at line 61, where only two of five expected capture records appeared. Failure and skips are distinct.
- The log has 291 ordered progress characters, including 47 `s` markers. It does **not** literally contain 47 named skip reasons. To reconstruct identities, the baseline test tree was read from `git archive a3ee7d64 tests/python`, parsed to enumerate test methods in default unittest discovery order (module, class, method lexicographical order), and aligned with the log. The enumeration has exactly 291 entries; the sole `F` at position 21 agrees with the actual named capture failure. The optional PyTorch test raises a module-level SkipTest, producing a synthetic unittest entry in the same position as its sole method. Paths and guards below were checked in baseline source. This is a reconstruction, not a rerun or literal verbose log.

## 47 skipped tests, classified

| Count | Root cause | Reasonable clean CI action |
|---:|---|---|
| 31 | `test_player` checks for `out/champions.db` at module import | Build M-C SQLite explicitly, in addition to existing M-D build |
| 1 | `test_field` requires a locally generated release catalog directory despite already shipping its exact pinned data | Use checked-in, hash-verified catalog manifest, retaining all assertions |
| 1 | Optional PyTorch module absent | Optional, bounded CPU-only neural smoke job on a supported Python version; not every default lane |
| 4 | `test_manual_policy` requires untracked generated full M-D model bundle, one method also needs sprites | Public pinned icons safe to install; not sufficient alone for all four. Separate synthetic CI tests or publish an explicit nonprivate model fixture with known provenance; do not train a new model just to silence skips |
| 5 | `test_ranked_replay` requires particular local traces/frames/video and sometimes the model bundle; two methods also need Windows OCR | Keep optional/local until approved redistributable scrubbed fixtures exist. Install no private recording or profile |
| 3 | `test_decision_stability` (2), `test_doubles_regression` (1): archived local manual/ranked traces and full model bundle | Keep optional/local. Synthetic and pinned public mechanics can be tested separately, not disguised as full recorded-phone verification |
| 2 | `test_actor`: local public-event cache (1), separate sibling practice-sheet directory (1) | Prefer versioned minimal public/synthetic test fixtures with the same assertions and provenance checks. Do not fetch a mutable large cache or private sibling files on every PR |
| **47** | | **32 recoverable immediately without private assets or new model training; 15 remain conditional unless purpose-built fixtures or separate optional neural job are introduced** |

### 31: Resolved Champions M-C database missing

All of these were skipped at the class-level `READY=(ROOT/'out/champions.db').is_file()` gate, because the workflow created only `out/champions-md.db`. Installed Python dependencies and pinned M-C simulator are already adequate. Explicit M-C build is the correct fix, not weakening the guard or copying the M-D database to the M-C filename.

`test_player.TestConstrainedTeamBuilder` (11):

1. `test_box_default_needs_no_shop_scan_and_uses_only_owned_nontrial_species`
2. `test_build_respects_collection_item_clause_legality_and_does_not_mutate_facts`
3. `test_composition_tradeoff_keeps_the_compromise_and_both_specialists`
4. `test_expired_shop_price_and_trial_only_species_are_not_available_by_default`
5. `test_incineroar_pivot_retains_a_matching_bulky_usage_spread`
6. `test_manual_add_remove_handles_aliases_and_permanent_copy_of_trial_species`
7. `test_pair_support_is_event_backed_and_not_a_win_rate`
8. `test_planned_acquisition_is_not_owned_and_clears_only_after_permanent_addition`
9. `test_public_item_prices_override_bad_ocr_without_rewriting_account_facts`
10. `test_scouting_field_and_custom_opponent`
11. `test_shop_stock_is_distinct_from_ownership_and_budget_is_enforced`

`test_player.TestPlayerAPI` (8):

1. `test_account_scanning_defaults_off_and_does_not_read_shop_as_own_facts`
2. `test_add_box_build_and_save_route_is_default_and_validates_complete_team`
3. `test_catalog_labels_include_moves_but_owned_species_exclude_mega_forms`
4. `test_confirmed_built_target_restores_full_own_sets_and_can_disable_scanning`
5. `test_default_meta_plan_needs_no_inventory_or_balance_and_validates_as_a_whole`
6. `test_inventory_and_builder_routes_preserve_player_facts`
7. `test_opening_check_runs_four_cells_without_mutating_profile`
8. `test_saving_target_does_not_promote_planned_sets_to_current_facts`

`test_player.TestPlayerKnowledge` (12):

1. `test_bad_shop_price_is_atomic_and_does_not_mark_item_owned`
2. `test_explicit_owned_menu_can_establish_a_quantity_lower_bound`
3. `test_legacy_ambiguous_ownership_is_retracted_with_audit_evidence`
4. `test_lobby_slot_change_does_not_reuse_another_slots_moves`
5. `test_multiple_instances_and_trial_access_are_preserved`
6. `test_new_complete_menu_replaces_stale_moves_only_after_repeat`
7. `test_opposing_observations_never_enter_own_saved_sets`
8. `test_shop_listing_and_selected_description_are_not_item_ownership`
9. `test_storage_summary_is_assigned_to_its_heading_not_another_team_member`
10. `test_team_slots_do_not_share_changed_sets`
11. `test_unverified_restored_record_is_not_promoted_to_a_fact`
12. `test_verified_import_survives_reset_and_restart_without_battle_effects`

### 1: Field prior constraint fixture

- `test_field.FieldTests.test_priors_and_constraints`: old test required `out/engine/md/release-0.1.1/catalog/manifest.json`. The checked-in `tests/fixtures/engine/sources.json` pins the exact snapshot SHA-256 `53c44fdb452eb477e16ee832c21b708c4fd57da7ad0efdf41f66321dba077af3`, matching the distributed `resources/md-field.json.gz` catalog digest. The revised test uses that source manifest directly; both loader and `read_field` validate compatibility. All original assertions remain. No extra download, fake release directory, or bypass of catalog matching.

### 1: Optional neural module

- `test_model.TestModel.test_model_forward_pass`: module raises `unittest.SkipTest` when `torch` unavailable. This is the sole method in the skipped module, not a separate set of extra failures. It tests batched/unbatched shapes of the optional TransformerActorCritic prototype, rather than the production VGC search. Installing `.[neural]` broadly across Windows/Linux × 3.12/3.14 adds large optional dependencies and potential wheel incompatibility. Prefer a separate explicitly enabled CPU-only Python 3.12 smoke lane with a tested PyTorch pin and a targeted command, if maintained. Never install optional distributed/GPU stacks just to obtain zero skips.

### 4: Untracked full M-D model bundle

These share the class-level guard for `out/engine/md/audit-v2/validated/models/manifest.json` and `out/champions-md.db`. M-D SQLite was present; the generated model bundle was not.

- `test_manual_policy.ManualPolicy.test_boosted_mimikyu_exposes_a_faster_ko_and_guard`
- `test_manual_policy.ManualPolicy.test_md_preview_covers_the_official_registration_list` (also checks `out/sprites/kirlia-icons.json`)
- `test_manual_policy.ManualPolicy.test_partial_preview_and_missing_set_fall_back`
- `test_manual_policy.ManualPolicy.test_uses_paired_models_only_for_manual_recommendations`

`tools/setup_live.py` installs the pinned public sprites and appropriate attribution. Do not imply it also creates the full M-D model bundle. The prior M-D tactical stress test already uses a packaged frozen preview model and public prior fixture; future clean-room integration tests can use those paths while preserving checks for the separately generated full advisor.

### 5: Optional recorded ranked sessions and platform-specific OCR

- `test_ranked_replay.RankedReplay.test_failed_preview_and_nicknamed_opponent_through_live_entrypoint`: M-D bundle, particular failed-preview trace and recorded frame directory.
- `test_ranked_replay.RankedReplay.test_visible_numbered_tabs_for_all_four_selections`: M-D bundle and local first-ranked MP4.
- `test_ranked_replay.RankedTargetReplay.test_corviknight_endgame_uses_observed_boost_and_targets`: M-D bundle and particular completed timeout trace.
- `test_ranked_replay.RankedTargetReplay.test_countdown_obscuring_close_combat`: Windows OCR and specified timed-target trace/frame directory.
- `test_ranked_replay.RankedTargetReplay.test_ranked_timeout_screens_through_windows_ocr`: Windows OCR and specified timeout trace/frame directory.

Windows runner OS alone is insufficient. Public regression fixture alternatives must be curated and explicitly redistributable; raw local footage, nickname/user identifiers, private traces, and private model bundles are not CI install dependencies.

### 3: Optional recorded manual/ranked decisions

- `test_decision_stability.DecisionStability.test_recorded_decisions`: specific two local completed game traces plus full M-D bundle.
- `test_decision_stability.DecisionStability.test_sun_decisions`: local completed sun game trace plus full M-D bundle.
- `test_doubles_regression.Doubles.test_full_rain_trace`: local completed manual rain trace plus full M-D bundle.

The M-D DB dependency is already satisfied. Leave these as explicitly local recorded-session end-to-end checks; never turn a synthetic equivalent into a claim that the private replay was validated.

### 2: Local actor training/practice inputs

- `test_actor.ActorTests.test_held_out_partitions`: missing `out/tournaments/md-20261217/all.json` public-event collection cache. A fresh download would be mutable and could invalidate the frozen split; instead, maintain a pinned, consent-safe minimal public/synthetic split fixture and check no overlap. Existing engine tests already exercise synthetic split integrity, but do not establish the old full local split.
- `test_actor.ActorTests.test_both_partners_remain_in_all_pair_variants`: missing `../vgc/public/salamence.txt` sibling practice-sheet export (relative to repo). `paired_options()` also uses practice configurations. Do not assume the sibling workspace exists or publish private/team data just to make CI green; extract a versioned synthetic practice-sheet fixture when its equivalence is clear.

## Recommended workflow boundary

Before normal verification, install existing `.[live]`, pinned Node and both pinned Showdown runtimes; explicitly build both catalogs:

```text
python -m kirlia build-data --output out/champions.db
python -m kirlia build-data --regulation M-D --output out/champions-md.db
```

Check both files' format/revision, not simply existence. Optionally install pinned public sprite resources for icon-related capability checks, never an untracked model or personal data. Run `python -m unittest discover -v -s tests/python` so future job logs show actual skip identities/reasons, and track expected optional categories explicitly. Separately execute all newly enabled M-C inventory, team-builder and API cases; do not declare coverage recovered merely because skip count declines.

Expected historical coverage improvement from M-C build plus the pinned field fixture alone: 32 fewer skips, from 47 to 15, **conditional on otherwise identical test inputs and successful execution**. New tests introduced since baseline can change totals, and new failure(s) would remain failures to investigate. An optional neural CPU job, dedicated public/synthetic test assets and actual authorized physical-phone sessions are separate coverage lanes; zero reported skips is not the objective.

## Capture regression and verification

Two immediate reads can finish on one monotonic clock tick. Before the fix a zero-span FPS calculation raised before the second frame was recorded; the generic handler mislabeled this as a transport gap. Freezing the clock reproduced the historical two-record signature. The fix leaves the previous FPS estimate unchanged until elapsed time is positive. The original five-record expectation and an identical-timestamp regression both pass without sleeping or retrying.

Only errors reported by the capture provider and classified as actual transport or lost focus create gaps. Unexpected sampling, processing, rate, archive-schema or queue errors stop the pipeline, invalidate old advice and surface the internal phase; archive I/O failure disables archiving separately. Twenty-nine targeted capture and USB adapter tests passed on the cloud host. No transfer, buffering, polling or target-rate knobs were changed. An alternating synthetic replay of 8,000 immediate 16 KiB samples per sweep (five old and five new) preserved all 8,000 frame and archive events in every sweep. Median host overhead was about 95 versus 116 μs/frame; paired timing ratios ranged from 0.68 to 2.19 on the loaded shared host. This measurement does **not** establish physical phone throughput equivalence.

The updated public runner prints every skipped test ID and exact reason, writes a job summary, and fails if a skipped test/reason pair is not an explicitly reviewed optional case. Running fewer optional skips is allowed. It checks both public regulation catalogs and simulator revisions plus the pinned public icon set; it never installs private recordings or weights. Linux cloud validation does not stand in for the four GitHub OS/Python jobs or a physical Windows USB session.
