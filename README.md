# Kirlia

[Manual M-D doubles](docs/MD_MANUAL.md) uses the paired self-play checkpoints for the bring, leads and turn recommendations. The dashboard identifies the model used for each recommendation.

[Independent M-D strategy audit](docs/MD_STRATEGY_AUDIT.md) compares the frozen planner against several opponent policies, recent top tournament sheets and held-out public battle positions.

[Full-game M-D study and GPU training](docs/MD_GAMES.md) · The 18 December offline runner simulates battles through a terminal result. The learned evaluator can identify a turn to study in a completed game. Try `python -m kirlia.engine.trajectories docs/md-turn-study.log` with the package installed.

For offline M-D preparation, see [the 17 December field model](docs/MD_FIELD.md). It ranks public sets using partner context and feeds tournament rosters to the offline team search. The legacy dashboard below has a separate M-C builder.

A local **Pokémon Champions live match assistant for an Android phone connected by USB**. The browser shows the phone screen and current observations. A separate, always-on-top desktop window shows suggestions, short reasons, and warnings.

The previous decision-study interface has been removed. The simulator and training CLI remain development tools behind the assistant.

**Play a complete offline M-D battle:** `npm run practice` (PowerShell: `npm.cmd run practice`). Choose your four, moves, targets and replacements against a local opponent. [Setup, team import, self-play and verified replays](docs/MD_OFFLINE_ARENA.md). No connected phone or model download is needed for the default opponent.

## Scout matchups without connecting a phone

Run `./tools/run.ps1 serve` and open the local dashboard at `http://127.0.0.1:8765/`. In **My box**, pin any owned core you want to keep. Enter an opposing six to compare against that preview, or leave the field blank to compare against four representative M-C tournament rosters. The alternatives show which opponent each six covers better. Choose a candidate to view or export its exact sets.

The builder shortlists feasible sixes under collection and item constraints. For each finalist, it compares 90 choices of lead pair and reserves against all 15 opposing lead pairs. It scores attack coverage, partner support, reserve exposure and difficult leads. The gap shown for each matchup is the heuristic advantage of the strongest candidate considered for that opponent. The first team minimizes a combination of the largest gap and the submission-weighted mean gap. Alternatives prioritize opponents the displayed teams cover poorly. The field summarizes 556 historical training submissions grouped by species overlap. These scores have no win-probability calibration.

Select **Simulate opening turns** on a matchup to check two candidate lead-and-reserve selections per side in Showdown. The opening starts at team preview and includes switch-in abilities, field effects and both reserves. The simulator tests up to six paired actions per side with two seeds, shows its preferred four and lists a conditional first turn against each opposing lead. The opposing sets and spreads are hypotheses derived from the archived M-C tournament and usage data. Review them alongside the result.

Live Android preview uses the same four-of-six heuristic with the visible rosters. During a turn, the simulator compares a common set of legal own actions across assumed opposing sets, names an adverse reply, and refines its top plans using a shared follow-up when the available observations match. A forced switch can use that next decision. The current format is M-C. M-D needs verified mechanics and new evaluation.

## Run the live assistant

Requirements: Windows, Python 3.10+ with Tkinter, Node.js 22.18+, Git, GitHub CLI, and Android SDK Platform Tools (`adb` on PATH). The phone needs USB debugging enabled and must authorize this PC. The current recognizer targets the **English landscape layout** observed on the connected phone.

```powershell
npm ci --ignore-scripts --no-audit --no-fund
python tools/setup_simulator.py
python -m pip install -e '.[live]'
python tools/setup_live.py
./tools/run.ps1 serve --connect
```

Open **http://127.0.0.1:8765/**. Click **Suggestions window** to open the desktop companion. It stays above other windows by default; its checkbox disables that behavior. Alternatively:

```powershell
./tools/run.ps1 overlay
```

For the M-D phone client, use the compiled M-D simulator checkout and the frozen audit bundle. This starts the read-only dashboard with its own profile directory.

```powershell
$env:NODE_PATH = (Resolve-Path node_modules).Path
./tools/run.ps1 serve --connect --md-models out/engine/md/audit-v2/validated/models
```

On Windows, run `./tools/restart_live.ps1 -IfNotRunning` to start the M-D dashboard in the background. To launch it at sign-in, press **Win+R**, enter `shell:startup`, and create a shortcut named **Kirlia**. Set its target to the following command, using your checkout’s full path.

```text
powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "C:\path\to\kirlia\tools\restart_live.ps1" -IfNotRunning
```

Open the dashboard at `http://127.0.0.1:8765/`. If the phone is connected later, open Champions and select **Connect phone**. Starting the dashboard leaves ranked matchmaking under the **Start one ranked match** button. To disable launch at sign-in, remove the **Kirlia** shortcut from `shell:startup`.

The connected-phone test recorder is a separate opt-in tool. It archives timestamped OCR, engine outputs, frame identifiers, and operator inputs under `out/live/`. Completed traces use gzip-compressed JSON Lines. Server-selected moves carry censored submission labels.

### Ranked Doubles autoplay

Open the **Ranked Doubles** lobby on the phone and wait for the dashboard to recognize it. Select **Load tested Heatran team** or import the complete sets for the six registered Pokémon. **Start one ranked match** queues a single game. **Stop autoplay** hands control back to you on the phone. If the match has started, recording continues through the result or until you select **Stop recording**. Keep Champions in the foreground using the calibrated English landscape layout.

