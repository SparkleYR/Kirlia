# Sealed offline strategy factorial trial

This is an **experimental offline practice study**, not a change to live defaults. It requires the exact existing private M-D forecast bundle, frozen public panel and pinned simulator. No hidden opposing set, lead, item, ability or stat points enters preview selection; simulations receive only the public preview/log projection, the player's own registered six and the forecast adapter's hypotheses.

## Predeclared design

- Six opaque, previously unplayed holdout IDs: `trick-room-clock-3`, `sun-clock-3`, `screens-clock-3`, `setup-clock-3`, `priority-clock-3`, `defensive-clock-3`.
- One newly declared game seed, `52997`, both seats, four conditions: reference (ordinary trained preview, stock forecast), worlds-only (ordinary preview, alternative public-forecast world selection), preview-only (stress preview, stock forecast), both.
- 48 scheduled games, one process at a time. Arms rotate by roster/seat and seat order alternates. The reference opponent uses the roster's existing fixed lead and existing public-view defensive controller. All practice arms use the same existing staged practice controller. No tuning or roster substitutions during holdout.
- Five-second absolute preview and action deadlines; the existing equal 8192 simulator-choose ceiling. Module readiness/warmup and terminated worker cleanup are logged separately. Preview's common first-four fallback and action/replacement first-legal fallback remain shared. Preview uses only available public six and player's registration. Forced replacements are separately timed, not treated as planner action successes.
- Independent uncertainty unit is the roster. Report paired factorial marginal and interaction effects, all incomplete/censored outcomes, missing-outcome bounds, delivery/fallback performance, and actual alternative-world exposure. Six synthetic roster clusters are descriptive; no universal win-rate or deployment claim.

## Freeze and run

Use an isolated checkout whose `src/python/kirlia` Git tree is exactly `d3c936dc2b26f02e46b37680b84f024df61b5f07` (the production subtree of e17bb31b6eb5ad8ebacbfa505ff0db45ca72a072). A child commit publishing only these offline tools/docs is valid. The supervisor checks Git working/index status of the production subtree and consumed data blob identities; it does not read unrelated UI source into its manifest. Exact panel, model manifest, database, pinned simulator revision and strictly consumed raw assets are fingerprinted. Offline source/manifest text is LF-canonicalized.

From the checkout, with the pinned simulator built and the existing M-D SQLite catalog and private frozen model available (replace the example paths):

```sh
python tools/strategy_factorial_trial.py freeze --contract ../factorial-output/contract.json --models /path/to/existing/models --database out/champions-md.db
python tools/strategy_factorial_trial.py run --contract ../factorial-output/contract.json --models /path/to/existing/models --database out/champions-md.db --python /path/to/python --out ../factorial-output/games
```

For exact scientific replay after publication, use the byte-pinned `tests/fixtures/competitive/md-strategy-factorial-v1.json` with the `run` command rather than freezing new inputs. Unrelated documentation-only Git attributes are not inference sources; actual raw assets are checked directly.

For a measured tranche, add `--max-games N`; resume the identical command afterward. The supervisor creates one immutable completed JSONL row per verified game, preserves censored rows rather than rerunning them and retains failed attempts separately. No second process may hold the campaign lock. On interruption, inspect the portable exclusive `factorial.lock` owner (PID, host, random token and UTC time). Only after verifying that the old supervisor AND its simulator/adapter child have stopped, and no replacement supervisor is active, manually rename the lock to a stale/archive filename; never remove a live or uncertain lock. A normal exit releases its own lock. An error stops for triage; do not selectively rerun unfavorable outcomes. Progress and completed results omit hidden forecasts and registration details, retaining only fingerprints.

To summarize verified rows (paths depend on the output location):

```sh
python tools/report_strategy_factorial.py --contract ../factorial-output/contract.json --rows ../factorial-output/games/*/*.completed.jsonl
```

This protocol is not the earlier `offline-clock-v1` experiment; its frozen roster/seed input validation has not been relaxed.

Completed numerical results and limitations: [factorial outcomes](MD_STRATEGY_FACTORIAL_RESULTS.md). The [public evidence](evidence/factorial/README.md) reproduces the complete numerical reporter.
