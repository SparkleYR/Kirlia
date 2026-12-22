# Kirlia Doubles offline release 0.1.1

The [December 3 implementation audit and refit](DOUBLES_ENGINE_TRAINING_AUDIT.md) compares these archived weights with the 0.2.0 offline engine on a later block of games.

This release runs the E0–E9 workflow for Pokémon Champions M-D, patch 1.3.0, using Python and local files. It validates bounded registration and command contracts, evaluates a chronological public Showdown pilot, and produces provisional team, preview, and turn recommendations. The release decision approves offline research use. Account setup belongs to the next stage.

## Reproduce the release

From the repository root in PowerShell, build the fixture release from the checked-in static snapshot and authored cases.

```powershell
python tools/run_engine_offline.py --out out/engine/md/rebuild-fixture
```

To reproduce the launch pilot, use its frozen canonical input. Each command runs in a fresh Python process with socket and DNS access disabled. The release directory includes the Python runtime source, catalog and provenance, model and calibrator, training and split manifests, action vocabulary, parameter ledger, challenge outputs, and scorecards.

```powershell
python tools/run_engine_offline.py `
  --out out/engine/md/rebuild-pilot `
  --replays out/engine/md/release-0.1.1/inputs/pilot-replays.json `
  --baseline-freeze out/engine/md/e0
