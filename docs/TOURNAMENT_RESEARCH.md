# Tournament data, patch transfer and search — 29 October 2026

## Evidence and scope

Kirlia now learns correlated opposing sets from recent community tournaments, in addition to the public ladder move-choice baseline. These are different prediction targets. Team sheets contain moves, items, abilities and sometimes natures; match results do not identify actions or targets. A submitted six also does not identify the four brought. Neither source alone trains an expert battle policy.

Sources were checked against Champions **Regulation M-C** and the latest reviewed patch **1.2.2 (7 October)**. The [official regulation notice](https://champions-news.pokemon-home.com/en/page/816.html) dates M-C from 9 September to 2 December. [Nintendo's patch history](https://www.nintendo.com/de-de/Support/Kaufe-und-Mitgliedschaften/Spiele/Aktualisierung-von-Pokemon-Champions-3079895.html) records the 1.2.0 roster expansion, removed Politoed/Archaludon moves, and Wish/Strength Sap PP reduction from 12 to 8. Unspecified bug fixes prevent assuming that all earlier outcomes replay identically. Structured rules and source links are in `resources/rules-history.json`.

## Collected tournament corpus and evaluation

The [Limitless public API](https://docs.limitlesstcg.com/developer/tournaments) provides event details, standings/team sheets and pairings without an API key. The collector caches raw responses and hashes each endpoint. Its request limiter uses the observed anonymous allowance of 50 requests per five minutes. An initial over-fast acquisition produced rate-limit failures; the manifest retains them. The requested 100-event index is not a claim of 100 downloaded or eligible events.

The current cached corpus supplies **26 eligible completed M-C events and 896 validated team submissions**. A further 27 older-regulation events are archived separately, seven custom-rule events need review, and two events have no valid full sheets. Invalid or incomplete submissions are rejected. Provider IDs take precedence over localized names. A sheet listing a post-Mega ability is normalized only when its stone and unique Mega form agree; an ambiguous base ability remains unknown. No stat points are invented from missing fields.

| Partition | Events | Teams | Pokémon sets |
|---|---:|---:|---:|
| Training | 20 | 556 | 3,336 |
| Later held-out events | 6 | 176 | 1,056 |
| Training rows purged for overlapping player or identical team | — | 164 | — |

Events are chronological; an entire event remains in one partition. Any training submission sharing a player or exact normalized team with the later test events is removed. Event contributions are capped/downweighted to reduce domination by large events; pre-1.2.2 M-C sets receive weight 0.35 after current legality checks. M-A/M-B and custom rules do not train the current tournament model. Organizer overlap, similar cores and public-submission bias remain.

| Held-out set metric, event-macro average | September usage baseline | Tournament model |
|---|---:|---:|
| Fraction of the four submitted moves recovered in the top four | 67.99% | 75.44% |
| Positive-move inclusion negative log score, lower is better | 1.03895 | 0.63172 |

The event-cluster bootstrap 95% interval for log-score improvement is **0.3401–0.4975**. This is a set-inclusion score, not a normalized distribution over selected actions or an all-label calibration test. The release gate requires 10 training events, three test events, 200 test sets, positive improvement interval and no top-four recall regression. The current candidate passes. The runtime samples correlated submitted sets from training events, filtered by revealed moves/items/abilities and ranked using visible teammates. The reported metric evaluates marginal move inclusion; it does not separately validate the complete-set ranking or the downstream search policy.

Live hypotheses cannot overwrite observed facts. Missing compatible tournament sets falls back to the existing dated usage profiles. The packaged model expires after 30 days. Its evaluation, event IDs and endpoint hashes are recorded in `resources/tournament-evaluation.json`; raw public identities remain in the ignored local cache.

```powershell
python tools/collect_tournaments.py --limit 100 --format M-C
python tools/collect_tournaments.py --limit 30 --format M-B
python tools/train_tournament_model.py
```

The collector resumes cached downloads. It does not automatically publish or retrain on future events.

## Older games: measured transfer experiment

The [VGC-Bench authors' dataset](https://huggingface.co/datasets/cameronangliss/vgc-battle-logs) advertises 88,905 Champions M-A/M-B games and separates Scarlet/Violet logs into another archive. Its June cutoff precedes M-C. These are public Showdown uploads, rather than verified regional tournament games.

Kirlia downloaded the small **324-game M-B file** at immutable revision `74f260510b1dbcaf4c42c8bf653f726b51d476ef`, SHA-256 `7711711fc19ec36eb7f9c46b4f18e3621e33ef8e3ec2757983bf4589fbae87dc`. Screening removed ten games containing known changed moves/PP and one unusable game. The remaining 313 games supply 6,655 current-legal executed-move examples. Legality alone does not establish mechanic or strategy equivalence across regulations.

A quarantined count-model experiment adds these examples with weight 0.1 and compares against the existing 2,121-action M-C test partition:

| Action metric | Current data only | Experimental older-data transfer |
|---|---:|---:|
| Top one | 29.94% | 30.27% |
| Top three | 68.03% | 67.80% |
| Mean log loss | 2.09356 | 2.08080 |

**The transfer candidate is not deployed.** Top-three coverage regresses, and this ablation reuses an already-inspected test partition. A fresh event/series/player-held-out release evaluation is required before using such transfer. No old outcome is rewritten and presented as a current result.

```powershell
python tools/audit_legacy_replays.py
```

The exact source, exclusions and metrics are retained in `out/tournaments/legacy/transfer-evaluation.json`. The larger archives were identified, not all downloaded or trained.

## Bench history and deeper analysis implemented

Previously active, non-fainted Pokémon can now enter switch hypotheses. A preview or imported six cannot establish bench eligibility. Own switch candidates require all four legal moves; a conflicting history with more than four battle members is rejected. Confirmed Mega forms replace their base history. HP/status use the last observation, so off-screen changes remain a limitation. Rollouts execute entry abilities and reset outgoing boosts through the Champions engine.

The initial finite comparison still uses up to three set hypotheses, 12 own paired choices, eight opposing responses and two seeds. The best three initial plans then receive a bounded second-turn refinement. For each scenario, two adverse first-turn responses lead to a four-by-four continuation comparison. The extra stage is capped at **288 continuation pairs** for three scenarios. Forced-replacement boundaries stop the continuation rather than silently choosing a replacement. The UI exposes actual searched positions and nodes. This is a small heuristic search, with future actions optimized separately per assumed set; it is not a belief-consistent equilibrium solver or a learned value function.

One complete synthetic Doubles position with three scenarios and 288 continuation pairs took **2.51 seconds**, inside the service's 15-second timeout. This is a runtime/mechanics check, not a strategic-strength benchmark. Reproduce with `python tools/benchmark_live_planner.py`.

## Research basis and remaining validation

[VGC-Bench's paper](https://arxiv.org/html/2506.10326v1) directly studies Doubles, joint actions, team preview, human replay trajectories and population training. It tests generalization and exploitation, and reports that success on a restricted matchup does not establish broad team generalization. This motivates evaluating across teams and opponents rather than presenting a ladder accuracy number as expert strength. Its [original code](https://github.com/cameronangliss/vgc-bench) supplies behavior cloning, population/self-play training and evaluation machinery. Its checkpoints are not automatically Champions M-C compatible.

Major recent events also exist: the [official Louisville results](https://www.pokemon.com/us/play-pokemon/regionals/2027/louisville/event-results), [organizer event](https://www.trainerchampionships.com/event/louisville-2027/), and [RK9 event record](https://rk9.gg/tournament/LO002-drfp6esCSpyU3s) identify the October regional. [Victory Road's Louisville coverage](https://victoryroad.pro/2027-louisville/) indexes teams and streamed matches. Those broadcasts need reviewed turn/target/switch annotations before becoming action supervision. The deployed tournament set corpus is community events, not a claim of having trained on every regional broadcast.

The next action-policy dataset must preserve decisions before the turn, both slot actions/targets, voluntary versus forced switches, the selected four, source event/series, patch, censoring and unknown information. Evaluate on later events with no player/team/series overlap; measure joint legal-action accuracy, switch precision/recall, probability calibration, matchup-stratified outcomes and OCR loss. A neural policy/value plus population training should be compared with the current finite search on that fixed benchmark. Competitive strength and end-to-end real-screen recall remain unverified.
