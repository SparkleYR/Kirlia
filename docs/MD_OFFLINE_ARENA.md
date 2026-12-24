# Play an offline M-D doubles battle

From your Kirlia checkout on Windows, if the pinned M-D simulator is already installed:

```powershell
npm.cmd run practice
```

This is an actual four-of-six battle in a **new local simulator instance**. You play as Trainer, Kirlia plays the other seat. The CLI never asks for a screenshot or a live battle state, connects to a game or gives recommendations for external play. Default play needs neither neural weights nor a database. Closing the program has no effect on any other game.

**First-time installation only:** install Git, GitHub CLI, Python 3.12 and Node 24 with npm. In the repository directory run `python tools/setup_simulator.py --regulation M-D` to fetch and compile the pinned Showdown revision. Setup needs internet; matches afterwards do not. A revision mismatch at startup is an error, not a switch to M-C. On macOS/Linux use `npm run practice`. Direct invocation `node tools/offline_arena.cjs` is equivalent. Use a checkout, not a wheel missing the simulator resources.

## Watch and replay without entering commands

On Windows, double-click **Watch and save offline practice.cmd** in the checkout. It plays both seats automatically, selects a fresh seed, draws one of six public high-placing tournament registrations and saves the native match under `out/watched-practice/`. Trainer uses the shipped frozen actor; the opposing seat uses the public rule policy. Double-click **Replay last offline practice.cmd** to replay the most recent watch match and verify its public transcript. These files launch Node directly, do not press keys in another application and do not overwrite an existing match. An interrupted run is not automatically retried. For a repeatable watch draw, an optional `KIRLIA_PRACTICE_SEED` from 0 to 65535 replaces the random seed. A saved transcript, rather than repeating a timed search, is the way to reproduce completed decisions exactly.

On macOS/Linux the same two operations are `node tools/recovery_watch.cjs watch` and `node tools/recovery_watch.cjs replay`. A saved replay is not camera footage or a phone recording; it contains both local seats' commands and the complete team. Keep it private unless you want to share that information.

The optional **Watch early survival practice.cmd** is an experiment, not the recommended default. It plays a local match with actor-first hazard verification; see the [paired results and failure cases](MD_OFFLINE_SURVIVAL.md). The ordinary Watch launcher still uses the unchanged frozen actor.

## Play

1. The default team is Kirlia's six (Salamence, Incineroar, Rillaboom, Heatran, Primarina, Sneasler). The opponent's six **species**, not hidden moves, items or exact HP, appear at preview. Enter four distinct numbers such as `3614`: the first two are your leads and the remaining two are your reserves. Use `--team` to supply your own six in Showdown text or a JSON array; the native M-D validator checks it. There is no in-app team editor.
2. The field uses slots **p1a/p1b** (your left/right) and **p2a/p2b** (foe). For each slot enter the numbered legal move and target, Mega variant or switch. Some native moves can target allies: check the label. Options for slot B respect your choice for slot A (no two Megas or duplicate switch). Type `back` before confirming B to choose again. Single mandatory actions are filled automatically.
3. Native rules resolve speed, priority, weather, terrain, Mega Evolution, recoil, accuracy, faints, replacement or pivot prompts. A forced-switch screen lets you choose the replacement whenever more than one is legal. The bot commits its action without seeing yours. Enter `quit` or end input at a prompt to stop; leaving early is not scored as a win or loss.
4. The postgame report gives the actual result from your seat, actual opening, final turn, turn-by-turn faint recap, faints per team and replacement-request count. It is not an independent rating of how well you played. Public battle events are printed during play; your own move menus include PP. Maintenance of the simulator is local, not a validation of retail device behavior.

```powershell
# List the bundled synthetic, public-rated and tournament opponents, then choose one.
npm.cmd run practice -- --list
npm.cmd run practice -- --team .\my-six.txt --opponent trick-room-1 --seed 223

# Reproducible default bot-vs-bot play. Use a new filename in an existing folder.
npm.cmd run practice -- --self-play --opponent trick-room-1 --seed 223 --save .\practice-223.json
npm.cmd run practice -- --replay .\practice-223.json
```

**Practice against the rated sample:** run `node tools/random_ladder_panel_v3.cjs` once, then `npm.cmd run practice -- --opponent rated-1` (also `rated-2` to `rated-4`). This rebuilds the sealed panel locally from bundled inputs. Matches and replays reject a changed panel or missing file; they never fetch a substitute. These four use [public rated sixes with assumed builds](MD_RANDOM_PANEL_V3.md), not private verified full team sheets or simulations of the human players themselves.

**What gets saved:** only `--save FILE` writes a match. It uses a new file, never overwrites an existing one and never uploads it. The replay includes **your complete six, including custom team details**, the opposing preset ID, actual commands for both simulators' seats and the result. Treat it as private unless you want to share your sheet. The replay checks the pinned revision and preset, recomputes legality on every request and validates a fingerprint of the resulting timestamp-free public transcript. Replay never needs weights; it applies recorded inputs without rerunning a timed controller. Wall-clock search means a new experimental game with the same seed may choose differently.

## Opponent policies

