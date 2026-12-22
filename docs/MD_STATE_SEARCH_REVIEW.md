# M-D state and search review

Starting point: `ecc3da22aaa87c3e791a4cb489c3fda9285a9a56`.
Simulator: Champions M-D `362d3972f02ecc7a1cf69de7d4415e37754202df`.
The audit used the public checkout and unchanged distributed policy weights. It did not use observations from future turns when reconstructing test positions.

## What changed and what the evidence supports

| Area | Finding and change | What remains open |
| --- | --- | --- |
| Event-driven state and legality | The resolved move catalog omitted pseudo-weather. Reading a real Trick Room move therefore failed to change the ledger. Repeated room use now reverses an active room; a failed attempt restores its previous state/timer. New weather/terrain supersede different fields, and an old end banner cannot remove a different current field. A known lost extender no longer lengthens weather. Reconstructing an observed 0-HP slot no longer revives it at 1 HP. | OCR can still miss events, targets, nicknames or the choice window. The tracker cannot infer an unseen command or guarantee a phone frame arrived on time. A faint replacement decision needs its own observed phase. |
| Mechanics verification | Existing Commander, Tailwind, Flash Fire, Substitute, Weakness Policy and Encore controls were re-executed using OCR fixtures or the pinned simulator. Raw simulator controls for retargeting, Protect reset, Fake Out eligibility and Mega weather also passed. | Simulator replay proves simulator behavior, not identical behavior on the retail client. |
| Tactical shortlist | The old heuristic credited the same 4%-HP target and knockout twice when two guaranteed damaging hits targeted it. The joint shortlist now caps both by target, recognizes combined KOs and retains the benefit of covering a miss. Actual rolled-out turns still resolve attacks and retargeting in the simulator. | A shortlist is not exhaustive; a correct local value does not guarantee a winning recommendation. Switch predictions, spread utility and passive endgames require further outcome checks. |
| Opponent modelling | An intent such as a targeted attack no longer receives twice as much evidence merely because two legal targets appear. The strongest contextual evidence determines the intent's support; its target variants share it. | These are relative weights among screened choices, not measured probabilities. Unseen sets/targets and defensive switches are still hypotheses. |
| Preview | Weather used to create off-type attack pressure for speed-ability users, and sand was treated as a Ground damage bonus. The validator no longer invents those attacks. Registered Weather Ball coverage is weather-specific; pressure retains Normal STAB where applicable. The actual frozen preview path ran across nine archived archetype fixtures without relying on an untracked execution-model bundle. | An archetype fixture checks legal fours and identifiable threats. It does not establish the best lead or a near-optimal game plan. Preview is still a bounded policy-plus-risk ranking. |
| Long-term evaluation | A seat bug used our known-four flag to value both backlines. Swapping teams and their asymmetric knowledge flags now negates board value. Correcting the valuation does not deepen search. | Bounded horizon and approximate terminal/position values remain; no calibrated full-game win probability or general endgame solution was demonstrated. |
| Explainability | Each ranked recommendation carries additive simulated-position, tactical, actor, preservation and rollout terms. Their sum matches the reported score. The manual analysis export includes screened replies with their relative weights, alongside existing candidate rejection reasons, damage ranges, assumed sets and observation evidence. | The score is a heuristic. A damage interval crossing a KO threshold is not an empirical KO probability. |
| Existing functionality | No retraining, capture transport changes, permission changes, or alterations to the policy weights. The local API test for offline team opening checks now waits for the endpoint's actual simulator budget rather than timing out at 10 seconds. | Physical USB/Windows OCR, optional private traces and the untracked execution bundle were not revalidated end to end. No assertion of tournament strength or real-phone latency. |

## Independent reference check

The dev-only `@smogon/calc@0.12.0` [Champions implementation](https://github.com/smogon/damage-calc) computes its own stats and damage; it is not Kirlia's Showdown clone. All **48/48** minimum and maximum damage-range pairs matched exactly: eight moves across both sides of a legal M-D species/move board, two targets per move and three fields (clear, sun, rain). The board includes spread, immunities, resistance, super effectiveness, physical/special attacks and distinct Stat Point spreads. These are ordinary noncritical damage intervals, not 48 independent battle outcomes. The dev dependency does not participate in live recommendations. Parity for every species, callback, Mega form and multi-hit distribution remains unproven.

## Full-game controls, not an estimated ladder win rate

The original 94–99% was an actor-vs-actor fixed-lead result; see the [earlier strategy audit](MD_STRATEGY_AUDIT.md) for its design. A new portable control played the frozen practice actor against the first distinct packaged M-D tournament sheet matching each of three predeclared markers, changing build/lead configuration and swapping seats on every seed. Each cell below reports actual wins/games; there were no draws, failed games or censored games.

| Opponent sheet marker | Heuristic | Aggressive | Defensive | Independent search |
| --- | ---: | ---: | ---: | ---: |
| Trick Room | 0/8 | 2/8 | 0/8 | 0/2 |
| Drizzle | 2/8 | 6/8 | 2/8 | 0/2 |
| Swords Dance | 6/8 | 6/8 | 4/8 | 0/2 |
| **Total** | **8/24** | **14/24** | **6/24** | **0/6** |

Together: **28/78** (13/39 as P1, 15/39 as P2), ranging from 2/26 to 16/26 across these rosters. The search opponent uses independently generated candidate moves but shares the simulator and Kirlia's board evaluator. These are **actor** results, not the full search advisor's win rate. Three selected rosters and paired seats are too few and too dependent for a defensible population win-rate interval. The sheets are distributed priors, not blind holdouts. The result shows the earlier extreme score is not general, not that the new changes increased overall win rate. A six-game diagnostic using one fixed seed and swapped seats also cannot identify a policy winner.

A credible strength claim still needs a frozen build, new complete held-out games with no hindsight, a larger roster/time split, seat-paired policies, and outcomes with uncertainty resampled by independent roster. For missing live recommendations, retain the exact phone trace and clock alongside the export to discriminate unreadable state from a late worker.

## Reproduction

Local verification: 32/32 Node tests and 275 Python tests passed; 16 of 291 Python tests were skipped for missing local fixtures, model bundles, Windows OCR or optional dependencies. All four additional simulator mechanics probes passed. The native C++ prototype was unchanged and its suite was not run.

From the repo root after installing the Python live extras:

```sh
npm ci --ignore-scripts
python tools/setup_simulator.py
python tools/setup_simulator.py --regulation M-D
python -m kirlia build-data --output out/champions.db
python -m kirlia build-data --regulation M-D --output out/champions-md.db
npm run test:bridge
python -m unittest discover -s tests/python
node tools/strategy_eval.cjs mechanics
node tools/strategy_eval.cjs packed-panel
```

Rebuild the M-D SQLite catalog before relying on new pseudo-weather metadata. Optional tests still require local recordings, OS-specific OCR, a locally built model or optional training dependencies.
