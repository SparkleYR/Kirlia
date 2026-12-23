# Kirlia M-D: standalone offline practice release

## What to run

- On Windows, double-click **Watch and save offline practice.cmd**, then **Replay last offline practice.cmd** to verify the saved match. The former runs a complete new local simulated battle; it does not analyze or control a third-party game. It uses the frozen public actor on the Trainer side versus a deterministic local opponent with a tournament registration.
- For interactive play, use `npm.cmd run practice` from the checkout (`npm run practice` elsewhere). If this is the first installation, use [the prerequisite and mode guide](MD_OFFLINE_ARENA.md). The existing default is a simple rule policy. Manual play and the watch launcher need the pinned M-D simulator, not the auxiliary private forecast model.
- Replays contain the complete local team and commands and stay private unless the player chooses to share them. This release does not change a connected device, validate a current phone recording, or authorize advice in an active ranked or tournament game.

## Why decisions are structured differently

The historical [three-second ablation](MD_RANDOM_ABLATION.md) showed that an inexpensive actor could be available when a complex search was not. It did not establish that an actor is stronger on ladder. This release reconstructs one fast public world first, computes legal actor candidates on that world, maps their identities and targets to the actual **own** menu, and keeps the first valid candidate. It does not inspect hidden opposing moves, items, nature, spread, RNG or submitted command. Speculative states are never treated as facts. A mapping that could refer to two targets abstains; a unique lower-ranked legal candidate may still seed the turn.

The optional `--actor-first` verifier has a single absolute decision deadline and one native-choice allowance shared with this initial ranking. It must finish a common-seed grid on multiple forecast worlds before displacing the actor. Unfinished, expired or superseded results cannot displace an accepted answer. An omitted reply or misleading one-step value can still turn a timely refinement into a strategic loss. A public-rule or first-legal choice is counted as fallback, not an actor recommendation. Preview and replacement remain separate policies. Neither model weights nor phone inference were changed.

## What the complete timed comparison found

All **1,296 planned games** finished on their first attempt and independently replayed: 864 at a 3-second decision limit and 432 at 18 seconds. Each arm had the same native-call ceiling, both seats, and matched seeds/brings against independent and defensive reference policies. This primary comparison used the measured arena *before* the separate lone-survivor repair. A fallback was submitted and its actual win or loss was counted. The 18-second schedule uses a balanced subset of reference cells; comparing raw percentages between clocks is not a causal estimate of extra thinking time.

| Decision policy | 3 s wins | 18 s wins | Computed at 3 s | Zero-native fallbacks at 3 s | First computed p50/p95 (ms) | Final p50/p95 (ms) |
|---|---:|---:|---:|---:|---:|---:|
| Actor, model world first | 94/144 (65.3%) | 45/72 (62.5%) | 780/922 | 77 | 108/527 | 98/502 |
| Lean search, no actor | 105/144 (72.9%) | 55/72 (76.4%) | 755/978 | 157 | 270/2428 | 2271/3058 |
| Actor-assisted lean search | 111/144 (77.1%) | 53/72 (73.6%) | 711/899 | 127 | 323/2661 | 2422/3052 |
| Independent search | 108/144 (75.0%) | 55/72 (76.4%) | 794/963 | 105 | 511/1680 | 443/2062 |
| Public actor alone | 96/144 (66.7%) | 45/72 (62.5%) | 835/907 | 0 | 88/498 | 84/486 |
| Public actor, then optional search | 102/144 (70.8%) | 50/72 (69.4%) | 804/889 | 16 | 100/765 | 838/2824 |

The lean actor won the most games at 3 s but missed many recommendations before native work began. Public actor-first won six more than public actor-only, with a paired 18-roster interval of **−6.94 to +16.67 percentage points**. At 18 s it won five additional games, also inconclusive. The trials do not establish a generally stronger strategy or a reason to retrain. The faster public actor is practical for watching, while the lean and multiworld modes remain explicit research options. First-computed latency excludes missed decisions; final latency includes them. A late return of an earlier valid choice is not a newly accepted late computation. See the [full benchmark](MD_RECOVERY_BENCHMARK.md) for per-archetype, opponent, cluster, budget and cost details.

## The change that reached the watch launcher

A completed worker occasionally returned four or five learned commands, but not one became a valid actor recommendation: its sole survivor had been compacted from native slot B to projected slot A. [Full replays and matching action digests](MD_RECOVERY_SLOT_MAPPING.md) confirm this mechanism on five missed decisions in each of the matched stock/stable routes. It is not a startup timeout. Other misses need their own diagnosis.

The [prospectively paired 192-game holdout](MD_RECOVERY_SLOT_HOLDOUT.md) compared stock/remapped coordinates, with and without optional search, on 12 different core registrations, both controller roles and two new seeds. The guard remaps only the unique living actor, with the *same* move, Mega state, public target and native-legal command. It abstains on ambiguity, Commander, Transform, Illusion and unsupported menus.

| 48 complete games per arm | Stock public actor | Slot-safe public actor | Stock actor-first | Slot-safe actor-first |
|---|---:|---:|---:|---:|
| Terminal wins | 33 | 33 | 40 | 35 |
| Computed recommendations | 233/249 | **249/249** | 225/262 | 246/261 |
| Generic fallback | 16 | **0** | 37 | 15 |
| Zero-native generic fallback | 0 | 0 | 27 | 13 |

Public actor-only used 498 native calls in both arms, with first computed p50/p95 **195/988 → 172/822 ms**. All 16 repaired moves correspond to the same prior matching action prefix. Fourteen returned the same command the old generic rule would have selected; two genuinely changed the submitted command. All 48 terminal outcomes remained identical. **Use the guard only for the public actor.** The optional verifier had fewer misses but lost five paired outcomes, so it retains its measured stock behavior. This is a reliable mapping correction, not evidence of a higher win rate. Other contexts can still miss.

