# Commander semantics: separate M-D native migration candidate

**Research-only.** Do not repin the stable/live advisor, modify historical tests, attach to an external battle, or silently reuse old teacher/actor results as newly validated performance. This investigation was run on 24 Dec 2026. The accepted old pin remains `362d3972f02ecc7a1cf69de7d4415e37754202df`; the isolated candidate is **`7aa073fb2e466ad984fa24619312f87e42543a46`**.

## Independent authority and defect

In [4Gamer's Dec 19 interview](https://www.4gamer.net/games/886/G088682/20261216055/) (recorded Dec 9, lines 272–277), Pokémon Champions producer/development director Masaaki Hoshino explains that the swallowed Tatsugiri does not count as a valid target: a spread attack hitting the lone Dondozo should do normal single-target damage. This is direct developer evidence for current Champions-specific spread targeting (not a conclusion from another calculator or generic Scarlet/Violet rules).

The old JS native chooses an adjacent-foe target list containing both occupants; `sim/battle-actions.ts` sets `move.spreadHit` BEFORE its invulnerability step excludes the swallowed Pokémon. Damage is thus incorrectly multiplied by 0.75. Its single-target redirect already works; the defect is target-list cardinality, not merely a UI label. The [7aa upstream change](https://github.com/smogon/pokemon-showdown/commit/7aa073fb2e466ad984fa24619312f87e42543a46) (issue/PR #12528) filters Commander-occupied positions when selecting adjacent/ally/smart/pressure targets. It also includes a preceding Champions-specific Order Up change. The interview is not independent proof of that latter effect or of every other rule in 7aa.

Do not fix this by dividing the old calculated damage by 0.75: the rounding and targeting pipeline matter; protected/immune yet eligible combatants can still trigger spread reduction, and allAdjacent can include an eligible ally. Do not reinterpret Pokémon Showdown as the official game; use the direct developer rule to gate isolated test cases.

Observed local source SHA-256:
* old Champions scripts.ts `3f93e46ded524a54c329bfab6393d86561eabda7d507466cf86fd25e3dcd6192`; moves.ts `ea129b01aebd5735f9043e3ddb0857d523a3f4d72fedf6f3d5277f1f27f8f796`;
* candidate scripts.ts `c8fc286047397b87116996bf23b1ba10424de4c424834d41c675de60aca19ff1`; moves.ts `714ecbf5dd6f029b286dd944c5f6366d40a6f2958d624c737aefba461d6d3cc8`.
Other intermediate native files changed too; this is not a one-line patch to the old revision. Full migration requires fresh native/mechanical/catalog/model/observer/CI verification.

## Native old/new matched mechanics

Actual native legal registrations of six, native team preview and Commander activation, full HP host, identical +2 stages, deterministic maximum ordinary noncritical damage roll; accuracy succeeds, low-probability secondary effects disabled in both fixtures. No damage formula substituted. The solo control uses explicitly resolved native faint events in a synthetic lab to remove the fish/bench while retaining the host's +2 stages. Exact integer damage to host on both seats:

| Attack | Old linked | New linked | New solo (no second target) | New two eligible foes, including when second Protects |
|---|---:|---:|---:|---:|
| Liquid Voice Hyper Voice | 21 | **29** | 29 | 21 |
| Rock Slide | 15 | **20** | 20 | 15 |
| Heat Wave | 21 | **28** | 28 | 21 |
| Dragon Energy | 84 | **112** | 112 | 84 |

All 8 seat/move linked branches old incorrect spread flag true; new flag false, no swallowed damage and no bogus miss. Correct new linked equals old/native solo and new/native solo at the same roll. Genuine second eligible Milotic is actually hit in ordinary two-target fixture, retains reduction when protected, and doesn't imply the fish was hit. Earthquake with eligible own ally still reduced **28** in old and new; with own ally absent and swallowed fish the only nominal second occupant, old 28/new 39, exactly equal to solo 39. Single-target Moonblast chosen at either host or swallowed alias retargets to actual Dondozo for 61 damage in both revisions. Full results in `diagnostic-witness.json`.

Commander +2 stages remain applied once. Separate synthetic native fish-faint control: linked Curly Order Up adds Attack once (+2→+3) on either revision; after fish actually faints and is inactive, old still boosts to +3 and candidate holds +2. Record that as an upstream semantic correction with explicit test, independently verify in official software before claiming official certainty. The interview directly corroborates spread targeting only.

Six independent suites: four spread moves in both seats and two-eligible/protect controls; ally-count Earthquake; single-target alias; Commander/Order Up; separate native direct-damage projection endpoints and immutable baseline; unaffected mechanics. Scarf/normal/Trick Room/paralysis order, fresh Fake Out vs later Grassy Glide, weather 5/8 turn expiry, native Revival Blessing selection and half-HP revival, clone/step checks produced identical old/new outputs. Not a full cross-platform CI matrix.

## Isolated implementation

`runtime.cjs` validates only the two permitted revisions, exact Git HEAD, checked source cleanliness, already compiled native module and M-D format. For 7aa it builds a **separate research bridge instance**, keeping the ordinary stable bridge constructor and pin unchanged. `projection.cjs` is a separately versioned direct-hit display function requiring 7aa; it clones the input, calls native move modification/target enumeration, sets spread based on actual eligible native target list, rejects swallowed display rows, and uses the native damage pipeline. It is a conditional ordinary hit, not a prediction of survival/priority/accuracy. Old `src/python/kirlia/simulator/live-model.cjs` manually counts non-fainted slots for spread and historical `tests/js/completed-commander-spread.test.cjs` pins old 17 vs 23 expectations. Keep both old files untouched and migrate their semantics only in a versioned candidate. Never make that historical test "pass" by weakening assertions.

Actual separate research public observer smoke, `observer.cjs` against engine source SHA-256 `2c085bcbca07f33cfd2f8e1a3b5b9f5af325fce2afefac8d9b72b7ec1415205d`: exact synthetic one-world registration, only spectator prefix and student own registration/request. Primarina Hyper Voice→Dondozo old native displayed 7.0–8.2%, candidate **9.3–11.3%** (257 HP, new max 29). Neither displays swallowed Tatsugiri as attacker or target; both explain it cannot act or be hit separately. The meta engine already delegates target count to native `getMoveTargets`, so 7aa corrects that path without a heuristic override. Witness saved in `observer-witness.json`. No old/new mixed policy or live deployment.

## Historical impact (do not relabel old results)

Read-only scans of preserved experimental public data:
* Initial/replication forecast verification: 64 games/126 prefixes and 64 games/128 prefixes each; neither recorded Commander activation. First belief campaign 48 games/119 prefixes and order2 64/290 also had zero activation. Their observed cases lack this coverage; unchanged historical metrics are not evidence of correct Commander modeling.
* The frozen 192-game shared-slate holdout roster panel includes no six with both Dondozo and Tatsugiri, and student six lacks them; direct linked-board correction was outside that panel's coverage.
* **Teacher public corpus** 248 contexts: 32 explicit Commander activations in prefix (24 train, 4 calibration, 4 evaluation), 26 links actually active at that context (18/4/4). Six contexts (2/2/2) already show old spread flag on a sole host hit plus a miss on swallowed fish. The manifest has 11/64 Commander-capable roster groups (8 train, 1 calibration, 2 evaluation). These groups/native rollout labels and downstream actor/value comparisons require re-generation or new independent corrected-label training/validation. Cannot infer which training outcomes would flip from a prefix alone. Case IDs/provenance in `archived-context-audit.json`.
* Terminal race development: 16/64 archived cells have Commander-capable registration, 8 bring linked pair; replayed **all 16** fixed recorded legal command sequences under old (old terminal hashes verified) and 7aa. All 16 completed with same winners. Four public transcript divergences at step 1: old Dondozo Earthquake incorrectly emitted a miss against its own swallowed Tatsugiri; 7aa omits it. All committed hit records against a linked Dondozo in these cells were single-target and equal old/new. This is **fixed-command replay only**; planners could choose differently given corrected simulated counterfactuals. It neither validates full current competitive strength nor authorizes old weights/search to be mixed with 7aa. See `archived-command-replay.json`.

## Reproduce

Use a **separate** native checkout at candidate SHA, verified clean source, built with matching npm dependencies. Ordinary `tools/setup_simulator.py --regulation M-D` still prepares the original pin. Do not overwrite its runtime directory or database. On the research host the built candidate was independently prepared by the native-throughput worker; the same locked ts-chacha20 1.2.0 dependency was supplied via scoped NODE_PATH. Build dependencies should be installed per the separate candidate lockfile in a release environment.

```sh
# OLD and NEW are absolute paths to the two clean, compiled native roots.
KIRLIA_NATIVE_OLD="$OLD" KIRLIA_NATIVE_7AA="$NEW" node --test research/native_migration/migration.test.cjs
node research/native_migration/diagnostic.cjs "$OLD" "$NEW"
node research/native_migration/observer.cjs "$OLD" "$NEW" /path/to/experimental/meta_engine/engine.cjs
# Optional archive audit: pass workspace root with historical research checkouts.
python research/native_migration/audit_archive.py /path/to/workspace
node research/native_migration/replay_archived.cjs "$OLD" "$NEW" /path/to/archived/policy-lab
```

**Promotion gate remains open, not passed**: matched new candidate rule verification beyond these cases, broad native catalog/damage and observer validation, all supported deployment OS CI on 7aa, regenerated relevant labels/teacher and independently tested matched policies, and held-out offline battle outcomes under identical clocks. Any Rust oracle must be independently version-matched and checked; JS comparison here never treats Rust as already verified. Stable release and saved old benchmark artifacts remain unchanged.
