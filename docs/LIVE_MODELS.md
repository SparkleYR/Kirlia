# Live models and accuracy — 29 October 2026

## What was wrong

The original live advice was a base-power × type-effectiveness score, with a few warnings. It was not a trained VGC model. Most support moves were ignored, no complete battle state was reconstructed, and a single readable own nameplate could claim a menu belonging to the other slot. That allowed the reported **Primarina: X-Scissor / U-turn** error. Even accurate typing did not make those recommendations legal.

The live type-only move ranker has now been removed. The original research policy and full-team simulator CLI remain separate from live advice.

## Recognition and evidence

1. Authorized Android ADB screenshots, gated on resumed Champions activity and focused game window before and after capture. No game controls.
2. Local Windows English OCR with enlarged HUD crops. OCR words are grouped into individual left/right nameplates by geometry, so a merged line cannot assign both names to one slot.
3. Exact names are constrained by the confirmed preview roster. Fuzzy matches require a higher similarity and separation from alternatives. Ambiguous names are withheld.
4. Six opponent preview icons must be accepted in two consecutive consistent frames. Template distances are diagnostics, not calibrated recognition probabilities.
5. A menu actor must be compatible with every recognized move's resolved Champions learnset. Imports, learned menus and final suggestions all enforce move legality. Partial menus merge with known moves rather than deleting unread moves. Readable zero PP is respected by simulator requests.

An imported own set is preserved across matches and saved locally. Temporary effects and enemy observations reset. If the visible own roster differs from the import, stored moves/stats are withheld for that roster. Importing a full Showdown export also invokes the Champions team validator. JSON uses Champions stat points (`evs`, at most 32 per stat and 66 total), not ordinary 252-EV spreads.

Sampling targets 4 fps in its own worker. A persistent Windows OCR engine processes up to eight chronological message crops per call while full HUD/menu recognition and planning run separately from acquisition. The queue is bounded by 96 frames, 64 MB and 30 seconds, and reports drops/lag rather than claiming a complete history. Focus loss invalidates queued/in-flight advice. The dashboard polls every 500 ms. Repeated visible stream text stays deduplicated across inferred turn boundaries until it disappears. Eight synthetic messages were read exactly in 0.143 seconds; this is an offline OCR check, not real-screen recall or achieved phone FPS.

## Observed battle ledger

The ledger keeps own and opponent records separate, including mirror matches. It tracks explicitly observed sleep, burn, paralysis, poison/toxic, freeze/cures; HP; fainting; stat stages; several volatile effects; item loss/consumption; weather, terrain, Trick Room, Tailwind and screens. Supported messages are deduplicated within a turn so a persistent OCR line cannot repeatedly raise a stat. Switching clears boosts and volatile effects while retaining major status. An explicit, unambiguous Mega evolution changes the modeled form and ability without erasing boosts.

Visible turn labels are preferred. Otherwise decision/animation transitions estimate turn progression. This is recorded as inferred. Timed effects carry remaining-turn ranges where duration extenders are uncertain. Unknown or missed effects are not converted into confirmed absence. Joining mid-battle cannot recover its unseen history.

This is still partial tracking. Nicknames, rapid messages, unsupported status icons, charging moves, some multi-turn histories, selected four/order, committed earlier choices and all ability/item interactions are not reliably reconstructed. A single fainted Pokémon does not prove a missing slot is empty. A partial field receives conditional options instead of a full paired plan.

## Current-format set priors

