# Kirlia

Kirlia lets you play a complete **offline Pokémon Champions M-D doubles battle**, watch two local policies play, or study a finished replay. The native simulator resolves each move, target, Mega, switch, replacement and result. This edition is for practice and postgame review, not advice or automation during an external ranked or tournament battle. M-D is the current practice format; M-C data below are historical.

## Start practicing

On Windows with the pinned M-D simulator already installed, update the checkout first (`git pull --ff-only origin main`). Then **double-click `Watch and save offline practice.cmd`** in the repository folder. A local frozen actor plays the Trainer seat against a rule opponent using one of six identified high-placing tournament registrations. No repetitive typing, phone, private model folder or internet connection is needed to watch. **`Replay last offline practice.cmd`** verifies and shows the last saved watch match; it does not rerun timed inference.

Prefer to play yourself? Run `npm.cmd run practice` (macOS/Linux: `npm run practice`). For a new checkout, follow the [first-time setup and play guide](docs/MD_OFFLINE_ARENA.md). The guide also explains using your own team and testing optional actor-first search. Replay files contain your **entire registered six**; they stay on your computer.

## What has been tested?

- [Release evidence and reproduction](docs/MD_RECOVERY_RELEASE.md): complete native battles under decision deadlines, cold CLI behavior and remaining limits. These are simulations, not victories over the human registrants.
- [M-D public-roster panel](tests/fixtures/competitive/md-recovery-panel-v1.json): 18 tournament registrations; shared moves/items and imputed stat spreads are distinguished. The field is not a random ladder sample.
- [Preview and priority](docs/MD_RECOVERY_STRATEGY.md), [endgame, Speed and item checks](docs/MD_RECOVERY_ENDGAME.md), [public-state reconstruction](docs/MD_RECOVERY_PROJECTION.md). A changed heuristic or a passing test is not evidence of a higher game win rate.
- [Completed-recording review](docs/MD_COMPLETED_REPLAY_REVIEW.md): analyze historical observations with explicit uncertainty. No connected-device inference, matchmaking or control is used by the offline arena, the launchers or these benchmarks.

The repository also retains earlier simulator, research, capture and dashboard components. They are not required to practice. This release does not enable a phone mode, change the capture pipeline or validate recommendations on a current phone. The [archived setup and capture notes at ac260b1](https://github.com/SparkleYR/Kirlia/blob/ac260b1d2b3c2d7e64881d3c38c36bb9b447a83e/README.md) remain available for maintenance and completed recordings. Historical M-C statistics below do not describe M-D performance.

## Research and audited data

[Tournament-roster practice results: speed, preview and endgames](docs/MD_TOURNAMENT_PRACTICE.md).

[Run a local M-D simulated practice match](docs/MD_SIMULATED_PRACTICE.md) with evidence-based terrain, entry and guard state. Candidate, speed-world and preview experiments remain separate from the connected advisor.

[Review a completed M-D recording](docs/MD_COMPLETED_REPLAY_REVIEW.md): verify Mega form, mirrored switch-in and Protect evidence; compare conditional damage and inspect the paired offline benchmark. No changes to the phone service or default strategy.

The **Your next competitive team** section defaults to **My box · no new recruits**: species are constrained to the saved collection, while current M-C tournament/usage evidence guides sets and public sources supply item acquisition/prices. No shop/stat scan is required. The proposed six changes with the box, budget, pinned core and opposing roster. The [earlier box build](docs/CURRENT_BOX_TEAM.md) is a historical example. Add acquired Pokémon by name to automatically recompute; trial-only entries are excluded. Account scanning remains off by default.

The builder keeps item/species clauses, limits the default proposal to one Mega stone, preserves roster diversity during search and avoids unsupported field-dependent sets or Choice Scarf with Protect/setup. The score is a role/typing/evidence heuristic, not a win rate. The [unrestricted public-meta reference](docs/PUBLIC_META_BUILD.md) remains available as a separate mode. Save a target without changing current-team facts; after building the exact sets in game, explicitly confirm them to supply own-set knowledge to live advice. Nothing is bought or applied to the phone. A contradictory complete move menu still needs repeat confirmation before replacing a saved set.

The simulator is pinned at `1242c1e2d9763ba5b85d33f13aecb89bae19ae3d`, with Champions format `gen9championsvgc2026regmc`. The audited baseline is game 1.2.2 / Regulation M-C. The resolved catalog is separate from the historical June database `data/kirlia.db`.

```powershell
./tools/run.ps1 doctor
./tools/run.ps1 build-data --output out/champions.db
./tools/run.ps1 validate examples/vgc_teams.json
./tools/run.ps1 battle examples/vgc_teams.json --seed 7
./tools/run.ps1 analyze examples/vgc_teams.json --candidates 8 --samples 4
$env:PYTHONPATH = 'src/python'
python -m kirlia.train examples/vgc_teams.json --episodes 20 --seed 0 --output out/checkpoints/linear.json
```

The Showdown simulator supplies tested Doubles mechanics to the live partial-position adapter and offline research. Live counterfactuals are reconstructed from observed facts and explicit assumptions; they are not a complete synchronized copy of the phone battle. The separate full-team scenario analyzer and linear REINFORCE policy remain research baselines. Legacy C++ and neural/RLlib code remain optional prototypes.

Refresh a completed-month usage snapshot or rerun the replay experiment:

```powershell
python tools/update_meta.py --month 2026-09
python tools/train_replay_model.py --limit 500
python tools/train_replay_model.py --offline
python tools/collect_tournaments.py --limit 100 --format M-C
python tools/train_tournament_model.py
python tools/audit_legacy_replays.py
```

Only eligible replay models replace the packaged active model. Raw game data and the full source manifest remain in ignored `out/meta/`. Current packaged summaries record source dates, hashes, data splits and evaluation limits.

See [implementation status](docs/IMPLEMENTATION_STATUS.md), [initial audit](docs/PROJECT_AUDIT_2026-10-28.md), and [roadmap](docs/VGC_ROADMAP.md).

## Verification

```powershell
$env:PYTHONPATH = 'src/python'
python -m unittest discover -s tests/python
npm run test:bridge
```

Tests exercise real simulator mechanics, source/data integrity, API behavior, capture isolation, recorded phone OCR, per-slot HP, mirror information boundaries and stale advice suppression. Live phone/OCR/icon smoke checks require Windows and the connected phone; CI cannot replace those checks. Optional Torch tests skip when that research dependency is absent. The native C++ toolchain is not installed on the development PC.

For completed M-D journals, [review nameplates, missing recommendations, and Commander interactions offline](docs/MD_COMPLETED_DECISION_REVIEW.md). On Windows, drag a closed journal onto **Review completed battles.cmd**.
