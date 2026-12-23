# Does the public-world tactical challenger improve offline M-D decisions?

**Don't make it the default.** In 64 matched first-attempt games per arm, the baseline public actor won **34/64 (53.1%)**, the two-turn challenger **37/64 (57.8%)**. Six losses flipped to wins, three wins flipped to losses and 55 outcomes stayed the same. The paired difference was +4.69 percentage points, but the 95% descriptive bootstrap interval was **−6.25 to +15.62 points by roster**, and **0.00 to +12.50 by event**. The entire net gain was against the public actor reference; against independent search the two tied. The challenger also missed four recommendations the stock policy never missed in its arm. These results fail the predeclared strategic and reliability gate.

## What the games actually tested

Eight prospectively selected first- through fifth-place M-D registrations, six community tournaments, 22–51 entrants/event. The tactical policies used the *same* practice team on both physical simulator sides. Each faced two opposing controllers, two RNG seeds, and two fixed opposing bring orders, with matched seeds/orders against the baseline. Both had 3,000 ms including menu generation and at most 480 counted native calls per move request. Replacement and preview were held fixed; this isn't a preview or phone test. Moves, held items, abilities and natures came from public sheets, undisclosed stat spreads were filled deterministically, and the experimental brings were not the human players' known choices. The sources are genuine competitive registrations, not simulated humans or a random ladder sample.

All **128/128** scheduled games reached native game end on their first attempt and independently replayed. No seed substitutions, retries, dropped timeouts or excluded losses. The [command bundle](../research/progress/first-attempt-matches.json.gz) also reconstructs all 128 a second time without calling either policy, verifying the full terminal transcripts and the public context behind every move. Sources/selection rules were locked before seeing the candidate and results; candidate: `36ad93d88edfc1921dc67aee4618257922ff74a0`, baseline published tree at `92ef994`. Both were held fixed; later mechanics corrections are not part of this comparison.

| Against | Baseline | Challenger |
|---|---:|---:|
| Public actor | 19/32 | 22/32 |
| Independent screened search | 15/32 | 15/32 |
| Physical side 1, both references | 18/32 | 19/32 |
| Physical side 2, both references | 16/32 | 18/32 |

## Performance and availability

| Measured on the practice side | Public actor | Challenger |
|---|---:|---:|
| Computed on time | 372/372 | 374/378 |
| Generic legal fallback | 0/372 | 4/378 (1.06%; 3 before recorded native work) |
| Deadline expiries / return at or after 3 s | 0 | 9/378 (2.38%) |
| First accepted policy answer p50 / p95, ms | 110 / 521 | 105 / 551 |
| Final p50 / p95 for **all** decisions, ms | 112 / 522 | 203 / 2,953 |
| Counted native calls | 744 | ≥11,068 (9 bounded/interruptible counts) |
| Process-tree CPU per full game, p50 / p95, s | 7.07 / 10.39 | 8.69 / 13.28 |
| Wall time per game incl. startup, p50 / p95, s | 8.25 / 20.15 | 11.31 / 23.39 |

An early actor answer usually survived extra work. 96 complete matched two-turn comparisons occurred; 38 chose differently from their own actor incumbent. There were 4/64 opening command changes, 25 command changes on 302 identical revision/context pairs, and 35/64 byte-identical paired public transcripts. These counts answer different questions: after paths diverge, later decisions no longer share the same board. The opponent policies also obeyed the deadline: 19/372 versus 17/378 reference decisions used generic legal fallback. This is not solver-optimal defense.

CPU affinity did **not** grant exclusive cores. A separate development workflow overlapped 21/128 games (10 baseline, 11 challenger) on identical cores. No attempts were discarded. As a *post hoc sensitivity only*, 51 whole pairs where neither game overlapped the two documented intervals returned 25/51 vs 29/51; both had zero generic falls/expiries there; final p50/p95 **102/385 vs 180/2,386 ms**. Even without those known load windows the challenger was slower. This is not proof background load caused any individual miss or that all other games ran on idle CPUs. Repeated games are not independent teams; 95% cluster intervals are descriptive given only eight roster and six event clusters.

## Registration-level outcome

Eight games per arm per registration. Roster labels describe possible modes, not necessarily the four actually brought or a move used.