The bundled snapshot is [Smogon September 2026 Champions M-C, 1630 weighting](https://www.smogon.com/stats/2026-09/chaos/gen9championsvgc2026regmc-1630.json). The source reports **1,631,943 battles**. The compiled file has 294 species/form profiles, move-set inclusion frequencies, item/ability frequencies and common nature/stat-point spreads. Non-catalog moves and unavailable items/abilities are excluded. The original response SHA-256 and retrieval timestamp are recorded in `resources/meta.json`.

These are **Showdown ladder set frequencies**, not official phone-ladder statistics or tournament win rates. “Sleep Powder on 70% of source sets” would describe set inclusion, not a 70% probability of Sleep Powder this turn. Marginals do not reconstruct correlated complete teams. Opponent hypotheses never enter the observed record as facts.

Update a completed month with:

```powershell
python tools/update_meta.py --month 2026-09
```

The default is the latest completed calendar month. The downloader verifies the exact Champions format and rating cutoff and only replaces a complete, valid compiled snapshot.

The newer [tournament set model](TOURNAMENT_RESEARCH.md) supplies correlated move/item/ability hypotheses from 20 training events. It passed a chronological event-held-out set-inclusion gate (75.44% top-four move recall versus 67.99%), with overlapping players/identical teams purged. Compatible submitted sets take precedence over independently combined marginals. Hidden stat points remain sampled from the dated usage source. Held-out marginal set recall does not establish action or complete-set ranking accuracy. Models expire after 30 days.

## Replay-trained opponent baseline

The pipeline uses the [official public replay JSON API](https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md). It fetched 500 recent public M-C uploads; 498 supplied usable action examples. Private replays and other formats are rejected. Stored logs exclude player/chat messages. Source replay IDs, timestamps and log hashes stay in the ignored local experiment manifest.

Features are frozen at the beginning of a turn: acting species, opposing active species, observed actor status, and early/later turn bucket. The model is a smoothed hierarchical count model: source-set prior → species action counts → context action counts. It is not an LLM or neural VGC policy. A within-turn Mega form change does not discard a legal action from the species that was visible before the turn. Called moves and illegal moves do not become submitted-action labels.

Duplicate logs are removed. A chronological split by upload time keeps every turn from a replay in the same partition:

| Partition | Games | Executed move examples |
|---|---:|---:|
| Training | 398 | 8,052 |
| Test | 100 | 2,121 |

| Test metric | Set-frequency baseline | Learned baseline |
|---|---:|---:|
| Actual move ranked first | 26.36% | 29.94% |
| Actual move in top three | 63.55% | 68.03% |
| Mean log loss, lower is better | 2.2367 | 2.0936 |

The game-cluster bootstrap 95% interval for mean log-loss improvement is **0.0925–0.1978 nats**. The release gate requires sufficient games/actions, at least 2% log-loss improvement, no top-three regression, and a positive game-cluster confidence interval. This candidate passed. Its learned weights rank/weight finite response hypotheses only where at least 20 species action examples exist. Otherwise responses remain unweighted. Models older than 30 days are not loaded for live inference.

Important evaluation limits: labels are **executed moves**, not all submitted choices; sleep/flinch/KO censor actions. Switches are not predicted. Uploads are a biased sample and are not verified tournament games. Players and teams can overlap across partitions. This measures a small baseline against a simple comparator, not expert strength, tournament generalization, probability calibration, or end-to-end OCR accuracy. Approximately 70% of held-out first guesses were still wrong, so the planner retains alternative and adverse responses.

Reproduce or extend the experiment:

```powershell
python tools/train_replay_model.py --limit 500
python tools/train_replay_model.py --offline
```

Raw data, full candidate counts/manifest and evaluation are in `out/meta/`. Eligible models and their summary are packaged under `src/python/kirlia/resources/`. A failed new candidate leaves the last eligible packaged model intact.

## Champions counterfactual planner

The pinned Showdown **Champions** engine constructs ephemeral positions from the observed active field, imported sets, and up to three explicitly labeled hidden-set hypotheses. It applies known HP/status/stages/volatiles, active or consumed items, abilities, screens, weather, terrain and speed control. It respects disabled moves, readable PP and modeled Choice lock. Possible opponent Mega stones/forms are hypotheses; confirmed Mega forms are facts. Own Mega suggestions are conditional on Mega still being available.

Damage calculations run the engine's move-type and damage hooks, including examples tested here: Liquid Voice/Pixilate conversions, Wise Glasses/Life Orb, burn, Body Press/Defense boosts, Flash Fire, screens, weather and spread reduction. Shown damage intervals cover considered stat/set scenarios and ordinary damage rolls; they are **not universal bounds**. They precede a new Mega evolution this turn, exclude ordinary random criticals, and multi-hit estimates are labeled per hit. Rollouts apply the actual Mega change. Unknown special history such as Last Respects/Rage Fist can invalidate a simple displayed estimate.

When the active field and own moves are sufficiently known, the planner shortlists up to 12 own paired choices and 8 opposing paired responses per set scenario, then simulates one turn with two seeds per pair. Previously active non-fainted bench members can switch; preview/import alone never establishes the brought four. Own bench members require four confirmed legal moves. Support moves and entry abilities participate through actual mechanics. Known bench status is restored as history rather than attempting to inflict a fresh status. HP/material, status, boosts and field utility form the evaluation. Ranking combines response-weighted mean utility and an adverse-response term.

The best three initial plans receive bounded second-turn refinement against two adverse initial replies, with up to four own and four opposing continuation choices each. Three scenarios add at most 288 continuation pairs. Expansion stops at forced-replacement boundaries. Future choices optimize each assumed set separately, so this is not a full hidden-information solution. The measured complete-field example took 2.51 seconds. Shortlisting, a hand-written value, uncertain sets, unobserved effects and unseen bench members constrain quality. No simulation changes the phone or a research session. Damage options without complete paired analysis remain conditional. A target picker constrains the selected move; earlier committed partner choices remain uncertain.

## Further work required for competitive strength

Evaluate end-to-end recognition against labeled match recordings; measure false identities, missed effects and latency. Complete selected-lineup/forced-replacement tracking and ability/item histories. Expand event/series-linked current action data with player/team/event separation. Evaluate calibration, switch prediction and joint actions. [The research report](TOURNAMENT_RESEARCH.md) records primary sources, the actual trained corpus, a rejected older-data transfer candidate, and the distinction between set learning and a trained value/policy.
