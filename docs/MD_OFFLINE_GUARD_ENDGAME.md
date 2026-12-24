# Two Protects can be the winning play

The local simulated arena now accepts a legal double Protect from either team. A simultaneous first Protect from each partner is not the same as one Pokémon repeating it. A repeat after a successful Protect stays legal, with a native 1/3 success chance on the first repeat. Removing a valid command is a correctness fix; it does not prove the actor will choose it well.

**Opt-in:** double-click **Watch guard endgame practice.cmd**. It runs a native local battle without typing and saves it for **Replay last offline practice.cmd**. The regular simulated watch remains the frozen public actor. This is not an update to the connected Android advisor.

## What the experiment changes

When both fours are known and the public endgame is small, retain the warmed actor first. Investigate an actor guard or an exactly expiring opposing Tailwind/Trick Room. Do not rely on an ambiguous expiry such as [1,4]. Compare the anchored choice with a legal double guard, damaging action and mixed pair when applicable. Use native wins, losses and ties in completed continuations, not a reward for stalling or a fixed penalty on Protect. An ordinary attack without such a clock bypasses the verifier.

For consecutive guard choices, a single simulated failure is uninformative. Use eight fixed discovery lanes, then eight disjoint confirmation lanes; compare both actions using common native seeds and continuation policies. Require no worse confirmation outcome and at least two strict improvements. With no repeat at stake, keep the existing cheaper discovery/confirmation race. An unresolved or expired grid cannot replace the earlier actor recommendation. Maximum budget: 3 seconds and 480 native choose calls, **not** three extra seconds. Only one reconstructed world is tested. The search is not exhaustive.

## Did decisions get better?

**Controlled mechanism:** four constructed native endgames × two role orientations × four separate frozen-actor continuation seeds. These are full terminal outcomes from deliberately decision-sensitive boards, not eight independent rosters. The attack side in the second orientation has fewer meaningful choices. The paired arms share every outcome seed, and these seeds are distinct from decision-time screening and confirmation.

| Designated side (four continuations each) | Frozen actor | Experimental | Changed? |
|---|---:|---:|---|
| Opposing Tailwind with exactly one turn left | 0/4 | 4/4 | Both allies Protect, then split KOs. |
| Final Trick Room turn on the same matchup | 0/4 | 4/4 | Same two guards, same offensive finish. |
| Poisoned last Pokémon, two slower foes in spread KO range | 4/4 | 4/4 | No. Native counterfactual: even a successful Protect loses to poison. |
| Last Pokémon facing the last turn of opposing Tailwind | 0/4 | 1/4 | A repeat guard bought a chance that attacking did not. It failed in three of four trials. |
| Four reversed positions combined | 12/16 | 12/16 | No. |

Total **16/32 → 25/32**, with 3/8 root decisions changed. Frozen actor time p50/p95 **18/56 ms**; actor plus optional verification **33/364 ms** (nearest rank over eight decisions). Zero timeouts; 144 total native choose calls including the actor. A controlled native test exercises **both** branches of the repeat roll at 1/3 without changing its odds in gameplay. No inference that a particular past mirror game was winnable.

**Paired tournament-registration check:** two previously studied high-placing M-D registrations, distinct events, one fresh seed/bring each, matched both physical seats at the same 3-second deadline. Opponents simulated by the frozen public actor. See [roster provenance](../tests/fixtures/competitive/md-recovery-panel-v1.json). The four matchups per arm are not four independent teams.

| Registration | Baseline | Guard experiment |
|---|---:|---:|
| recovery-top-2 (4th/86), seed 43661, opposing bring 1256 | 0/2 | 0/2 |
| recovery-top-5 (1st/48), seed 51043, opposing bring 1423 | 2/2 | 2/2 |

Both arms **2/4**. All eight completed and independently replayed. All four paired public transcript hashes matched. No actor overrides, no generic fallbacks, no deadline expiries and no eligible verification grids in this sample (20 controlled decisions per arm). Each arm made 40 native choose calls. Actor first/final p50/p95 91/329 ms; challenger first 83/227 ms and final 83/228 ms. Whole-process CPU for four games including both controllers, setup and replay was 14.89 s vs 18.08 s. The lower observed decision p95 with an identical decision path is timing noise, not evidence the challenger is faster. Roster-paired differences were both 0 percentage points; with only two clusters a resampled interval would be degenerate, not evidence of equivalence. No tournament gain demonstrated; do not promote.

## Reproduce

Run in the repo with the pinned native M-D runtime installed. Panel arm label `winpath` selects the **guard** module in this driver.

```powershell
node tools/practice_guard_study.cjs
node tools/practice_guard_panel.cjs
node --test tests/js/offline-guard-terminal.test.cjs tests/js/practice-native-guards.test.cjs
node tools/practice_guard_watch.cjs 35917
node tools/recovery_watch.cjs replay
```

[Recorded synthetic results and replay hashes](../tests/fixtures/competitive/md-offline-guard-terminal-v1.json). Separate shell processes for the studies; the reported panel used single-core CPU affinity. Fresh runs can differ in timing and cutoff behavior.
