# Kirlia v2 — offline policy research lab

This is a research branch **on top of** the meta-first offline trainer. The existing minimal HTML and stock practice actor are unchanged. No active external game input exists here. All new policy challengers remain experiments; none has passed a strategic promotion gate.

## What the experiments established

| Experiment | Result | Meaning |
|---|---|---|
| [Public belief model](research/meta_belief/README.md) | 48 complete replayed games, 119 prefixes; top-1 28.3→35.3%, but team gain concentrated on one near-copy six; strict OOD Brier .836→.837; zero automatic order constraints | Reveals are useful, original joint-context model not calibrated for generalization. Do not deploy. |
| [Late terminal race](research/terminal_race/RESULTS.md) | 64 complete replayed games, each arm 16/32 wins; 0/172 decisions changed; p95 341→1,397ms | No improvement under matched budgets; robust gate preserved actor. |
| [Exhaustive late fork and directed controls](research/terminal_drills/RESULTS.md) | Eight known development boards: actor, 3-candidate best and whole menu best all 8/32 checked; hindsight 10/32. Directed planted replacement example 0/8 vs 8/8 | Most late boards offered little recoverable value. Real forced replacements can matter, but constructed controls are not evidence of general policy strength. |
| [Early full-game paired forks](research/early_forks/RESULTS.md) | 184 complete replayed actual continuations, 32 prospective T1 disagreements. Hindsight **one fixed root across both seeds** 49/64 vs actor 32/64; real pressure 28/56 both, preservation 30/64 vs32/64 | Earlier opportunity is substantial; choosing it from public information remains unresolved. Hidden-build positive transfer only 3/9. Neither nominator promoted. |
| [Fresh prospective tournament gate](research/terminal_holdout/STATUS.md) | Five eligible event/account/roster-disjoint candidates vs required twelve; no held games | Do not recycle known opponents or claim underpowered assessment. |

All games are generated offline using the pinned M-D native simulator; parameter choices and ledgers are frozen. The studies above assess different quantities, so do not add their game counts into a purported human competitive win percentage. The early hindsight envelope is not available to the public player; its main diagnostic is whether better opening choices exist at all.

## Current research directions

1. Better calibrated public beliefs, including mechanically justified order evidence without falsely eliminating a legal Speed/form hypothesis.
2. Earlier team preview, opening plan and resource preservation, where native outcome variation is larger. Search across coherent bring orders and multiple plausible opponents, not one guessed lead.
3. Forced replacement decisions and hidden backline scenario coverage; leave the immediate legal default when evidence is inadequate.
4. Practical simulator throughput and matched native parity, to enable more complete games rather than shallow heuristic evaluation.

Use [meta trainer instructions](KIRLIA_META_TRAINER.md) for the working offline tool. This lab documents both positive and negative results; it does not change its default decision policy.
