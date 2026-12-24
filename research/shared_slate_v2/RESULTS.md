# Shared-public-slate teacher: what changed and what did not

**The teacher now evaluates the options the public student can actually choose. That fixed a coverage defect, not competitive strength.** On 237 comparable synthetic positions, all 1,419 nominations received full paired terminal evaluations. The previous private candidate generator, applied to those exact same positions, would have included only 569/1,419 (40.1%) in both worlds. Importantly, the old private lists *agreed with one another* on 947 commands in total (at most four per position); it was the mismatch with **public** proposed alternatives that mattered. Even restricting both systems to four nominations, the old common slate covered just 468/947 of the new first four (49.4%). This is a nomination/coverage comparison, not an equal-budget win-rate comparison.

## Scope and outcomes

All 64 first-attempt synthetic native source games independently reproduced their public transcripts and winners by replaying the actual commands alone. Fixed selection identified 248 of 256 possible first/T4-or-later seat positions. Six generic actor fallbacks and 149 snapshot-guard rejections occurred among candidate source move opportunities, not among teacher-failure counters or independent student deployment games. 237 contexts admitted a genuinely different surviving opponent scenario with identical observable history, own state, request and full legal menu (90 alternate fours, 113 items, 34 Speed builds); 11 retained explicit no-world abstentions. This is not a calibrated deployment belief model.

| Split | Groups | Selected positions | Fully evaluated plans / all nominated | Source positions with conservative override | Strong positive / negative non-anchor comparisons |
|---|---:|---:|---:|---:|---:|
| Train | 44 | 172 | 975 / 1,029 | 34 | 48 / 80 |
| Calibration | 12 | 46 | 270 / 276 | 7 | 8 / 13 |
| Unused teacher diagnostic | 8 | 30 | 174 / 180 | 1 | 2 / 18 |
| **Total** | **64** | **248** | **1,419 / 1,485** | **42** | **58 / 111** |

Coverage across *all preselected* public plans was 95.6%. Coverage of *all legal actions* was only 1,419/24,397 (5.8%). The 22,978 unknown commands are not mistakes or negative training labels. 171/1,182 evaluated non-anchor alternatives actually changed sign between the two worlds. Even with all six options scored, many did not beat the anchor in both worlds by a meaningful margin. The equal-roster mean proportion of positions with a conservative recommendation was 16.80%, 95% roster bootstrap 12.11–21.48%; only 3.13% [0, 9.38%] on the eight diagnostic rosters. These are *position-level teaching opportunities averaged by roster*, not win rates against eight players.

| Public nomination source | Old private intersection included it | New fully evaluated |
|---|---:|---:|
| Shipped public actor | 237 | 237 |
| Previous student disagreement query | 64 | 237 |
| Pressure/priority | 86 | 236 |
| Defensive preservation/guard | 78 | 221 |
| Tempo/disruption | 12 | 163 |
| Defensive switch | 51 | 163 |
| Remaining pressure candidate | 41 | 162 |

## Cost, opponent replies and independent confirmation

45,408 terminal primary native rollouts, 350,059 phase transitions, 624,671 rollout-side native choices, all 7,584 world/seed blocks complete. Zero censored primary games, zero native repairs. No heuristic terminal scores. On the measured Linux cloud system, **teacher extraction** took median 8.06s, p95 14.14s per selected position across both scenarios, 1,955 cumulative seconds across shards. This is intentionally expensive fixed-count label creation; it says nothing about the latency of an offline public student under a three-second decision clock. 472/474 world positions admitted four distinct nominated opponent replies. A matching switch/pivot was included in 358/474, a guard in 399/474, and a disruption reply in 330/474; other roles fall back to another legal option rather than fabricate coverage. These are four coordinated action proposals, not exhaustive opponent modeling.

