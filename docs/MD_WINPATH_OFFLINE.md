# Offline endgame decision study: terminal outcomes vs the actor

**Research only.** This experiment does not change the default offline practice bot, the legal action menu, the phone/capture planner, the simulator rules or any weights. It tests an outcome evaluator, not the separate one-simultaneous-Protect recommendation policy. Neither the exact losing battle nor its hidden opponent sheet is reconstructed.

## The change

The existing public actor returns a legal command first. With all four brought species accounted for on both sides and at most five survivors (no more than three per side), a separate verifier reconstructs a single hypothetical position from the actor's own sheet and public battle observations. It preserves the current battle's native state, including previous Protect attempts; it does not add a Protect penalty or reward. It never reads the actual opposing player's unrevealed set, choices or RNG.

On small menus the verifier enumerates all direct legal roots; on larger ones the actor, independently ranked attacks and a bench option supply up to four distinct roots. In one exploratory roll-out it looks for an improvement over the accepted actor command. The first qualifying challenger must then beat the actor in at least two of three additional, paired, fixed policy/seed lanes without a loss in any. A tie is half, a win is one, and an unfinished line is **not scored**. A positive HP score or a longer time spent losing never qualifies. The prior actor answer survives missing/unsupported state, timeout, stale revision, ambiguous mapping and incomplete confirmation. There is one shared 480-native-command ceiling and a 3,000 ms outer deadline. The verifier reserves the last 300 ms rather than delaying the actor to that deadline.

## Decision-sensitive diagnostics

Four out-of-sample frozen-policy continuations for each of 14 synthetic board/role cases gave **31/56 for each arm, with zero changes from the actual actor**. These are seven boards viewed from opposite sides; they are not fourteen independent rosters. None of these completed continuations were censored. Cases included a last attacker dying to residual damage, a fresh Fake Out threat opposite a near-fainted attacker, a bench counter, speed-control expiry, short PP and 2v1 play. The first two boards are synthetic; the others are retained earlier mechanics fixtures. The held-out continuations use an actor-based policy different from the verifier's heuristic/aggressive/defensive lookahead.

An independent, post-hoc list of up to eight additional candidate commands per board revealed a more specific failure. Only **4/14** board/roles showed a terminal outcome difference among the initial nominees on a matched seed. **11/14** showed one in the broader probe; **5/14** offered an omitted candidate with a strictly better observed four-seed record than the actor. This is not an oracle, an exhaustive ranking, a prospective third policy, or a guarantee in an unseen game.

* On the illustrative 12%-HP Rillaboom vs 8%-HP Mega Froslass board, High Horsepower into opposing Sneasler alongside Dire Claw into Froslass lost **all four continuations**. The nominated slate excluded Grassy Glide into Froslass with allied Sneasler protecting, which won **4/4** against those same continuation policies and random seeds. Fresh Fake Out was available. This is not a replay of the user's battle or a guaranteed line against a human.
* The preservation position also hid meaningful alternatives; testing the opposite role uncovered a 4/4 candidate when the actor and nominated alternatives lost all four. In several larger menus the nominally distinct rankers returned the same action.
* In the one-HP, poisoned lone-Sneasler control, forcing the artificial comparison anchor to Protect lost all three confirmation lanes; Close Combat won all three. **The real actor already chose Close Combat.** The mechanism test is not evidence of an actor improvement.

The next intervention worth testing is action nomination: retain distinct target/priority, switch and resource-preservation branches before terminal comparison; report newly covered choices and actual first-attempt outcomes. Adding simulation depth to the same narrow menu cannot recover an omitted command. The expanded probe was inspected after the fact and its outcomes cannot select and validate a new policy at once.

## Tournament protocol and limits

Six independently registered teams from six organizer events, using the frozen public recovery panel's first six placing-based registrations; checked roster SHA-256 `b1ed1bdafd02eb54a758ffa2e593bd8ed8260af46bd5299a3c32f065f650cd40`. These are reused registrations with fresh seeds, not a new random meta or top-ladder sample. Source registrations, places, entrant counts, public sheets and imputation notes are in [the manifest](../tests/fixtures/competitive/md-recovery-panel-v1.json). Seeds 61417 and 61949, roles P1/P2, normal opponent preview and alternative opposing bring 1256 respectively; both arms get identical match conditions and the same frozen actor opponent. Fresh native replay of every pair of submitted commands must reproduce the final winner and public transcript hash. Generic fallback decisions are included in the score. Warmed worker startup is outside per-decision latency but inside per-game CPU totals. One CPU was shared with another task during part of the third roster, affecting time-based conclusions; do not discard or replace those attempts. This is not phone latency or player-tested coaching.

## Reproduce

From the regular repo with its pinned M-D Showdown runtime already built, start an empty output directory. The trial will not overwrite existing samples. For each ID 1 through 6, run (e.g. substitute `1` for `N`):

```text
node --test tests/js/practice-winpath.test.cjs
node tools/practice_winpath_trial.cjs recovery-top-N out/winpath/N.jsonl
python tools/practice_winpath_report.py out/winpath
node tools/practice_winpath_positions.cjs > out/winpath/positions.ndjson
node tools/practice_winpath_coverage.cjs out/winpath/positions.ndjson > out/winpath/coverage.ndjson
```

Timing is host/load dependent. Use separate reserved cores for parallel shards or run sequentially. Archived records include hashed terminal replays and full per-decision outcomes, not just passing tests.

## Six-roster first-attempt results (before separate broader-nomination replication)