## Experiments and their limits

- [Timed six-arm full-game comparison](MD_RECOVERY_BENCHMARK.md): both simulated seats with two reference opponents, new seeds, 18 identified public registrations, 3- and 18-second budgets, including all fallbacks.
- [Fresh actual CLI cohort](MD_RECOVERY_CLI_PAIRED.md): all 144 fresh runs verified by independent native replay. Stock public actor won **36/48**, optional verification **38/48**. The paired roster interval for the difference was −8.33 to +16.67 points; Trainer-role wins actually dropped by two. Median final latency rose from 132 to 890 ms, p95 from 593 to 2,832 ms, and native work from 500 to 13,167 calls. These are the pre-slot-repair versions; see the separately paired release gate above.
- [Terrain, Commander, active-slot and public HP projection](MD_RECOVERY_PROJECTION.md); [Revival Blessing and legal-menu behavior](MD_RECOVERY_MENU.md). The core engine still uses its original pinned native battle mechanics. A reconstructed position is not an oracle for an opponent's hidden choices.
- [Preview, priority and exhaustive pruning](MD_RECOVERY_STRATEGY.md). Fresh preview goes **187/288 to 204/288** overall, but falls **136/192 to 126/192** on the 12 core-stress registrations. The 18-roster interval includes harm. On naturally occurring vulnerable-priority boards both policies win **47/68**. On 13 of 32 tractable test boards pruning drops every one-step utility maximizer; that does not prove an optimal battle action was lost. Do not enable either challenger by default.
- [Endgame, Speed and item checks](MD_RECOVERY_ENDGAME.md). Adaptive continuations go **158/216 to 164/216** on independently generated trajectories from public registrations; roster-cluster 95% descriptive interval **−0.93 to +7.41 points**. Top-six performance declines by one outcome. Keep the challenger experimental. The [production-projection comparison](MD_RECOVERY_PRODUCT_FORECAST.md) removes two illegal Alolan Ninetales ability assignments and restores expected Commander occupancy. Even across three forecast worlds, the assumed fast Scarf Basculegion order was still missed in two mirrored cases. Conditional damage ranges and hypothetical Scarf worlds do not identify an unobserved item.
- [Controlled worker lifecycle](MD_RECOVERY_AVAILABILITY_ARCHITECTURE.md) distinguishes waiting for a worker to become ready from work actually running in that worker. A reproducible mechanism is not retrospective proof of the cause of historical zero-call streaks. In the [48-game first-attempt route comparison](MD_RECOVERY_AVAILABILITY.md), both routes won 17/24, neither had a zero-native-call miss, and computed service rose only 93.50% to 94.40% while startup and CPU cost increased. The registered threshold failed; the alternate worker route is not shipped as a default.

These are new experiments from the published `ac260b1` base. No inaccessible prior run supplies a result in this release. The host was shared Linux x64 (AMD EPYC 7763, Node 24.24.0, Python 3.12.16) with nine process-visible CPUs, not an exclusive bare-metal machine or a Windows/phone latency measurement. The held registrations come from seven public community events; their human players did not play Kirlia. Public team-sheet fields are sourced, but legal stat points and unspecified build details are imputed. A held sample is not a random draw of the whole top ladder. Real device latency, complete hidden sets, optimal game play and general tournament strength remain unverified.


The Dec 21 Sketch Academy winner was also checked against the inclusion criteria: the [winning six](https://play.limitlesstcg.com/tournament/6b15d5ab13afd1a674545b60/player/mir_merchant/teamlist) were already studied in the [published strategy audit](MD_STRATEGY_AUDIT.md), and five species overlap with recovery-top-1. They were not counted a second time as a fresh independent registration.

## Reproduce the measured programs, not just their scores

Portable reporters validate archived public rows without the private bundle or native simulation. To rerun the timed comparisons, first make a **separate detached Git worktree at this release commit** (`git worktree add --detach ../kirlia-measured HEAD` when already on the release). In that new folder run `python tools/recovery_measured_arena.py --use-measured`. It installs the exact pre-adoption arena used by the trials (SHA-256 `e87e6f3d6844fd6ef927066f184feedbb070279a1f1f2b9235432f83ef77037a`), refuses to overwrite unrecognized or locally edited source, and touches no other file. Use the pinned simulator, catalogs, specified private model if required, and the per-study reproduction commands. The stock half of the slot comparison must load that historical route rather than silently measuring the same correction twice. For normal practice keep the shipped checkout unchanged.

## Release verification

With both pinned native simulators, the public M-C/M-D catalogs and sprite assets present, the final Linux checkout passed all **431 Python tests accounted for** (416 pass, 15 individually named optional/private skips); **284 Node tests accounted for** (276 pass, eight pre-existing explicit reference TODOs, zero failures/skips); native **CTest 1/1**. A full public-actor match through `npm run practice` exercised the slot-B correction: five computed turns, zero fallbacks, one recovered action, 10 native choices, 530 ms first/final p95 in this single smoke, and an independently verified saved replay. This smoke is a functional check, not an outcome sample or Windows prediction.

The workflow keeps the Windows/Ubuntu × Python 3.12/3.14 matrix and native C++ job. CI also exercises both no-input commands on an empty practice folder, with the actual batch wrappers on Windows, and verifies the new replay without rewriting it. The workflow configuration is not by itself proof of a hosted run; check the run for the published commit. No current physical handset or independently labeled device video was available in this standalone release.
