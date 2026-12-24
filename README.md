# Kirlia Live

Kirlia reads the English landscape screen of an Android phone running Champions. The Windows launcher starts the Regulation M-D doubles advisor. It ranks leads, reserves and legal actions, shows likely opposing sets and plans, and learns from completed manual ranked doubles matches.

## Play with live advice

1. Open **Start Kirlia Live.cmd** in this checkout. The [local dashboard](http://127.0.0.1:8765/) runs on this PC.
2. Connect the phone by USB, enable USB debugging, authorize this PC and open Champions. Click **Connect phone** if capture is idle.
3. Verify **Your six** before team preview. Use **Correct readings / supply your team** and **Apply corrections** to supply your actual sets. Load the Salamence and Sneasler preset only if it matches your in-game team.
4. Play manually. Check the opponent preview and the likely sets under **Suggestions & warnings**. Correct a missed portrait or move before trusting the next recommendation. The launcher leaves autoplay off.

### Live doubles policy

The default M-D advisor allows one personal Protect-style move across your pair per turn. The same Pokémon can try Protect again next turn. A confirmed success reduces its next chance. Endure, Wide Guard and Quick Guard are separate choices. Kirlia still simulates opposing double Protect. If both of your slots are forced to use personal guards, Kirlia withholds the joint plan. Snow uses the simulator's Snowscape condition with the observed duration.

The Windows launcher, PowerShell script and M-D service default to `switch-entry`. Kirlia checks early survival and the risk to an incoming Pokémon on turns 1–3. To change modes, finish any active match and run one of these commands from PowerShell.

| Launcher | Additional search |
| --- | --- |
| `.\tools\restart_live.ps1` | Early survival and switch-in checks (default) |
| `.\tools\restart_live.ps1 -Review survival` | Check unanswered double knockouts on turns 1–3 |
| `.\tools\restart_live.ps1 -Review standard` | Run the primary search alone |
| `.\tools\restart_live.ps1 -Review winpath` | Compare completed endgames with all four known per side, up to three survivors each and five in total |
| `.\tools\restart_live.ps1 -Review broader` | Try more endgame actions and targets in the same paired evaluation |

The worker keeps the completed primary advice during review. An override requires a complete comparison and agreement across the simulated sets. The dashboard exposes the selected mode at `/api/live/model` under `live_policy`. An ordinary restart restores `switch-entry`. The practice trials did not establish a consistent win-rate gain for the challengers.

After a manually played Ranked Doubles recording closes, Kirlia cross-checks earlier announcements against later visible menus. Two independent frames must agree on the exact opposing species and move. Recovered legal executions count once per game in local move history. They do not establish a permanent moveslot or alter earlier decisions. The completed-session tools also report whether the displayed simulations included those moves.

## First installation

From the checkout root on Windows, use Git, GitHub CLI, Python 3.10+, Node.js 22.18+ with npm, Windows English OCR and Android Platform Tools. Put adb on PATH or at `C:/platform-tools/adb.exe`.

```powershell
npm.cmd ci --ignore-scripts
python -m pip install -e ".[live]"
python tools/setup_live.py
python tools/setup_simulator.py --regulation M-D-live
```

The launcher builds the pinned live simulator if missing. The CLI equivalent is `python -m kirlia serve --connect` from this directory. It uses the checked-in `models/md-live` bundle and checks compatibility with the live simulator and catalog. The historical M-C service is available with `--legacy-mc`. Live play needs no practice match, replay viewer or research checkout.

## How Kirlia reads a team

The [M-D registration snapshot](src/python/kirlia/resources/md-live-teams.json.gz) indexes the [v2 tournament data](https://github.com/SparkleYR/Kirlia/tree/7c1f9b2/research/meta_only) through 2026-12-23. It contains 1,824 registrations from 25 events, including 196 top-eight finishes and 1,134 distinct lineups. Registrations can repeat. Tournament results are a proxy for high-level play. They do not measure ranked-ladder usage directly.

Kirlia compares all visible teammates and prioritizes compatible full team sheets. For each species it looks for the closest group sharing at least two partners with four registrations across two events. Each extra matching partner triples the weight, as does a top-eight finish. Strong agreement narrows the item and ability used in simulation. Kirlia keeps alternatives where the evidence is split. Revealed facts override predictions.

For example, Garchomp with Basculegion, Floette-Eternal, Incineroar, Rillaboom and Sneasler points to Garchompite Z. A different six with Heatran, Regieleki and Froslass points to Choice Scarf. Tyranitar teams can combine sand with Trick Room or lean on Sand Rush. Kirlia checks the supporting moves, including Trick Room on Farigiraf alongside Mega Froslass, before showing a plan.

In an exploratory check, each top-eight entry was predicted with its event excluded. Among species seen in other events, first-choice item accuracy was 955/1,174 (81.3%) versus 818/1,174 (69.7%) using the most frequent item by species. Abilities scored 1,140/1,170 (97.4%) versus 1,130/1,170 (96.6%). These are individual predictions before team-wide item reconciliation. The same snapshot informed tuning, and the check does not measure battle wins.

Kirlia stores confirmed opposing move observations from up to 200 completed manual Ranked Doubles games in `out/live/md-dashboard/md-observations.json`. Each species and move pair counts once per match. The history adjusts future move weights locally. Guessed items, abilities and unplayed suggestions never become learned observations. The neural weights remain frozen.

## Archived research and M-C notes

The following materials document earlier experiments and formats. Their simulator pins and performance estimates apply only to those versions.

[Tournament-roster practice results: speed, preview and endgames](docs/MD_TOURNAMENT_PRACTICE.md).

[Run a local M-D simulated practice match](docs/MD_SIMULATED_PRACTICE.md) with evidence-based terrain, entry and guard state. Candidate, speed-world and preview experiments remain separate from the connected advisor.

[Review a completed M-D recording](docs/MD_COMPLETED_REPLAY_REVIEW.md): verify Mega form, mirrored switch-in and Protect evidence; compare conditional damage and inspect the paired offline benchmark. No changes to the phone service or default strategy.

The **Your next competitive team** section defaults to **My box Â· no new recruits**: species are constrained to the saved collection, while current M-C tournament/usage evidence guides sets and public sources supply item acquisition/prices. No shop/stat scan is required. The proposed six changes with the box, budget, pinned core and opposing roster. The [earlier box build](docs/CURRENT_BOX_TEAM.md) is a historical example. Add acquired PokÃ©mon by name to automatically recompute; trial-only entries are excluded. Account scanning remains off by default.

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