```

The CLI and Python interfaces can load the release without fitting or using the source checkout. For example, from the repository root use the bundled runtime and a timestamped position fixture.

```powershell
$release = 'out/engine/md/release-0.1.1'
$env:PYTHONPATH = "$release/runtime"
python -m kirlia.engine advise --models "$release/pilot/models" --position "$release/fixtures/turn-item.json"
python -m kirlia.engine preview --models "$release/pilot/models" --position "$release/fixtures/preview.json"
python -m kirlia.engine team --models "$release/pilot/models" --field "$release/fixtures/field.json"
```

Use `fixture/models` for a bundle built without the public pilot. Use `--development-only` to stop before test scoring during a new investigation. Preserve the original run directory to keep its artifacts immutable. Raw public provider material stays in the local cache.

Two fresh builds reproduced 73 of 75 hashed files byte for byte, including both test scorecards, models, splits, ledgers and advice examples. The hardware profile and test log contain elapsed times. The Python suite ran 201 tests with one skipped. All 20 engine contracts passed. On Windows 11, Python 3.14.7 and a 12-logical-CPU Intel host, the fresh-process advice example took 0.81 seconds at p50 and 0.82 seconds at p95 over ten runs.

## Coverage ledger

The official list contained 288 registration entries and 178 held items. All mapped to distinct resolved rows in the pinned Showdown snapshot. The type, move, form, item, ability and callback inventories have explicit dispositions. The 126 additional upstream-available species or variants are recorded as outside this enumeration pending eligibility interpretation. The extractor parses TypeScript syntax and records unevaluated code locations. [Official regulation](https://champions-news.pokemon-home.com/en/page/878.html) · [Official Pokémon list](https://web-view.app.pokemonchampions.jp/battle/pages/events/rs179440087330payxlf/en/pokemon.html) · [Official item list](https://web-view.app.pokemonchampions.jp/battle/pages/events/rs179440087330payxlf/en/item.html) · [Pinned reference](https://github.com/smogon/pokemon-showdown/tree/362d3972f02ecc7a1cf69de7d4415e37754202df)

| Scope | Denominator | Independently checked | Represented | Unknown or conflict | Inapplicable |
|---|---:|---:|---:|---:|---:|
| Official registration entries | 288 | 288 | 0 | 0 | 0 |
| Official held items | 178 | 178 | 0 | 0 | 0 |
| Raw source-object fields | 53,297 | 0 | 51,219 | 2,078 | 0 |
| Form–move relations | 23,590 | 34 | 23,556 | 0 | 0 |
| Form–ability slots | 779 | 1 | 778 | 0 | 0 |
| Form–type relations | 634 | 0 | 634 | 0 | 0 |
| Activation–item relations | 87 | 0 | 87 | 0 | 0 |
| Type-chart fields | 374 | 0 | 324 | 0 | 50 |
| Aliases | 2,555 | 0 | 2,446 | 109 | 0 |
| Published patch assertions | 42 | 40 | 0 | 2 | 0 |

The patch reconciliation covers 34 newly published learnset edges, five accuracy changes and Rock Slide’s 20% flinch parameter. Flash Fire through Mega Evolution and Stalwart with substitutes and redirection remain open semantic checks. The raw ledger counts 2,341 unevaluated expressions. Several expressions can occur within one field. The rule and registration evidence is broader than the independently verified battle behavior. [Official patch notice](https://champions-news.pokemon-home.com/en/page/877.html)

## Held-out scorecard

The frozen sample had 112 public M-D Showdown uploads. Nine marked as open sheet were excluded from the public-visibility-unknown population. The remaining partitions contained 20 training, 27 development, 28 calibration and 28 test games. One player ID and one identical six overlapped training and test. The pilot uses in-log clocks and verified format text. Its groups are games. It has zero adjudicated event or series labels and no independent seal. [Replay API](https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md)

| Endpoint | Frozen comparator | Held-out result |
|---|---|---|
| Executed moves over the species learnset | Species counts | Log loss 2.716 → 2.471 nats per identifiable execution. Paired benefit 0.244, game-cluster 95% interval 0.192–0.300. Top three 56.7% → 61.9% across 504 observed executions from 684 occupied-slot opportunities. |
| Status moves | Species counts | Top three 61.7% → 61.0%. The 0.65 percentage point decrease is inside the two-point regression guard. |
| Observed outcome | Side-symmetric 50% baseline | The logistic challenger scored Brier 0.196 against 0.250 across 28 games and 356 perspective-turns. Game-cluster benefit interval 0.024–0.083. Opening-turn Brier 0.236 and late-turn Brier 0.157. The archived model selected the 50% baseline because the development interval crossed zero. |
| Preview lead agreement | Type and role heuristic | Learned reply prior changed top-three agreement from 26.7% to 24.4% across 45 previews. Paired difference −2.2 points, 95% interval −7.5 to 0.0. The baseline retains the agreement advantage. |
| Fully revealed bring-four | Type and role heuristic | Exact agreement 3/36 → 5/36 with the learned prior. This small slice measures agreement with visible choices. |
| Compatible submitted pairs | Legal uniform, synthetic fixture | Two held-out fixture labels, one exact. Partial log loss 1.060 → 0.107. Real private commands, submitted targets and voluntary switches remain censored. |

The selection path retained the linear execution challenger after its 0.171-nat development improvement. The hierarchical count challenger gained 0.0026 nats with an interval of −0.0007 to 0.0093, below the 0.01 target for that comparison. Development loss for the selected model continued to improve at 5, 10 and 20 training games, from 2.767 to 2.645 to 2.508. **No task met the saturation rule.** Submitted sets, calibrated opponent pairs, action-conditioned value, expert acceptability and interactive win rate have insufficient labeled evidence. Boosted, neural, transfer, ensemble and offline policy improvement rungs were stopped at their data and overlap gates.

### Command and recommendation audit

The independent enumeration fixture matched all 24 expected IDs. The tests cover commitment and replacement, double-switch and second-Mega exclusion, occupancy changes, temporary move expiry, target fainting, actor ownership, repeated construction, split order, patch and checksum rejection, and concealed item visibility. The unsupported interaction fixture retains 40 verified commands and exposes 38 conditional commands.

The full search example scans 288 forms and proposes five catalog-legal sixes against three named archetypes. The preview engine compares 360 ordered commands per side, or 129,600 pairs. Team and preview scores use type and move coverage, role mix, defensive exposure and bounded search. Matchup probabilities and strategic superiority need played outcomes and expert labels.

The Air Balloon fixture changes Garchomp’s recommendation from Stomping Tantrum into Heatran to Dragon Claw into Latias. The item evidence is linked to the visible reveal. Changing the reveal to the opposing side’s private audience produces the same decision ID for the acting side as the pre-reveal view. Grouping replies that the tactical scorer treats identically preserves their probability mass and expected score. The example budgets still leave 25–43% mass unscored, including the explicit unseen-set allowance. The engine reports these recommendations as qualified and returns the adverse reply class and alternatives.

The held-out public reducer logged 28 unparsed event occurrences in 18/28 games. Of 356 perspective-turns, 122 follow a previously unparsed event in the same game. This measures exposure to an unparsed message. Claiming that those 122 decisions changed would require a reconstruction audit.

## Ticket handoff

| Ticket | Implementation and reproduction | Acceptance and remaining evidence |
|---|---|---|
| E0 | `tools/freeze_engine_baseline.py` and frozen experiment config. Run `python tools/freeze_engine_baseline.py --out out/engine/md/e0-recheck`. | Reproduced 635 first and 1,443 top-three predictions over 2,121 historical executions. Cached tournament retraining matched 75.44% recall over 176 held-out teams. Historical M-C results carry their own format and artifact hashes. |
| E1 | `catalog.py`, `tools/export_engine_catalog.cjs`, `sources.json`, and the compressed static inventory. Run `kirlia.engine catalog` through the release command. | All official enumerated IDs reconciled. Patch callbacks, cosmetic variants and unpublished client behavior await verification. |
| E2 | `corpus.py`, `events.py`, `tools/collect_engine_replays.py` and extended Limitless collection. Run `kirlia.engine corpus` through the release command. | Independent split hashes reproduce after a reordered input. Only explicitly adjudicated played series receive outcome labels from event intake. Replay prefixes preserve missing submission and target intent. |
| E3 | `views.py`, `actions.py`, and exact command fixtures. Run `python -m unittest discover -s tests/python -p 'test_engine*.py'`. | Identity, phase, and eligibility gates pass in the authored cases. More client request examples are needed for disguise, timers, state reset across Bo3 games, and rare forced choices. |
| E4 | `beliefs.py`, `models.py`, and count/linear comparators. Run `kirlia.engine fit`. | The execution challenger improves on the pilot. Compatible-set and paired-policy hypotheses still need later visible sheets and recorded private commands. |
| E5 | `models.py` and `evaluate.py` with clustered intervals and calibration. Run `kirlia.engine evaluate --split development`. | Symmetric outcome estimation improves on the held-out observational baseline. Action values require supported decisions and next-view trajectories. Expert strategic labels are absent. |
| E6 | `teams.py` and field/preview fixtures. Run `kirlia.engine team` and `kirlia.engine preview`. | The legal six and ordered preview contracts work offline. The preview prior loses on the primary agreement metric. Matchup estimates need final pairings, roster diversity and adverse-field validation. |
| E7 | `advice.py`, visibility variants and exact command goldens. Run `kirlia.engine advise`. | Advice reacts to the relevant item evidence and exposes unresolved branches. Psych Up and Wonder Room need independently worked battle effects, and priority, redirection and guard interactions need broader parity coverage. |
| E8 | `baseline.json`, development ladder and held-out scorecard. Run the release command with `--development-only` to inspect comparisons without scoring the test. | The chronological pilot is reproducible. The learning curve is still rising and the saturation rule has not triggered. |
| E9 | `bundle.py`, `tools/run_engine_offline.py`, and release checksums. Run from a fresh output directory. | CPU-only contract release with an open chronological pilot. A later independently held M-D block and blinded experts are required before strategic release. |
