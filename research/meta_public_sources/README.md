# Additional public M-D source availability and version audit

Offline research, checked December 24, 2026 UTC. The official [M-9 notice](https://champions-news.pokemon-home.com/en/page/884.html) specifies Doubles M-D. This does not grant a way to retrieve actual match logs or secret stat points.

## One new versioned aggregate sample: MetaRoll

**Usage data from MetaRoll (metaroll.app)**. Its [public API documentation and use terms](https://metaroll.app/api/v1/docs#using) describe the unauthenticated API and attributed use/caching. This research retains exactly one species response and its compact index, byte-for-byte; it does not create a mirror of its other species or retrieve game-client/private upstream endpoints.

* [Index](https://metaroll.app/api/v1/index.json): 748 bytes, SHA-256 `b19e7836bc44c8944a15c0a1904a5e25526bd8c6a795faeaa74e7e8c69db7d19`.
* [Garchomp](https://metaroll.app/api/v1/pokemon/garchomp.json): 18,881 bytes, SHA-256 `caf60e5ad7d67b466613370cdc80f30a6984c27187c1ea3de3b6a41285cacd2e`.
* Both identify API v1, capture **December 24 04:01:09 UTC**, compared to December 23 03:46:09 UTC, M-9 Doubles, 288 listed species, Garchomp rank 11. These are not 288 battles.

The provider calls its source in-game ranked ladder. Treat this as another **presentation of the same underlying official Battle Data population** as ChampionsBattleData, PokéGiner and MunchStats, rather than an independent sample. It presents 30 Garchomp stat-point marginal spread rows versus the previous provider's ten. No integer sample denominator or joint item/nature/move/SP observation is established. Provider-specific flags about form identification are not statistical confidence intervals. Aggregate matchup information also is not a trajectory. The following selected comparison is evidence about **source snapshots only**:

| Category | Dec23 ChampionsBattleData | Dec24 MetaRoll |
|---|---:|---:|
| Life Orb | 28.2% | 28.2% |
| Garchompite Z | 27.8% | 27.8% |
| Choice Scarf | 19.2% | 19.2% |
| Garchompite | 2.6% | 2.6% |
| Jolly | 37.0% | 36.9% |
| Adamant | 32.6% | 32.7% |
| Modest | 21.2% | 21.2% |
| Timid | 5.8% | 5.8% |

The earlier [dated provider CSV](https://championsbattledata.com/pokemon_champions_assets/battle_data/M9/23_12_2026/Doubles/Garchomp.csv) had ten displayed SP rows, each with Speed SP 32. The newer one has Speed SP **0, 2, 8, 23, 25, 28, 30, 32** among its 30 rows, so coverage of reported marginal Speed support is broader. This need not be a sudden metagame change: differing list truncation and capture dates are confounders. It provides no evidence linking a low-SP row to regular Garchomp, Mega Garchomp Z, Scarf, or a particular nature. No renormalization or multiplication of percentages, no assumption an equipped stone is activated in battle, and no deployment change.

The compact `metaroll-comparison.json` records precisely this scope and metadata. Verify the literal response bytes, reported support, and comparison offline:

```sh
python research/meta_public_sources/verify_metaroll.py --verify
```

An independently obtained and authorized **exact Dec23** ChampionsBattleData CSV can additionally be checked with `--cbd-csv PATH`; its required hash is committed. It is not redistributed here. Raw MetaRoll sample is restricted to source-audit purposes, not supplied to an inference pipeline. The release snapshot and freshness guard remain unchanged.

## Source lanes and access limits

| Public source | Verified or reported availability | Do not infer / decision |
|---|---|---|
| [Smogon Fall Seasonal R7 M-D](https://www.smogon.com/forums/threads/vgc-fall-season-2026-round-7-losers-only-now-reg-m-d.3792376/) | **New usable** public plain-ID Showdown Bo3 OTS replays, 2 complete series; see [separate audit](../meta_public_bo3/README.md). | No submitted joint action, hidden SP, qualifying rating or independent cartridge match claim. |
| [Showdown replay API docs](https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md) | Public plain replay-ID JSON; sampled M-D Bo3 index URL `https://replay.pokemonshowdown.com/search.json?format=gen9championsvgc2026regmdbo3&before=1798070400`; response SHA-256 `e0d9e44670621be3bc0a5ad14e5bd6eaa86ad61692fc3e3a6d95df20eb35b22c`, 51 rows, 17 numeric ratings 1000–1226, 34 absent. | None met 1500 rating floor; no top-ladder trajectory cohort inferred. Not a complete archive. Stop for missing/permission errors; no password/unlisted IDs, no user queries or private logs. |
| [PokéFeed meta](https://pokefeed.app/meta) | Public presentation of Showdown ladder aggregates & shared teams. Published team and game counts are different denominators. | No verified individual source IDs or sanctioned full log export identified in this pass. Same Showdown lane, not independent new matches. |
| [Pikalytics](https://www.pikalytics.com/meta) | Public combined ecosystem summary: presents simulator/replay, tournament registrations, and in-game aggregate lanes. | Do not pool source counts or equate displayed lead margins to exact paired M-D choices; no individual game provenance exposed by checked page. |
| [Pokémon Zone teams](https://www.pokemon-zone.com/champions/teams/) | Aggregates organizer sources including Limitless and pokedata. | Mirror/repost or repeated player teams may duplicate earlier source corpus. No independent sample established. |
| [MetaRoll Teams](https://metaroll.app/teams), [PokéOmni](https://pokeomni.com/en/sample-teams) | Public team sharing/paste collections, potentially original creator-specified SP when provenance verifies. | Mixed season, exact recreations and repeated organizer records observed; no independently verified creator-linked new complete registration obtained this pass. Do not assert that reconstructed SP are historical. |
| [Agent Rotom breakdowns](https://agentrotom.com/) | Public video-derived team summaries and source video references. | No stable machine-readable authentic turn log or verified full SP obtained; no video/media downloaded. |

Additional Limitless/Victory Road mirrors do not solve the action-label or cohort-independence problem. The previous frozen 25-event prior and its whole-team overlap audit remain the separate source of registered joint set facts.

**Best next data avenue:** organizer/competitor opt-in, explicitly published complete, paired registration and per-game replay exports, grouped by competition and account, with official regulation dates. Public videos are potential manual observer labels only with appropriate permitted access and careful ambiguity accounting. For strategic **counterfactuals**, use frozen, native offline simulations or independently authorized offline coach-reviewed cases; observed replay actions alone do not establish an optimal action. Do not retrieve private game endpoints, bypass password/CAPTCHA restrictions, expose real-player identities, or claim unobserved choices. No automatic data access in a battle.