All 48 matches finished and replay-verified. Actor **13/24**, terminal challenger **12/24**. Terminal verification changed **zero** actual actor actions. Three transcript hashes and one final winner differed; the discordant pair was the third, Tailwind roster, where both sides of the baseline game fell back on all five moves while neither side did in its paired challenger game. This is clock/availability confounding, not a terminal-search decision changing the winner.

| Team (registration order in manifest) | Actor / 4 | Challenger / 4 |
| --- | ---: | ---: |
| 1. Snow, priority, setup (1st) | 2 | 2 |
| 2. Trick Room, priority (4th) | 0 | 0 |
| 3. Tailwind, setup, defense (5th) | 3 | 2 |
| 4. Screens (3rd) | 2 | 2 |
| 5. Snow, priority, setup (1st) | 2 | 2 |
| 6. Snow, setup (3rd) | 4 | 4 |

Per focus side: generic fallbacks and outer deadline expiries **5/132 vs 3/129**; p50/p95 to first usable actor choice **129/776 vs 118/773 ms**, p50/p95 final **134/1,433 vs 191/1,873 ms**. Observed native calls **254 vs 460**; process CPU **194 vs 252 s** (both controllers and battle harness included). One auxiliary verifier timed out; 31 completed, with 20 actor wins on the discovery lane, six without a better discovered move and five without a competing nominee. Two fixed seeds with both seating orders are not independent roster replicates. Exact empirical six-roster bootstrap of paired average score differences: **−4.17 percentage points**, percentile 95% **[−12.5, 0]**. Six selected registrations cannot establish a population-level advantage; do not promote this challenger.

## Independently frozen broader nomination

The second research-only version changes the nominee list, **not** the actor, the terminal outcome evaluator, confirmation requirements, reply styles, ceilings or default. Small menus retain up to eight direct legal commands; larger ones preserve an offensive priority branch with two different partner commands, a bench response, and underrepresented moves/targets. There is no new Protect penalty, move veto or reward. This is intentionally blind to the hidden actual opposing action; maximally different commands can also waste slots on unhelpful ally-directed attacks. This remains an approximation, not exhaustive optimization.

On the **reused diagnostic boards**, 10/14 roles now expose a terminal difference among nominees (previously 4/14). The broad challenger changed just one action: with one Trick Room turn left, Garchomp still attacked but Rillaboom chose Grassy Glide rather than High Horsepower, raising that case from **1/4 to 4/4** against the held-out continuation policy. Overall **34/56 vs actor 31/56**, not an independent validation set and not evidence of general improvement.

The broader nomination actually retains the previously missing Grassy Glide + allied Protect plan against Froslass. It does **not** select it: in the discovery lane enemy Sneasler used Fake Out on Rillaboom, KOing it before Glide. In the separate frozen continuation at seed 41479 the opponent used Fake Out on the protecting ally instead and Glide finished Froslass. The four wins for that branch under the latter policy should not be sold as a human-proof winning line. Nomination and opponent joint targeting are two distinct bottlenecks.

**Fresh evaluation for the second policy:** Four registrations disjoint from the first six (rain, Trick Room, sand, Commander), from three events rather than four independent tournaments. Two different seeds (62047, 63029), both seats, standard/alternative bring, identical public actor opponent, 3 s/480 native cap. Challenger code and roster/seeds were frozen before any replication game. Both panels reuse historical M-D registrations; neither contains four new ladder-wide samples.

To reproduce in a new empty directory, repeat for each suffix `rain`, `trickroom`, `sand`, `commander`:
```text
node tools/practice_winpath_replication.cjs recovery-SUFFIX out/winpath-broader/SUFFIX.jsonl
python tools/practice_winpath_report.py out/winpath-broader --broader
node tools/practice_winpath_positions.cjs --broader > out/winpath-broader/positions.ndjson
```

**Fresh replication result: 8/16 vs 8/16, all 16 paired full transcripts identical.** No fallback or expired focus decision in either arm (0/94 each). Roster-level results per arm: rain 0/4, Trick Room 2/4, sand 4/4, Commander 2/4. Actor first/final p50/p95 **100/452 ms** and **100/453 ms**; broader challenger **109/631 ms** and **178/1,076 ms**. Observed native calls **188 vs 554**, whole-game process CPU **77 vs 116 s**. Of 30 verifier dispatches, 29 completed a comparison: 20 actor wins on discovery, eight without a discovery gain, and one insufficient confirmation. One additional verifier reached its private budget and kept the actor. All 32 matches completed and replay-verified. The empirical paired difference is zero in each of four rosters, making the roster bootstrap degenerate, **not** proof of equivalence. Even an idealized independent four-roster sample with zero differences has a one-sided 95% upper bound of 52.7% on the chance a new roster differs; these teams are selected and two share an event.

**Decision: leave both research challengers off.** Wider nomination fixes a demonstrable coverage hole, not general gamesense. It improved a single reused controlled position but produced no new battle decisions at a higher computational cost in the separate tournament test. The dangerous priority branch illustrates why an opponent's alternative joint reply, not simply broader search or a ban on consecutive Protect, matters.

Machine-readable evidence: [first 48 games + diagnostics](evidence/practice-winpath-v1.json.gz); [independent 32-game replication + diagnostic follow-up](evidence/practice-winpath-broader-v1.json.gz). Node 24.24.0; pinned native revision `362d3972f02ecc7a1cf69de7d4415e37754202df`. No live/phone benchmark or coaching quality claim.