|Public sheet (final place / field)|Roster features|Baseline|Challenger|
|---|---|---:|---:|
|[VGC UmbreNews #45 (4/46)](https://play.limitlesstcg.com/tournament/6b21b651d3a8bbad6366aa95/player/ment0lines/teamlist)|commander, redirection, priority, setup|2/8|4/8|
|[Tuesday Throwdowns #6 (2/24)](https://play.limitlesstcg.com/tournament/6b283612d5f70d6bd1a1d347/player/gaergaeaf/teamlist)|snow, tailwind, redirection, priority|5/8|5/8|
|[Chaos League Sunday Slam #123 (1/22)](https://play.limitlesstcg.com/tournament/6b1eaf4e0b0fde77631dd0b8/player/revelsinsleep/teamlist)|priority, setup|4/8|6/8|
|[Neme Weekly M-D Tour #79 (1/51)](https://play.limitlesstcg.com/tournament/6b212e910b0fde77631dea2f/player/alexiannonevgc/teamlist)|redirection, setup|8/8|8/8|
|[Valkrix Rising Champions League #16 (2/49)](https://play.limitlesstcg.com/tournament/6b1ef0900b0fde77631dd3c2/player/cybertroll/teamlist)|rain, priority, setup|4/8|5/8|
|[Pomelo Late Night Practice (3/24)](https://play.limitlesstcg.com/tournament/6b2a35eeef9304f9b97ab4e4/player/blazekick/teamlist)|tailwind|4/8|4/8|
|[VGC UmbreNews #45 (3/46)](https://play.limitlesstcg.com/tournament/6b21b651d3a8bbad6366aa95/player/amethyst_sys/teamlist)|trickroom, priority|5/8|3/8|
|[Valkrix Rising Champions League #16 (5/49)](https://play.limitlesstcg.com/tournament/6b1ef0900b0fde77631dd3c2/player/person7/teamlist)|redirection, priority, setup|2/8|2/8|

The largest regression was the Farigiraf–Camerupt Trick Room registration (5→3/8); the Commander registration improved 2→4/8 and snow tied 5→5/8. Native replay shows the opponent actually had a swallowed Tatsugiri on **four** games/arm: baseline 0/4 vs challenger 2/4, 18 affected decisions in each. Neither selected literal Protect with the same creature on consecutive native turns during those Commander decisions. Actual snow occurred in eight games per arm, 5/8 wins and 22 snow decisions each. None of those small subsets establishes Commander play, Froslass targeting, Protect allocation, priority use or endgame reasoning has been fixed generally.

The exclusion check rejected 1,853 known exact signatures and five-of-six neighbors of 208 earlier competitive signatures (including the four rated ladder sheets; their actual file field was missed by an older generator). A subsequent audit of 172 archived six-species keys found **one additional five-of-six neighbor**, not an identical six, at Pomelo. Retaining it was prospectively correct. With that registration omitted as a sensitivity only: 30/56 vs 33/56, +5.36 pp, roster [−7.14,+16.07], event [0,+14.58]. The four reserve teams (two snow, two Commander) have **not been played**. Don't promote a candidate on these mixed results or tune against this panel and call the result independent.

**Next decision:** keep the stock actor; profile deadline tail and stage-level misses first, then design opponent replies that can force actual Commander endgames and punish wasted protection. Test a frozen change against multiple unseen registrations with each target mode actually active, including stronger opposing policies, residual-clock states, different partners and a source cohort with larger fields. The public Victory Road M-D [December Challenge 1](https://circuit.victoryroad.pro/tournament/vr-dec26) and [Challenge 2](https://circuit.victoryroad.pro/tournament/vr-dec26-2/pairings) are plausible *future* sources, not data counted here. This study does not support retraining the actor, estimate human championship strength, prove someone's battle could be won, or justify advice during a real ranked match.

**Independent discrepancy, not a diagnosed cause:** the pinned native weather is `snowscape`, whereas the rough research scorer in `tools/strategy_eval.cjs:estimate` checks `snow` when changing Weather Ball type and power. This is a narrow discrepancy in a non-native estimate; neither its influence on these games nor any link to the supplied battle is established. Do not reinterpret old comparisons as if it had already been corrected.

See [protocol](MD_PROGRESS_HOLDOUT_PROTOCOL.md), [all outcomes/metrics](../research/progress/summary.json), [third native verification](../research/progress/native-verification.json), [known CPU co-scheduling](../research/progress/scheduling-summary.json) and [exact restoration/reproduction](../research/progress/REPRODUCE.md).
