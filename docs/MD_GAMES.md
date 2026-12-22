# Full-game study · 18 December 2026 IST

Kirlia now has an offline M-D battle runner and a learned position evaluator for **completed games**. The earlier opening sweep scored a single turn under two possible leads and screened responses. It could not tell whether the team could switch, preserve resources or close the game. Extending exhaustive joint-action search to all turns multiplies the branches at every move and replacement. The new runner samples complete games with two automated players and uses terminal results as training labels.

This report documents the original heuristic comparison. See [move selection](MD_SELFPLAY.md) and [learned preview](MD_PREVIEW.md) for the current policies and Salamence–Sneasler comparisons.

## What was trained

A fresh [Limitless index](https://docs.limitlesstcg.com/developer/tournaments/) check found no additional confirmed M-D event beyond the 74 in the [reviewed field](MD_FIELD.md). No ambiguous event was silently relabeled. The field is a mixed community sample. It is not a population of official Indian Masters. Data includes [Maddo's Cup](https://play.limitlesstcg.com/tournament/6af9f938b2fccaf0272d3610/standings) and [Covert Cloak Champions](https://www.pokemon-zone.com/champions/tournaments/covert-cloak-champions-1/). [Pikalytics](https://www.pikalytics.com/pokedex/championstournaments) provides a separate usage check.

* The simulator uses the pinned Showdown Champions mod at 362d3972f02ecc7a1cf69de7d4415e37754202df. It validates all six sets per team. Up to eight ranked, accepted sheets per event entered the pool. 444 distinct pastes appeared in the public game run. Published moves, abilities, items and natures were preserved. SP were guessed. No learner journals or phone data entered training.
* CPU workers choose four, lead two, select joint commands, handle targeting, Mega Evolution, switching, moves requiring replacements and continue to a winner. Style varies by seed. Scoring approximates damage and move interactions. It does not look ahead at the simulator RNG. The players are heuristics, with some opposing set information available. Opponent chosen reserves are not used in decision scoring. There are no cartridge timers, human reads, inter-game adjustments or claims of optimal play. Capped, incomplete and drawn games cannot be labeled as wins.
* Earlier-event teams generated 9,600 training games. Teams from events starting on or after 14 December UTC generated 2,400 evaluation games. No identical six-species lineup is in both partitions. Related cores, players and the simulator policy can recur. A public-log parser rejected 55 games with unsupported identity or field changes. 9,576 training games supplied 41,120 decision positions. 2,369 held-out games supplied 10,395 positions.
* Start-of-turn inputs from turn two onward use public HP, survivors, statuses, terrain-independent field signals, boosts and endgame features. Neither future turns nor the terminal board enter a prediction. Each game has equal total weight. The parser approximates battle state, including stat changes and revealed identities. It does not try to reconstruct every volatile, item, illusion or remaining move.
* On the laptop RTX 3050 the OpenCL kernel computed logistic loss gradients over all positions for 240 updates per model. CPU code aggregated gradients and applied Adam with L2 regularization. Three gradient checks per fit agreed with the CPU reference within 0.00001. Refitting reproduced both the evaluation file and the packaged model byte-for-byte.
* The trained model estimates eventual outcome at a position for retrospective review. It does not pick moves, learn a human playing policy or control the phone. The box comparison uses actual terminal results from the simulator, independently of the evaluator. No trained probabilities are substituted for wins.

## Validation

The independent sample used the latest public [M-D Showdown index](https://replay.pokemonshowdown.com/?format=gen9championsvgc2026regmd) and its best-of-three counterpart. Of 98 completed logs, 94 had usable M-D doubles turn histories. These public uploads can be selected, forfeited or related games. They are neither official Champions logs nor a pro-only sample. They never entered optimization.

| Sample | Positions | HP + survivors Brier | Full model Brier | HP + survivors accuracy | Full model accuracy |
|---|---:|---:|---:|---:|---:|
| Later-event simulations | 10,395 | .1529 | .1470 | 77.0% | 77.5% |
| Public replays | 588 | .1545 | .1504 | 74.7% | 75.6% |

Lower Brier means lower squared prediction error. Accuracy is the game-weighted fraction of decision positions where the model favored the eventual winner, with half credit on exact ties. Later positions are often easier. This is a modest descriptive improvement, with a small external sample. [Evaluation, exclusions and public replay IDs](md-games-evaluation.json).

## Your box

The two box studies use the 40 largest accepted events with distinct winning species rosters. Every selected team had a first-place record. The main comparison used 12 candidates × 40 opponents × 32 games = **15,360** completed games. The second used 8 × 40 × 32 = **10,240** with fresh seeds, more defensive play and bulkier spreads for some opposing attackers. All ended with a winner. No fallback commands were needed. Early pilot runs are excluded. Species from the screenshot are assumed available, with unverified practice sets. Sneasler is hypothetical. No purchase, recruitment or phone change occurred.

| Version | Main wins / 1,280 | Defensive run wins / 1,280 |
|---|---:|---:|
| Dragonite and original five | 787 | 764 |
| Salamence and original five | 834 | 815 |
| Salamence, White Herb Sneasler over Incineroar | 829 | 823 |
| Salamence, White Herb Sneasler over Terrakion | 788 | 757 |

All versions shared opponent, side and initial seed within each paired trial. The bootstrap resampled the 40 opposing rosters as blocks 10,000 times. The descriptive 95% interval for Salamence minus Dragonite was +0.47 to +6.88 percentage points in the main run and +0.39 to +7.42 in the second. For keeping Incineroar versus White Herb Sneasler, the intervals crossed zero in both runs. Grassy Seed over Incineroar scored 829/1,280 in the second run only. This overlapping, exploratory study cannot establish superiority in human games. The two runs use the same opponents, and candidate selection, automated move preferences and guessed SP all matter.

[Main results by opponent](md-box-main.json) · [Defensive results by opponent](md-box-stress.json). The reports also show bring counts and all additional candidates. One alternate tested Raichu and Sneasler with the four retained practice sets. It does not reproduce the winning team’s exact sets.

## A completed-game lesson

[Simulation log](md-turn-study.log) against the [Crown Fight 94](https://play.limitlesstcg.com/tournament/6ac969038a8383117e3e8160/standings) winning roster. This is a generated battle using that roster. It is not a recording of the event.

Double Fake Out denied both opposing actions on turn one. On turn two Sneasler landed a critical Close Combat, took Rough Skin damage and consumed White Herb. Heat Wave removed both allies. The evaluator marked turn two for review, with its estimate changing from 64% to 27%. After taking out both opposing active Pokémon later, the team still lost to Floette on turn six.

An exploratory rerun held the opening, other turn-two commands and automated continuation policy fixed, sampling 128 new battle seeds per line. With Rillaboom choosing High Horsepower, both allies fell on turn two in 116 trials. Those games produced zero wins across all 128 attempts. Switching Rillaboom to Primarina prevented every immediate double knockout but won only 14 times. Saving a partner mattered. The initial choice of leads still deserves scrutiny. This is a selected illustration, not a general prescription.

## Reproduce in the Kirlia root

Use Python with NumPy, Node, the existing source cache, the sibling Academy trial sheets, the pinned local M-D simulator and catalog. For a fresh public replay sample use `python tools/collect_md_games.py` separately. The learning command uses the cached public replay directory for evaluation only. Reproduction assumes the same replay files and version of the two trial sheets. Use distinct run seeds to avoid replacing local experiment outputs.

```powershell
$env:PYTHONPATH='src/python'
python tools/md_games.py public --count 9600 --workers 3 --seed 81226
python tools/fit_games.py public-9600-81226 --gpu
python tools/md_games.py box --actor original --count 32 --foes 40 --workers 5 --extra --seed 81226
python tools/score_md_box.py box-32-81226
python tools/md_games.py box --actor original --count 32 --foes 40 --workers 5 --stress --seed 341226
python tools/score_md_box.py box-32-341226
node tools/md_turn_study.cjs
python -m kirlia.engine.trajectories docs/md-turn-study.log
```

The estimator CLI accepts a completed M-D battle log or replay JSON. It rejects ongoing games. GPU training is optional on Windows with NVIDIA OpenCL. The installed model is local and works without the GPU. No server or live assistant changes are needed.
