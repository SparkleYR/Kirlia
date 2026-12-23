# A learned M-D outcome evaluator for offline research

A stronger win-probability head can predict the winner of these new synthetic games more accurately. **That is not the same as selecting a better move.** The original actor, play defaults, phone features and postgame reviewer remain untouched. Do not distil this teacher's action labels into the actor.

## What changed, and what was sealed

The first pilot's 45 general board features were augmented by 26 player-vs-opponent and active-vs-bench features. They approximate physical/special damage in both directions, STAB, ability/item/terrain/field changes, priority blocking, speed uncertainty, whether an attack can execute before a likely KO, double targeting, reserve coverage and the loss of the side's last strong matchup. The student receives its own known four, including own stats and PP, and the spectator transcript prefix. Where an opposing moveset is incomplete, a low-power *hypothetical* same-type attack is a threat prior, not an asserted move; no hidden enemy member, true opposing build or future order/RNG is passed in. The teacher can use both full selected fours. Both train *directly on terminal native outcomes*, not each other's choices. A known information advantage does not make a teacher optimal.

The [pre-outcome protocol](../research/value_v2/expansion/CONTRACT.md) was committed before any extension labels/scores were inspected. 96 new independent roster pairs × 24 fresh seeds: **2,304 first-attempt games**, all completed and independently replayed with matching spectator transcripts. 1,536 train / 288 calibration / 480 evaluation; no overlapping registrations, possible four-species selections, game seeds, or games. The 16 separate preservation pairs are excluded from all fitting/calibration/evaluator scoring. Across both the 60-pair pilot and 112 new pairs, each roster has 15 possible four-species subsets and none recur. Species and individual build templates naturally recur. All registrations are *synthetic recombinations* from a fixed development pool of 42 species, not independent esports registrations or a random ladder sample.

14,876 ordinary pre-action boards / 29,752 seat-states. Zero draws, censored games or student abstentions. Three rejected proposal commands in the generator used recorded legal native defaults (not missing evaluator outputs); all three games completed and replayed. Training continuations use a mixture of shipped frozen proposal actor and heuristic, with common randomized legal brings and mixed seats. Neither optimal controllers nor the deployed full planner generated these labels. The actual native selected-four battle is held separately from a scratch copy for scoring/choice preparation with independent RNG. No passive record ingestion or live recommendation endpoint exists in this research tool.

## Probability prediction: 20 unseen pairs (480 games)

Training and calibration are group-disjoint. Same .025 standardized ridge and nonnegative calibration-slope method as the pilot. Reporting weights balance pairs, games, information seats and then turns. Brier / log loss; lower is better. Models compared on *identical positions* within each column.

| Evaluator | All turns (5,822 held seat-positions) | T2+ (4,862 common held seat-positions) |
|---|---:|---:|
| Expanded privileged head | .13581 / .41363 | .11436 / .35753 |
| Expanded public head | .14981 / .44591 | .12775 / .38950 |
| Frozen original pilot privileged | .15441 / .46198 | .13462 / .41191 |
| Frozen original pilot public | .16344 / .48337 | .14214 / .43106 |
| Existing native heuristic, calibrated | .16290 / .48421 | .14200 / .43305 |
| Shipped public outcome evaluator | no T1 output | .13563 / .41023 |
| Shipped public evaluator, recalibrated | no T1 output | .13551 / .40935 |
| Simple calibrated public material | .1685 / .4993 | .1475 / .4489 |
| Policy-matchup identity prior | .2486 / .6903 | .2486 / .6903 |
| Constant 0.5 | .25000 / .69315 | .25000 / .69315 |

4,000 paired bootstrap draws of entire evaluation roster pairs. All turns: teacher vs native Brier −.02709 [−.03597, −.01912]. On T2+ public student vs shipped public Brier −.00788 [−.01458, −.00114] and log loss −.02073 [−.03733, −.00370]; against recalibrated shipped Brier −.00776 [−.01455, −.00093]. Descriptive 95% intervals under this sampling plan, not external tournament guarantees. Five-bin absolute calibration gap on all turns was .00583 teacher, .01173 public, and .00548 calibrated native. T1 was substantially harder: .22406 / .23808 Brier teacher/public, versus T4+ .07550 / .08568. Probabilities map to outcome under these future policies, not guaranteed optimal play.

**What caused the gain?** An extra, explicitly exploratory same-data ablation re-fit the original 45-feature architecture under the same larger train/calibration split. Its Brier was .15062 privileged, .15827 public. The new 26 features' paired incremental differences were −.01481 [−.02047,−.00898] and −.00846 [−.01334,−.00362]. More data alone doesn't explain this test-panel difference. There is still only one frozen synthetic distribution, and the two experiments share species/build sources.

## Critical preservation decision check