The default bot uses Kirlia's shipped stock preview, then a **deterministic public-rule move policy**, not the learned actor or the full adviser. It considers attack type, visible matchups, priority, HP and legal switches; it is intentionally simple, especially with support moves and long-term positioning. Both self-play sides use it by default. It reads the opposing side's public protocol, not its selected four, hidden item, move list or current choice. The native engine necessarily owns both full registrations to resolve mechanics.

### Frozen actor and optional verification

`--actor` scores legal paired moves with the **shipped** frozen move actor on a single fast reconstruction. Inputs are your controlled side and the public log/preview, not the opposing native Side or its submitted commands. A known public-rule backup can keep the game playable when the actor misses. The postgame distinguishes computed choices from backups. A legal fallback is not a timely actor answer.

```powershell
# Voluntary human practice against the local actor.
npm.cmd run practice -- --actor --opponent recovery-top-1 --seed 475

# Fully automatic, actual Trainer-role actor vs a different tournament opening.
npm.cmd run practice -- --self-play --actor --bot-side trainer --opponent recovery-top-1 --opponent-bring 1256 --seed 475

# Experimental only: the actor first, then optional matched verification.
npm.cmd run practice -- --self-play --actor-first --bot-side trainer --opponent recovery-rain --seed 473 --models out/engine/md/audit-v2/validated/models --database out/champions-md.db
```

Replace the preset with one returned by `--list`. Four distinct digits in `--opponent-bring` fix the local opponent's leads (first two) and reserves for reproducible comparisons. An explicit `--bot-side` is supported only with self-play and actor modes. Without it the modeled seat is the opponent. Public rights to any roster do not establish that its human registrant plays like the simulated opponent.

The optional verifier requires the exact existing M-D forecast bundle and matching catalog; it never downloads private weights. Install the Python package first and, if needed, rebuild the catalog with `python -m kirlia build-data --regulation M-D --output out/champions-md.db`. Set `PYTHON` to the corresponding interpreter when necessary. Startup verifies both worker readiness and the forecast model separately from move timing. Both paths use a **3-second decision budget and one shared ceiling of 480 native choices**. The optional path retains its timely seed unless legal alternatives are compared in complete reply grids before cutoff. Bounded replies and shallow trajectories can still make a poorer decision; no preview, priority or endgame challenger is enabled by this flag. Local hardware affects timing.

To play against the existing experimental lean tactical search locally, explicitly supply an already installed, matching M-D database and verified model directory. Set `PYTHON` if the correct Python interpreter is not on your path (for example an existing Kirlia virtual environment).

```powershell
npm.cmd run practice -- --lean --models out/engine/md/audit-v2/validated/models --database out/champions-md.db --opponent rain-1 --seed 223
```

This switches **only the local opposing seat's move decisions** to the practice adapter's public observations, sampled worlds, five-second acceptance window and 8,192 native-choice ceiling. Preview stays stock; forced replacements use the local rule policy. The postgame reports how many move decisions had a computed answer versus a legal fallback. Missing assets or a mismatched bundle stop startup; there is no silent substitution. No new priority or preview challenger or retrained model is promoted to default. For controlled comparisons see [M-D tournament evidence](MD_ELITE_PRACTICE.md).

## Which research made it into the playable mode?

Stock preview remains the bot's preview policy. The new [held-out preview test](MD_PREVIEW_V3.md) improved coverage of uncertain sets but not complete-game wins. The [priority-allocation study](MD_PRIORITY_V3.md) is a research tool, not a rule forcing Grassy Glide. The [action-actor ablation](MD_RANDOM_ABLATION.md) compares action intelligence separately from opponent forecasting, and the [rated roster manifest](MD_RANDOM_PANEL_V3.md) explains what the sample can establish. None of the studies trains new weights, changes the phone advisor or claims that the independent default rule bot plays at a ladder player's skill level.

Historical ac260b1 baseline verification (for the new edition see [release evidence](MD_RECOVERY_RELEASE.md)): 420 Python tests (zero failures/errors, 15 named optional skips), 233 JS tests (225 passes, 8 preexisting explicit TODOs, zero failures), CTest 1/1. Acceptance tests included a full human-command match with forced replacements, quit, input rejection, offline isolation, deterministic self-play and replay verification; a separate rated-3 run finished in three turns with two replacement requests and reproduced the transcript. Hosted cross-platform CI is separate from this local verification.

**Automated practice preference:** Each side's automated turn may explicitly select at most one personal Protect-family move (Protect, Detect or a personal shield equivalent). This does not ban using Protect again next turn, change its native odds, or exclude Wide Guard, Quick Guard or Endure. Manual commands, opponent hypotheses and saved replays retain native legality. If a legacy bot proposes two personal guards, the arena chooses from the compliant native menu instead. If every native choice requires two, it reports the conflict and submits nothing. Saved matches distinguish the bot's own telemetry from arena enforcement: `practice_constraints.single_protect` records the override count and the proposed and submitted native commands, seat, turn and zero-based request index (`revision`). A policy replacement is not a deadline miss. The saved `steps` remain the actual commands used by replay.
