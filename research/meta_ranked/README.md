# Ranked marginal evidence: where the joint registration prior has holes

Offline research only, 23 December 2026 snapshot, Pokémon Champions Doubles season M-9, M-D ([official season notice](https://champions-news.pokemon-home.com/en/page/884.html)). No active opponent lookup or deployed policy change.

## Source and permissions

Battle data provided by [Pokémon Champions Battle Data](https://championsbattledata.com/), an unofficial provider. Its [API guide](https://championsbattledata.com/api_guide) documents season rankings and dated public CSV/JSON battle-data records; its [usage rules](https://championsbattledata.com/api-rules/) allow attributed app research/use but prohibit standalone dumps, bulk-redistribution services and permanent mirrors. This is deliberately a small derived coverage audit; no provider raw CSV, portraits, moves table dump, account data or permanent API mirror is committed. We fetched one narrow ranking index and one public dated file per selected species, serially with a one-second gap, without credentials or bypassing restrictions. The program stops on any HTTP error; only a connection timeout has one bounded cooldown/retry. No data download occurs in the offline practice app.

The selection is top 40 reported Doubles ranks plus #41 Talonflame, #43 Camerupt, #45 Venusaur and #49 Volcarona for additional speed-control, Trick Room, sun and redirection coverage. This covers the requested major M-D cores: Mega-capable species, Tailwind, sand, snow, rain, sun, Commander, screens, setup, priority and defensive/support Pokémon. This is a rank-filtered sample, not random games, not a percentage of all teams and not a complete species/form table. Base, regional and sex forms remain separate by canonical species label. For example Basculegion-F and non-curly Tatsugiri ranks outside the selection are not supported by copying their base-form marginals.

## Results (44/44 successful sources)

All 44 date-pinned species CSVs matched their position in the Dec23 21:55 UTC ranking index; 0 failed sources.

| Displayed marginal category | Covered by exact-species joint tournament prior | Absent labels |
|---|---:|---:|
| Moves | 409/440 (93.0%) | 31 |
| Held items | 229/440 (52.0%) | 211 |
| Natures | 214/440 (48.6%) | 226 |
| Abilities | 72/95 (75.8%) | 23 |

The 491 absent labels **all** admit at least one native-legal single-field witness against an actually registered set, with the caveat below. These are counts of displayed labels, including rounded zeros, not frequency-weighted coverage. Among the retained (up to three per species/category) missing examples there are at least 28 move, 111 item, 124 nature and 22 ability labels with explicitly positive displayed percentages. No inference about the full positive-gap total follows since the rest of the numeric rows are intentionally omitted from this compact audit.

The pinned dex identifies 23 displayed applicable Mega-stone options; **all 23 already occur in the joint prior**. Thus the main missing coverage is not the existence of a particular Mega stone but varied hidden items/natures/spreads and some relevant attacks. All 440 displayed stat-point rows are within legal per-stat 0–32 and total ≤66. Forty of 44 species have more than one reported Speed point value across the displayed spreads; 31 show a zero-Speed investment, 35 show 32 points (the groups overlap). The tournament source has no reported SP, so no SP pairing can be confirmed from it.

Examples of positive displayed move/item gaps, each also with a native witness: Regice Leftovers (8.6%), Armarouge Scorching Sands (7.6%), Gengar Focus Sash (7.5%), Grimmsnarl Scary Face (7.5%), Latias Stored Power (7.3%), Staraptor U-turn (5.5%) and Choice Scarf (5.1%), Tyranitar Earthquake (4.9%), Salamence Heat Wave (4.1%), Pelipper Rain Dance (4.0%). These are species-conditioned single-category source numbers, not likelihoods for specific jointly observed matchups/turns.

## Contract

`gap-study.json` stores per-species source URL, date/rank, raw digest, category row counts, count of displayed marginal labels present in **the exact species** in the 1,824-team public tournament sample, complete *derived gap names*, and at most three leading gap examples per category. It also records one leading displayed value per category, selected timing/Mega item context, one reported SP spread, the set of Speed point values in the displayed valid spreads and the number of rows with numeric percentages. It does **not** replicate each category's raw list or store complete ranked team builds.

`native-gap-audit.json` resolves the names using the pinned Champions dex and asks a narrowly defined native legality question: does at least one originally registered set admit the missing field when changing only that field? For a move, try replacing one slot of an existing four-move tuple. The original unknown SP are not filled in; one generic HP point is used solely to satisfy the native set validator's zero-point typo warning. No constructed set is persisted or presented as actually played. A witness shows **possible legal single-species construction**, not a full legal six, item-clause compatibility, a selected move or a real item/nature/move joint distribution. A missing witness means *untested or unknown*, not illegal.

Mega mappings come from the native stone on that exact species; pre/post base Speed and Mega ability remain distinct. Selected item rows also flag Choice Scarf, Iron Ball, move-order items, and possible conditional consumption effects. E.g. seeds or White Herb are not automatically active Speed modifiers. The native duration flag on Terrain Extender, weather rocks or Light Clay is conditional on the actual relevant field effect.

Every percentage is the provider's displayed *individual category* marginal, with no numeric sample size. Teammate ranks need not have percentages. Multiple move percentages need not sum to 100%. Item/nature/SP categories are truncated; absence does not mean zero, displayed 0.0% may reflect rounding or exact zero, and no cross-category probabilities follow. Do not multiply these values, join the three popular marginal labels into a synthetic “observed set”, renormalize a truncated top list, assign hidden SP from a revealed item, or average this ladder data into organizer registration counts. Lower-rank gap names without retained positive percentages are diagnostic only, not positive-frequency evidence.

## Cross-provider check

[Cross-check record](cross-check.json) holds selected comparisons, not additional independent counts. [MunchStats methodology](https://www.munchstats.com/about/) says its own capture reads the same game's public Battle Data screens. Its [Rillaboom Doubles page](https://www.munchstats.com/champions/doubles/Rillaboom) on 23 Dec 14:05 UTC exactly agrees for visible Grassy Glide 97.8%, Assault Vest 78.6%, Terrain Extender 0.2% and Adamant 88.6%. The Garchomp sources disagree slightly on Life Orb (28.2 vs 28.3%) and Scarf (19.2 vs 19.1%) but agree Z 27.8% and regular stone 2.6%. These are different captures/transcriptions of the same ranked population, not twice as many games.

[Pokéginer's public Battle Data fallback](https://www.pokeginer.com/en/battle-data/) explicitly attributes its displayed records to Pokémon Champions Battle Data API; its source date is **Dec 9** and site sync Dec 10 13:01 UTC. It shows Heatran at #2 and Sneasler #3, unlike the later snapshot. Regidrago's older listed item alternatives include Scarf and Iron Ball. Useful recency/coverage comparison, not same-date percentage replication; 576 visible provider records are not 576 battles. No private workspace or sync backend was accessed.

## Practical consequences

* **Terrain cannot be assumed five turns because Extender is absent in registered sample.** Rillaboom Terrain Extender is listed with positive 0.2% in both ranked presentations and never occurs in the accepted exact-species joint sheets; Indeedee-F's Extender is listed at 3.1%. Treat duration as unresolved until direct observation or a known item/expiry determines it.
* Garchomp's ten ranked-displayed SP spreads all report 32 Speed points, but those spreads are not joined to an item or nature; Z 27.8%, Scarf 19.2%, regular stone 2.6% and base-not-evolved are separate hypotheses. Do not force a single Speed or form based on frequency. In non-disclosed worlds, plausible native envelopes and observed evidence remain necessary.
* Regidrago Scarf 20.5%, Iron Ball 1.4%, Quick Claw 0.3%; reported SP list supports 0, 22, 32 speed points independently. Scarf and the slowing item imply opposite order changes; Quick Claw is not a Speed stat at all. Froslassite 99.7% still is not a confirmed transformation. Fury over an unexpected speed inversion cannot justify replacing all base or alternate cases with a Mega.
* Mainstream moves may be well represented in organizer sheets while the tactical hidden-item/priority/terrain/Speed alternatives are underrepresented. Candidate coverage should retain strategically distinct, mechanically legal exceptions even when rare. But an unobserved combination stays an uncertain scenario, not a promoted learned opponent set.

## Reproduction

No network for local controls:

```sh
python -m unittest discover -s research/meta_ranked -p test_study.py
node --test research/meta_ranked/native_audit.test.cjs
node research/meta_ranked/native_audit.cjs research/meta_ranked/gap-study.json out/rebuilt-native-gap-audit.json
python research/meta_ranked/report.py
```

Native controls require the previously pinned compiled M-D simulator, or `KIRLIA_SIM_ROOT` pointing to it. To verify every source digest while the exact dated CSVs are still available, use `python research/meta_ranked/study.py --verify-existing research/meta_ranked/gap-study.json`. That is a research-time network operation, not a startup step. For a strictly new study use `--fetch --output out/new-study.json` only while the ranking-index generation date is the same. Later data/version changes must version a new sample. If the season is archived and direct dated CSVs no longer served, the documented dated JSON API can support a separate semantic comparison; do not silently compare new formats/dates as byte-identical. The raw responses are not retained, so unavailable source files cannot be reproduced from this repository alone.

## Next data options

Collect permitted actual-game completed practice observations to learn which four were brought, sequence of decisions and outcomes; official publicly listed tournament video metadata supports manual replay annotation, not bulk media extraction. Use native exact legal decisions and controlled offline rollouts for counterfactuals. Use held-out whole-registration conditions and disjoint chronological cohorts for priors. Expand ranked coverage to additional *explicitly separate forms* or uncovered archetypes only when a new, bounded date/version audit is justified. No retraining, live integration or competitive win-rate claim is justified from this gap count alone.