The controller reads each visible menu before tapping. Unreadable controls, changes to the registered roster, a low move clock, or loss of USB focus can pause the run. A completed game leaves the phone on its result screen. Each session writes `trace.jsonl` while it runs and compresses the text to `trace.jsonl.gz` on completion. The dashboard links to the session log under `out/live/md-ranked-<timestamp>-<id>/`.

The M-D dashboard shows up to three alternatives. Each percentage is the option's share of the displayed scores after softmax at temperature 1. The gap is measured in percentage points. These weights express the engine's preference. Game outcome probabilities would require separate calibration. During move selection, a labeled reference can keep the last evaluated turn visible. Autoplay accepts only the first executable joint plan and holds its commands together across the two slots.

Manual play also opens a session when the reader sees a Ranked Doubles preview. It saves OCR, rankings, frame identifiers, and observed events to the same archive layout. A manual trace records what the screen revealed. The player's taps and any missed events remain unknown.

The same controls are callable from PowerShell while the M-D dashboard is running.

```powershell
./tools/ranked_autoplay.ps1 Status
./tools/ranked_autoplay.ps1 LoadTestedTeam
./tools/ranked_autoplay.ps1 Start
./tools/ranked_autoplay.ps1 Stop
```

Start a Doubles match on the phone. Kirlia reads the six-Pokémon preview, then active nameplates, HP and move menus. It requires `jp.pokemon.pokemonchampions` to be resumed and hold window focus before and after capture. Changing apps, opening the notification shade or disconnecting pauses capture and clears current advice. No touch, button, battle choice or other input is sent to the phone.

ADB screenshot streaming is documented by [Android](https://developer.android.com/tools/adb#screencap). OCR runs locally through Windows' English OCR engine. Preview recognition uses alpha-masked Champions icons from [Smogon's official sprite repository](https://github.com/smogon/sprites/tree/9519e66d5cf998fe4453144cf5119c28113234a2/src/champions), pinned by setup. Pokémon graphics belong to Nintendo / Game Freak / The Pokémon Company. See the upstream attribution. Icon recognition requires the optional NumPy/OpenCV dependencies. Enhanced HUD OCR uses Pillow.

USB sampling targets **4 frames per second**, independently of OCR/planning. A persistent OCR worker processes consecutive message crops in chronological batches. The bounded queue reports actual sampling rate, backlog, drops and message latency. The dashboard polls every 500 ms. Hardware and screen activity determine achieved rate; the target is not a measured phone guarantee.

## What the advice means

* Preview suggestions compare known/current-format moves, offensive stats and support roles to shortlist four and a possible lead pair. They do not establish the opponent's chosen four or hidden sets.
* Live recommendations use the Champions simulator to compare finite paired actions, including confirmed bench switches. The top three plans receive bounded two-turn refinement. Support moves, modeled status/boosts, items/abilities, field effects and possible Mega responses participate. Damage/speed estimates state their assumptions.
* Opponent moves are considered revealed only when an explicit action message is recognized. Activation banners can reveal items or abilities. Mirror matches keep each side's knowledge separate. New matches clear prior opponent knowledge.
* Opposing options use recent M-C tournament sets, September usage frequencies and a separate replay move-choice baseline. Revealed information filters correlated tournament hypotheses. Set frequencies describe sets, not the probability of a move this turn. Unknown sets and Mega forms stay labeled as hypotheses.
* An unreadable numeric enemy HP display can fall back to a **labeled approximation from its health bar**. That estimate is not used to claim a KO.
* The corrections panel accepts a **full Showdown team export** or JSON with species, moves, item, ability, nature and Champions stat points (`evs`, 0–32 per stat, 66 total). Explicit imports persist locally across matches/restarts. JSON can correct major `status` and `boosts`. Use `{"own_team":[]}` to clear an imported team.

Moves are checked against their Pokémon's resolved learnset at import, menu attribution and recommendation. Merged HUD lines are split by slot. Ambiguous owners and incomplete active fields suppress full paired plans. A repeated OCR message cannot repeatedly apply the same boost within a turn. Missing/unreadable information does not become a known fact.

This remains a screen-reading prototype with **partial observations and bounded search**. Short messages, nicknames, status icons, unseen brought Pokémon, some multi-turn effects and committed partner choices can be missed. Damage intervals cover modeled sets, not every possible spread. Small two-turn shortlists and a heuristic evaluation do not establish optimal play or win probability. A forced replacement uses the continuation budget and accounts for entry effects and immediate typing pressure. See [live models](docs/LIVE_MODELS.md) and [tournament research/evaluation](docs/TOURNAMENT_RESEARCH.md).

The tournament set model trained on **20 events / 556 teams**, with six later test events / 176 teams. Player and identical-team overlap is purged. Held-out four-move set recall improves from **67.99% to 75.44%**. These are community tournament sheets, not action labels or proof of tournament playing strength. A patch-screened older-regulation transfer experiment remains undeployed because top-three action coverage regressed.

The first replay model trained on 398 public uploaded games / 8,052 executed moves and tested on 100 separate games / 2,121 moves. Top-1 / top-3 accuracy was **29.94% / 68.03%**, compared with **26.36% / 63.55%** for the set-frequency baseline. It passed the game-cluster confidence check for log-loss improvement. These are ladder uploads, not verified tournament games; action interruption censors labels, and these numbers do not measure live screen-reading or competitive playing strength.

Game frames, OCR diagnostics and the most recent recognized phase frames stay in ignored `out/live/`; they are not uploaded. Both browser and desktop window use only the loopback service. Capture continues while that service runs; Disconnect stops it.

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