An ordinary decision board qualified if it was turn 2+, both own slots were occupied, each side had ≥2 survivors, the material difference was ≤1 Pokémon, and an active own Pokémon had 1–40% HP. Freeze the first qualifying board from ≤3 deterministic discovery seeds *without looking at its result*. 30/32 board-seat attempts qualified across all 16 new pairs; 2 had no qualifying board, not a timeout. Six legal own actions, stratified by the endangered actor's ordinary attack, priority, guard and switch when possible; three opponent replies; two planning RNG samples per cell. All selectors saw the identical 1,080 native child cells and same forced replacements. A nonterminal leaf uses its estimator, not a short-horizon heuristic label. Six further independent held RNG/policy continuations per candidate compare actual outcomes, with the opposing command fixed per board-seed. All 1,080 different candidate/held continuations reached a native terminal and replayed with matching public transcript. 17/30 boards had at least two wins out of six separating some legal roots, an empirical sensitivity diagnostic, not proof of true best action.

| Privileged selector, same budget | Winners / 180 matched continuations | Endangered actor: guard / switch / attack / priority / other |
|---|---:|---|
| Calibrated native heuristic | 97 (53.89%) | 15 / 2 / 11 / 1 / 1 |
| First pilot learned value | 95 (52.78%) | 9 / 5 / 14 / 1 / 1 |
| Expanded learned value | 93 (51.67%) | 7 / 6 / 14 / 1 / 2 |

The expanded model changed 15/30 actions vs native. On matched continuations 9 outcomes improved, 13 worsened, 158 were unchanged. Pooled difference −2.22 percentage points; equal-roster-pair difference **−2.60 pp**, 95% [−7.29, +1.56]. This is *not* a proven loss of strength either, but it clearly fails the gate to claim improvement or distil best-move labels. Shared-grid prep + computation of all three scores: median 0.767s / p95 1.312s / max 1.652s; no generic action fallback on the 30 eligible cases. The test uses fixed work; these are not three separately enforced whole-planner deadline or fallback rates.

* When a 31%-HP Arcanine attacked with Flare Blitz alongside Eruption (group 107, seat 1, turn 2), the native-selected line won 5/6 held continuations. Switching Arcanine while keeping Eruption won 2/6. Preserving the piece did not preserve the game.
* In group 98, seat 1, turn 3, protecting a 19%-HP Mega Tatsugiri and retargeting its partner's Hurricane won 2/6, compared with 0/6 for Draco Meteor + Hurricane into the original target. This is an opportunity, not a proved winning move.

These examples show why a stronger passive board score is not sufficient. One-step choices are interventions in a simultaneous-action game; a terminal-labeled state model can be well calibrated at frequently visited boards but confidently mis-rank lookahead successors the data policy rarely visits. Six candidates and three bounded replies are themselves imperfect coverage. Next compare the *same candidate* and its closest plausible alternative under held replies, rather than teaching a blanket attack/Protect/preserve rule.

## Costs, reproduction and next gate

Node v24.24.0, NumPy 2.3.5, pinned Champions simulator revision 362d3972f02ecc7a1cf69de7d4415e37754202df, source base main 4988660a70ea60b416a34816a17a4d69d385ec79. Three single-core generation shards took 145–163s wall individually (approximately 449 CPU seconds total incl system); simultaneous total wall approximately 163s. Fit/calibration/report took 6.05s wall. An additional 1,536 fully replayed games (the exact same prescribed seeds) run on separate cores produced byte-identical full journal rows in every case; they are not counted again as data or independent evidence. The independent replay stream in the main 2,304 already checks every command, result and public transcript.

Warm CPU payload microbench on four fixed training fixtures, 416 calls per method: teacher feature encoding + score p50/p95 .481/5.674 ms, public prefix reduction + own conversion + feature encoding + score 1.044/5.929 ms, linear head on encoded input .0116/.0357 ms. Excludes simulator construction, public transcript extraction, device I/O, candidate expansion, deadlines and real recommendation latency. This is CPU-only code with no claimed speed measurement on an RTX 3050 or user's PC. Full trial timing remains host-dependent.

From the Kirlia root, after installing the pinned native M-D simulator and NumPy (fresh output folder):

    python research/value_v2/expansion/run.py --output out/value-v2-expanded --workers 3
    node --test research/value_v2/test.cjs research/value_v2/expansion/test.cjs
    python -m unittest discover -s research/value_v2 -p test_fit.py
    node research/value_v2/expansion/inspect.cjs research/value_v2/expansion/checkpoints out/value-v2-expanded/manifest.json

All commands are offline and work from PowerShell or a POSIX shell with the dependencies available. The full runner writes the split manifest, all simulated actions/public transcripts/labels, frozen models, predictive audit and preservation fixture outcomes. To reproduce the supplementary same-data ablation, pass the generated part files as separate arguments to research/value_v2/expansion/ablate.py --manifest out/value-v2-expanded/manifest.json. The primary release artifact also contains the completed evidence, cluster intervals and holdout leaf tape so rerunning isn't required. No personal matches, elite sealed rosters or trained actor weights are distributed.

**Next:** use the optional head only as a development challenger. Gate deployment on independent complete competitive *games*, not a better probability score, an optimistically selected best root among six, or improvement at one opening. Compare identical portfolios, response coverage, both seats, CPU/deadlines, native calls and fallback behavior on truly unseen stronger M-D policies before considering public-student action ranking or oracle-to-student distillation. Study loss attribution: root pruning, response omission, leaf misvaluation, and public/private information gaps can still fail separately. The approximate damage proxies do not replace native mechanics for exact move resolution. The weights reflect these continuation policies, not a universal win probability.
