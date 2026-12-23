# Play an offline M-D doubles battle

From your Kirlia checkout on Windows, if the pinned M-D simulator is already installed:

```powershell
npm.cmd run practice
```

This is an actual four-of-six battle in a **new local simulator instance**. You play as Trainer, Kirlia plays the other seat. The CLI never asks for a screenshot or a live battle state, connects to a game or gives recommendations for external play. Default play needs neither neural weights nor a database. Closing the program has no effect on any other game.

**First-time installation only:** install Git, GitHub CLI, Python 3.12 and Node 24 with npm. In the repository directory run `python tools/setup_simulator.py --regulation M-D` to fetch and compile the pinned Showdown revision. Setup needs internet; matches afterwards do not. A revision mismatch at startup is an error, not a switch to M-C. On macOS/Linux use `npm run practice`. Direct invocation `node tools/offline_arena.cjs` is equivalent. Use a checkout, not a wheel missing the simulator resources.

## Play

1. The default team is Kirlia's six (Salamence, Incineroar, Rillaboom, Heatran, Primarina, Sneasler). The opponent's six **species**, not hidden moves, items or exact HP, appear at preview. Enter four distinct numbers such as `3614`: the first two are your leads and the remaining two are your reserves. Use `--team` to supply your own six in Showdown text or a JSON array; the native M-D validator checks it. There is no in-app team editor.
2. The field uses slots **p1a/p1b** (your left/right) and **p2a/p2b** (foe). For each slot enter the numbered legal move and target, Mega variant or switch. Some native moves can target allies: check the label. Options for slot B respect your choice for slot A (no two Megas or duplicate switch). Type `back` before confirming B to choose again. Single mandatory actions are filled automatically.
3. Native rules resolve speed, priority, weather, terrain, Mega Evolution, recoil, accuracy, faints, replacement or pivot prompts. A forced-switch screen lets you choose the replacement whenever more than one is legal. The bot commits its action without seeing yours. Enter `quit` or end input at a prompt to stop; leaving early is not scored as a win or loss.
4. The postgame report gives the actual result from your seat, actual opening, final turn, turn-by-turn faint recap, faints per team and replacement-request count. It is not an independent rating of how well you played. Public battle events are printed during play; your own move menus include PP. Maintenance of the simulator is local, not a validation of retail device behavior.

```powershell
# List the bundled synthetic opponents, then choose one.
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

To play against the existing experimental lean tactical search locally, explicitly supply an already installed, matching M-D database and verified model directory. Set `PYTHON` if the correct Python interpreter is not on your path (for example an existing Kirlia virtual environment).

```powershell
npm.cmd run practice -- --lean --models out/engine/md/audit-v2/validated/models --database out/champions-md.db --opponent rain-1 --seed 223
```

This switches **only the local opposing seat's move decisions** to the practice adapter's public observations, sampled worlds, five-second acceptance window and 8,192 native-choice ceiling. Preview stays stock; forced replacements use the local rule policy. The postgame reports how many move decisions had a computed answer versus a legal fallback. Missing assets or a mismatched bundle stop startup; there is no silent substitution. No new priority or preview challenger or retrained model is promoted to default. For controlled comparisons see [M-D tournament evidence](MD_ELITE_PRACTICE.md).

## Which research made it into the playable mode?

Stock preview remains the bot's preview policy. The new [held-out preview test](MD_PREVIEW_V3.md) improved coverage of uncertain sets but not complete-game wins. The [priority-allocation study](MD_PRIORITY_V3.md) is a research tool, not a rule forcing Grassy Glide. The [action-actor ablation](MD_RANDOM_ABLATION.md) compares action intelligence separately from opponent forecasting, and the [rated roster manifest](MD_RANDOM_PANEL_V3.md) explains what the sample can establish. None of the studies trains new weights, changes the phone advisor or claims that the independent default rule bot plays at a ladder player's skill level.

Local validation on Linux (Python 3.12.16; Node 24.24.0): 420 Python tests (zero failures/errors, 15 named optional skips), 233 JS tests (225 passes, 8 preexisting explicit TODOs, zero failures), CTest 1/1. Acceptance tests included a full human-command match with forced replacements, quit, input rejection, offline isolation, deterministic self-play and replay verification; a separate rated-3 run finished in three turns with two replacement requests and reproduced the transcript. Hosted cross-platform CI is separate from this local verification.
