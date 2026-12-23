# M-D privileged oracle teacher: blind results

**The generous full-information teacher passed its registered research gate, but the 3-second teacher did not establish a robust practical improvement.** This is an offline intact-state experiment, not public-state student strength, professional-human strength, or authorization to train or deploy a replacement. No phone, ranked, or tournament assistance. Default planner unchanged.

All 256 scheduled games finished on their first attempt. Each terminal winner, turn count and normalized public transcript was reproduced twice: first with native action/phase validation, then from just the registered team, initial environment seed and recorded commands (no controller or menu generator). The synthetic canary also hash-checked the complete authoritative native state, including RNG, at 16 between-command intervals with no change outside accepted commands.

| Arm | Wins / games | Win rate | First valid p50 / p95 ms | Actual final p50 / p95 ms | Fallbacks | Changed from actor | Raw final ≥ clock | Native choices¹ | CPU s/game² |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| actor | 42/64 | 65.6% | 85 / 343 | 86 / 344 | 0/360 | 0/360 | 0/360 | 720 | 4.8 |
| empirical | 52/64 | 81.2% | 94 / 314 | 1608 / 2987 | 0/386 | 138/386 | 5/386 | 159,105 | 15.7 |
| robust | 53/64 | 82.8% | 95 / 307 | 1570 / 2987 | 0/387 | 149/387 | 4/387 | 161,259 | 15.7 |
| generous | 57/64 | 89.1% | 99 / 329 | 5071 / 10449 | 0/366 | 150/366 | 0/366 | 592,020 | 34.8 |

¹ Focal controller only; a hard worker cutoff gives an observed lower bound for that worker. ² Full game process CPU including both seats and warm setup, averaged across games; not a per-inference neural FLOP estimate. All outcomes include all generic actions on both sides. No draws. Timing is local Linux processor time/wall-clock as labeled, not a phone/learner UI measurement.

| Paired vs actor | Avg roster Δ pp (95%) | Equal-event Δ pp (95%) | Leave-one-event-out Δ pp | Recovered / reversed wins | Changed opening command |
|---|---:|---:|---:|---:|---:|
| empirical | +15.6 (-6.2..+39.1) | +5.6 (-10.4..+25.0) | -2.5..+19.6 | 17 / 7 | 37/64 |
| robust | +17.2 (-3.1..+40.6) | +7.6 (-8.3..+25.0) | +0.0..+21.4 | 17 / 6 | 41/64 |
| generous | +23.4 (+6.2..+42.2) | +17.4 (+2.1..+30.6) | +12.5..+28.6 | 17 / 2 | 44/64 |

Intervals resample whole paired roster differences (8) and separately equal-weighted event differences (6). They are descriptive small-cluster estimates. The predeclared ≥10pp + positive lower bounds gate applies to G–A; E is secondary. R missed the practical gate despite zero generic fallbacks and acceptable first response p95. Generous and robust are the **same style of privileged teacher** at different total budgets; neither is a deployable fair-information agent. A future equal-budget public search comparator and a blind public-state student test would be needed to separate benefit of privileged information from compute.

## Where the wins came from

