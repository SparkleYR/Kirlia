# Incoming-slot exposure: M-D offline experiment

**Status:** an opt-in experiment, not a change to the ordinary actor, existing survival launcher, or ranked/phone adviser. No weights changed. Targeted tests distinguish two problems: which Pokémon receives a move after a switch, and whether the candidate selector does anything about an avoidable KO. The native simulator itself correctly hit the recipient.

## Directed test

On a **synthetic** turn 2, Incineroar proposes switching to Salamence while its partner Sneasler uses Protect. Opposing Sneasler can use Close Combat into the vacated slot and Mega Froslass can use Blizzard in snow. The prior verifier models the recipient correctly but accepts the candidate because a single unanswered KO is below its *double*-loss gate. This does not establish that the historical archived planner chose the line for that same reason: it used a different search path.

The experimental verifier remembers the actual incoming native Pokémon before choosing either side's command; a subsequent forced replacement must not erase evidence of its faint. It adds coverage for attacks aimed at that slot and spread moves, paired with a damaging partner, and a defensive reply. It checks two deterministic native rolls. It only compares other commands if the entrant actually faints without an equal material trade. An alternative must demonstrably avoid at least one such loss, not introduce a worse sampled material exchange or surrender new enemy speed control, and improve the native board evaluation on both the turn and a matched continuation. A favorable score alone cannot veto a switch. Incomplete checks cannot publish an override.

With the practice four and their standard move lists, both physical slot permutations choose **Primarina + partner Protect** instead of the tested **Salamence + partner Protect**. Primarina survives the named Close Combat/Blizzard line; the opponent's Poison attack is still credible. A test with Gholdengo as an alternate bench also passes; a second native case permits the incoming Salamence to faint while its partner takes an opposing KO. These are counterfactual branch outcomes, **not** evidence that Primarina wins the original match. Neither recommendation uses two allied Protects. The adverse joint command is not assumed to be the opponent's true choice; the benchmark policy does not read the opposing registration.

**Snow input discrepancy.** The observed-state vocabulary uses `snow`; native Showdown mechanics check `snowscape`. In the fixed-seed equal-trade control, previously passing `snow` through unchanged allowed Blizzard to miss the incoming Salamence, while `snowscape` hit and KO'd it. The isolated offline position adapter now translates that alias and preserves the caller's remaining-turn interval. Tests compare the complete serialized native post-turn state for both names, ignoring only wall-clock timestamps. The arena already emits the native name. No shared phone path was modified and this does not prove a weather miss occurred in the historical battle.

## Experiment design and limits

Previous optional survival selector vs the **same selector plus incoming-slot verification**, versus an unchanged frozen public actor. Both used the same 3-second / 480-native-choose budget. Actor/result mapping and independent verifier deadlines remain unchanged. On each of the first six independent events in the pre-existing [progress panel](../tests/fixtures/competitive/md-progress-holdout-v1.json), both occupied both physical seats under seeds 60317 and 61987 (24 games per arm). Each seed paired an identical opponent bring for the two arms, using both registered orders over the two seeds; order and seed effects are therefore confounded. Arm execution order alternated. CPU-affined local runs, on cores 1 and 2, against simulated opponents; the hidden registration was accessible to the harness for hosting games, **never** to the experimental policy. Opponent sets can include reconstructed spreads. These are previously published high-placing registrations, fresh to this selector and disjoint from the recovery panel, not new draws from the entire ladder. Each first attempt had to reach a real terminal result and replay identically in a second native instance. Branch costs, valid-decision latency, fallback and expiry were retained. CPU is process time for both controllers and simulator (including replay), not GPU time.

The experiment covers early 2v2 move requests only; it does not change forced replacement selection, midgame/endgame evaluation, or proposal generation from a third-party planner. The initially identified risk board explicitly **injects** the previous candidate as the anchor; it does not claim the independent public actor would select it on its own.

## Results: 48 completed and independently replayed games

| Controlled side | Prior survival | Plus entry check |
|---|---:|---:|
| Wins / games | 13/24 (54.2%) | 13/24 (54.2%) |
| Generic fallbacks; expired decisions | 0/146; 0/146 | 0/146; 0/146 |
| First recommendation p50 / p95 | 101 / 781 ms | 118 / 549 ms |
| Final recommendation p50 / p95 | 216 / 2,537 ms | 198 / 2,525 ms |
| Native choose calls; process CPU per complete game | 1,801; 11.91 s | 1,957; 12.30 s |
| Mean elapsed seconds per game | 12.27 | 12.59 |
| Completed optional survival checks; verifier hard timeouts | 57; 2 | 59; 0 |
| Decisions differing from frozen actor | 2 | 0 |

Wins by independent roster/event (prior → entry, four per arm): UmbreNews #45 (4th), **4→4**; Tuesday Throwdowns #6 (2nd; includes Froslass/Sneasler), **1→2**; Chaos League Sunday Slam #123 (1st), **1→1**; Neme Weekly M-D #79 (1st), **4→4**; Valkrix Rising #16 (2nd), **1→0**; Pomelo Late Night (3rd), **2→2**. Two of 24 paired outcomes differed, one in each direction, zero opening changes, three different complete transcripts. Paired mean = **0 percentage points**; descriptive roster-block bootstrap 95% interval **−12.5 to +12.5 pp**. The six selected events do not provide a population-level ladder confidence interval.

In four completed entry screens the proposed entrant did not suffer an unanswered KO; **no complete held-out decision was changed by the new entry gate**. Different deadline-sensitive intermediate completions and opponent decisions can still change the trajectories. In one divergent loss the prior verifier completed a turn-3 refinement that the experimental arm did not finish before its soft cut; a prior candidate also failed to finish in another pair with unchanged final outcome. Faster observed p95 is not a demonstrated speed advantage: CPU and choose calls rose. This panel is a weak test of the targeted failure, not evidence of strategic gain or a reason to promote. A subsequent study should freeze the incumbent when the extra test starts and deliberately sample *public, naturally occurring* exposed-switch offers on held-out events; report that enriched set separately from unfiltered win rates.

### Reproduce, offline

Double-click **Watch switch exposure practice.cmd** to run this opt-in experiment without typing. The saved replay labels the switch-entry challenger separately from the earlier survival mode.

With the pinned M-D simulator installed, from the repository root:

```sh
node --test --test-concurrency=1 tests/js/practice-switch-entry.test.cjs tests/js/practice-survival.test.cjs
node tools/practice_switch_watch.cjs 18347
node tools/recovery_watch.cjs replay
python tools/practice_switch_report.py docs/evidence/md-offline-switch-entry-v1.jsonl.gz
```

The separate opt-in watch route completed seed 18347 in five turns, with 5/5 computed decisions, no fallback/expiry, and a verified replay. To regenerate all first attempts in fresh files, run the two commands below on separate reserved cores (on Linux prefix with `taskset -c 1` and `taskset -c 2` respectively; original environment Node v24.24.0). Each supplied output file must not exist:

```sh
node tools/practice_switch_trial.cjs odd-fresh.jsonl progress-1 progress-3 progress-5
node tools/practice_switch_trial.cjs even-fresh.jsonl progress-2 progress-4 progress-6
python tools/practice_switch_report.py odd-fresh.jsonl even-fresh.jsonl
```

The recorded study isolates the switch selector relative to the pre-existing optional survival policy; it did not simultaneously change the controller to forbid two Protects. Directions/timings should not be treated as cross-hardware promises. Evidence includes only results from locally simulated public registrations, not player capture data.