Every one of the 42 preferred lines was retested vs the incumbent against new dynamics seeds, independently proposed replies and a different continuation policy: 1,008 complete matched pairs (2,016 terminal games), 0 repairs. The alternative accumulated 539/1,008 outcome points vs 383/1,008 for the actor *conditional on these selected turns*. Only **17/42** cases achieved the predeclared confirmation in both worlds; **12/42** reversed sign in at least one world. This selection bias, imperfect continuation policy, small number of worlds and large differences by roster preclude any claim of a stronger esports player.

## Play a verified example

On the only independently confirmed diagnostic turn, Pelipper and Basculegion faced full-HP Kingambit and 5%-HP Mega Swampert. The public actor doubled Weather Ball and Aqua Jet into Swampert. One public disagreement candidate kept Weather Ball on Swampert but put Basculegion's Wave Crash into Kingambit. In two *observationally indistinguishable* scenarios with independent continuations, that line scored 12 vs 7 and 11 vs 7 of 12 outcome points, respectively. Splitting damage is a plausible explanation; these trials establish a conditional opportunity, not an unconditional best move or the result of a human battle.

Double-click [the held diagnostic drill](evidence/Open%20offline%20drills.html) **locally**. For more practice, [the separate development demonstration deck](evidence/Open%20training%20demos.html) includes eight independently reconfirmed *training* examples from eight groups (first numerically ordered qualifying position in each, up to eight). Those examples were used to develop the student, not to evaluate its generalization. Feedback never marks other choices wrong without independent comparison. Both decks have no external dependencies or network requests and operate on already completed synthetic experiments only; the embedded interaction scripts were exercised for every displayed choice (6 + 48) and navigation with no supplied network API. A cloud desktop browser rendering test was not available in this shell; a Playwright/Chromium smoke script is included for browser-equipped systems.

## Verification and artifacts

* Frozen manifest SHA256 `4cf4ae441120e03437e470658f0137b8d024ba25b52012d89be0d53ae6a929ca`, byte-locked public slate `7729ad2675d52d07a31dd99393030cfb3cbf9ed9492719797e5c72abc4a93e05`. 1,920 unique new possible fours, 9,343 known prior four-family signatures excluded. Unit controls check masked incomplete blocks across all commands/worlds, no single-world evidence override, canonical order invariance, preservation of exact legal anchor.
* [Public training corpus](evidence/public-corpus.zip) SHA256 `59c4b55e51b9063268b2d29d6af496339e4e0eb759ac2eb0980d356f1487ab38`. All 218 frozen train/calibration public rows in lexicographic ID order with LF have cumulative SHA256 `e372afd029539779d96bc1597f60f23375e113a2961f0db2ea31cf8e1b4fff93`. Do not ingest the diagnostic rows or the demo decks for fitting.
* [Synthetic privileged verification ledger](evidence/synthetic-replay-evidence.zip) SHA256 `35db60342f5f73acafcad45bf72926d555df3e0a5394dac90a07af34960d9f2a`. Contains only machine-generated prefix data, world registration hypotheses and paired terminal grids; it contains no user recordings. Never pass this archive to a deployed public player.
* Fresh native prefix verifier reconstructed 64 full source games, 248 contexts, all 237 world pairs, 2,838 candidate × world grids and 1,896 root reply commands. Separate Python reduction checked every paired outcome/mask and preferred action. Freshly **re-executed** all 768 native continuations for four prospectively fixed cells (0,17,44,58): every raw grid, native count and public label byte-exact. This is not a claim to have independently resimulated every one of 45,408 trajectories.
* Reproduce/audit commands and information boundary: [README](README.md), [full metrics](evidence/summary.json), [native replay audit](evidence/native-audit.json), [terminal reexecution](evidence/raw-reexecution.json). Native simulator pin `362d3972f02ecc7a1cf69de7d4415e37754202df`; Node v24.24.0, Python 3.12.16 on Linux during measurement; existing M-D engine required for regeneration, **not for opening the drill pages**.

The shared-slate teacher is reusable research infrastructure. A practical student still needs independent matched full-game wins against unseen adversaries, honest calibration under shifted registrations, and practical availability. These data alone do not justify release, retraining of the default actor, or human-competitive claims.
