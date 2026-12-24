# What two Champions ranked-data sites can actually tell Kirlia v2

Offline/research only. Checked 2026-12-24 03:36 UTC. Scope: Pokémon Champions, ranked **Doubles**, season M-9, regulation M-D. The [official season notice](https://champions-news.pokemon-home.com/en/page/884.html) establishes the format/date (2 Dec 2026 02:00–6 Jan 2027 01:59 UTC), not the third-party numbers below.

## One underlying ranked-data source, not two votes

- [Pokémon Champions Battle Data](https://championsbattledata.com/): according to [the creator's description](https://www.reddit.com/r/stunfisk/comments/1uflr91/pokemon_champions_battle_data_is_now_online_api/), it reads the game's Battle Data menu by recording it and recognizing the screen. This is a third-party transcription of in-game aggregate data; neither an official API nor a set of Showdown replays. We verified the published rows, not the raw game screens or their accuracy.
- [Pokéginer](https://www.pokeginer.com/en/battle-data/): its publicly served fallback names Pokémon Champions Battle Data API on the Garchomp entry. It labels the source 9 Dec and the sync 10 Dec 13:01 UTC. Its 576 records refer to records, **not battles**. The static board interleaves Singles and Doubles. On the older static board Garchomp ranks #2 in Singles and #8 in Doubles. Its newer hydrated board need not match this fallback. Use it as a cross-check for format, presentation and units, not an independent sample.
- The [upstream API guide](https://championsbattledata.com/api_guide) distinguishes species rank from percentage. Its categorical shares concern a specified Pokémon/format; there is no species usage percentage, integer battle count, seeds, sampling frame by player rating, expert-only flag or win rate in the audited Garchomp rows. Team registration, ranked usage, and actually activated transformations answer different questions.

## Worked case: Garchomp has competing speed branches

The [dated 23 Dec M9 Doubles Garchomp CSV](https://championsbattledata.com/pokemon_champions_assets/battle_data/M9/23_12_2026/Doubles/Garchomp.csv) returned 2,763 bytes (SHA-256: `c736386da134a8476576eed66f009b6493537a1d7eb6b9e0d4ae9de2293a69e0`), 52 data rows. The [readable Pokémon profile](https://championsbattledata.com/pokemon/garchomp/) is rolling/current, not pinned. The guide specifies that after a season is archived dated CSVs may disappear; then query the dated JSON API, filter to this exact day and compare row values (JSON will not have the CSV checksum).

| Within Garchomp's item ranking | Held item | Reported share |
| ---: | --- | ---: |
| 1 | Life Orb | 28.2% |
| 2 | Garchompite Z | 27.8% |
| 3 | Choice Scarf | 19.2% |
| 7 | Garchompite | 2.6% |

Species rank #11. Mega Z is well supported and far ahead of ordinary Mega's stone on this ladder snapshot; it was not a majority item or #1 here. These are **item marginals**, not chances of a given turn's transformation, Speed, or attack. Do not renormalize only these four. Do not compute confidence intervals from 52 (row count), 576 (records), ranked positions or a guessed sample size.

- File structure: 10 rows each for move, held item, teammate, nature/alignment, and stat-point spread; two ability rows. Each stat-point row gives one actual six-stat allocation; it is not paired to a nature, move, item or ability. In this file teammate positions are ordinal and have no percentages. All move percentages need not sum to 100; a Pokémon has several moves. Abilities are base-form usage in this example, not a reason to omit a form's transformed ability.
- Do not use the [API form metadata](https://championsbattledata.com/api/metadata/garchomp) `spe` field as native base Speed: it reports 122, 112 and 171 for base, ordinary Mega and Mega Z respectively. The corresponding base Speeds are 102, 92 and 151. [Pokéginer's Z form card](https://www.pokeginer.com/en/pokemon/garchomp-mega-z/) explicitly distinguishes 151 base from 171 neutral level-50 preview and identifies pure Dragon + Levitate. Use the versioned native mechanics to determine battle Speed: nature/points, item, transformation, field, priority and tie order. A stone is an eligibility signal; pre-transformation and post-transformation must remain distinct.

## Integration and evaluation

Use a dated per-species prior for *coverage* (retain meaningful speed-changing choices), distinct from observed joint builds in tournament sheets. Once a held item, actual transformation or other consistent evidence is revealed, apply mechanics to the matching legal worlds; never force Mega Z or infer Scarf from a single ambiguous order. Preserve an unknown/out-of-covered-meta state rather than equating rare with mechanically impossible. Dated snapshots may describe overlapping populations; do not pool days or give Pokéginer new independent weight. Any standings-based or held-out evaluation must use priors dated before the matches being scored, or explicitly label a retrospective analysis.

Battle data provided by [Pokémon Champions Battle Data](https://championsbattledata.com/). [API rules](https://championsbattledata.com/api-rules/) permit attributed application use and reasonable caching, not a permanent mirror/archive or standalone redistribution service. Do not commit the raw upstream response or advertise official endorsement. No network request during a simulated battle. No competitive or tactical improvement is established by this source audit.