| Registration (placing / standings entries) | Main tags | Actor | Empirical 3s | Robust 3s | Generous 18s |
|---|---|---:|---:|---:|---:|
| [London Corviknights weekly](https://play.limitlesstcg.com/tournament/6aeb39a8e94eae0f947470ff/player/wet_flakes/teamlist) 6/53 | commander, trickroom, priority, setup | 8/8 | 8/8 | 8/8 | 8/8 |
| [Power Creep Championship](https://play.limitlesstcg.com/tournament/6b1742a910f9412be58b8333/player/aus29/teamlist) 13/120 | snow, priority, setup | 6/8 | 5/8 | 6/8 | 8/8 |
| [London Corviknights weekly](https://play.limitlesstcg.com/tournament/6aeb39a8e94eae0f947470ff/player/maxdeesevgc/teamlist) 9/53 | commander | 2/8 | 8/8 | 8/8 | 8/8 |
| [London Corviknights weekly](https://play.limitlesstcg.com/tournament/6aeb39a8e94eae0f947470ff/player/cptauroog/teamlist) 15/53 | snow, commander, redirection, priority, setup | 2/8 | 7/8 | 7/8 | 6/8 |
| [Matcha Bye Bye 2026](https://play.limitlesstcg.com/tournament/6b1bd7b2d3a8bbad636670ab/player/gigante3453/teamlist) 6/40 | trickroom, sand, redirection | 8/8 | 7/8 | 7/8 | 7/8 |
| [Raichu Rivalry](https://play.limitlesstcg.com/tournament/6b14d31775e96b8a5f6205fe/player/pokey209/teamlist) 8/34 | commander, screens, redirection, setup | 8/8 | 8/8 | 8/8 | 8/8 |
| [VGC Indigo League #11](https://play.limitlesstcg.com/tournament/6b1ef825d3a8bbad63669022/player/soup117/teamlist) 2/33 | redirection, priority, setup | 4/8 | 6/8 | 6/8 | 6/8 |
| [Texas Throwdown #5](https://play.limitlesstcg.com/tournament/6b258673d5f70d6bd1a1b6f5/player/lanterncomic/teamlist) 4/28 | snow, redirection, priority, setup | 4/8 | 3/8 | 3/8 | 6/8 |

The four previously reserved Commander/snow registrations supplied 12 of the 15 net wins (18/32→30/32); four new event sheets supplied 3 (24/32→27/32). One sand/Trick Room registration fell from 8/8 to 7/8. Three reserve sheets came from the London event; removing it still left +12.5pp for generous, compared with 0pp for robust. Notable gains on two Commander registrations are not eight independent demonstrations of the same tactical mechanism.

| Slice (overlapping archetypes) | Games / arm | Actor | Empirical | Robust | Generous |
|---|---:|---:|---:|---:|---:|
| commander | 32 | 20 | 31 | 31 | 30 |
| priority | 40 | 24 | 29 | 30 | 34 |
| redirection | 40 | 26 | 31 | 31 | 33 |
| sand | 8 | 8 | 7 | 7 | 7 |
| screens | 8 | 8 | 8 | 8 | 8 |
| setup | 48 | 32 | 37 | 38 | 42 |
| snow | 24 | 12 | 15 | 16 | 20 |
| trickroom | 16 | 16 | 15 | 15 | 15 |

No label represents immunity/Commander decisions in every turn: tags refer to the registered six, not forced brings or observed attacks. No fresh Tailwind/rain/sun in this panel; there are no claims about those archetypes.

| Matched stratum | Games / arm | Actor | Empirical | Robust | Generous |
|---|---:|---:|---:|---:|---:|
| reference: independent | 32 | 20 | 22 | 22 | 26 |
| reference: public-actor | 32 | 22 | 30 | 31 | 31 |
| seat: 1 | 32 | 21 | 26 | 27 | 29 |
| seat: 2 | 32 | 21 | 26 | 26 | 28 |
| seed_bring: 51679 | 32 | 20 | 25 | 26 | 26 |
| seed_bring: 57221 | 32 | 22 | 27 | 27 | 31 |

The generous teacher changed the opening move command in 44/64 shared games, and made 150 actual changes across 366 move requests. Its first divergent command was within turns 1–2 in 52/54 divergent games. That is evidence against crediting this result specifically to late-game play; downstream choices and RNG divergence prevent causal credit to any single turn. 10/64 full transcripts stayed identical. No team-preview selection or forced replacement policy differed by construction.

**Availability and reference controls.** All four arms held timely first actor recommendations on every focal move request. The 3-second workers hard-stopped 5/386 empirical and 3/387 robust requests; no teacher result after the hard cutoff was applied. A fourth robust actual return exceeded the wall clock without a hard worker cutoff. 13 generous requests abstained on queued action state. Generic opposing-policy fallbacks: 6/360 actor arm, 4/386 empirical, 6/387 robust, 13/366 generous. Primary outcomes include all these; descriptively, among the 51 generous/actor paired cells where neither reference used a generic fallback, the score was 46/51 vs 33/51. This is a post-treatment subset, not the primary effect.

**Limitations.** Public species, items, moves, natures and abilities are recorded, stat builds imputed; opponent humans and original tournament games were never simulated exactly. Nearby individual sets may have appeared in priors. One home six, two fixed correlated seed/bring variants and two simulated policies do not represent the ladder. E and R use menus of at most four candidates and four proposed responses; robust is not a true minimax solution and empirical is not an observed-human likelihood. Training labels imitating private state can be contradictory under public information. A weak 3-second result is not evidence that all search is unhelpful, and an 18-second result is not a bound on theoretical best play.

**Next gate.** Keep teacher research-only. Freeze a fresh replication with new home sixes, event-disjoint teams, multiple seeds and uncoupled bring orders, stronger held-out policies and a generous **public-information** search arm under the very same clocks/call counts. Test paired disagreement and inferred-set calibration before deciding whether a projected/distilled student merits training. For human training, validate a postgame exercise on an unseen transfer board rather than measuring reveal clicks or Elo inferred from simulated games.

See [frozen protocol](FROZEN_PROTOCOL.md), [all verified metrics](summary.json), [public sheet provenance/builds](panel.json), [paired disagreement diagnostics](disagreements.json), and [reproduction](REPRODUCE.md).
