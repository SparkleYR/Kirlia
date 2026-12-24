# Preview-teacher independent source feasibility: no eligible real fit dyads

Research-only, checked 24 December 2026 at 05:11:37 UTC. The [teacher protocol](https://github.com/SparkleYR/Kirlia) requires two independent fresh mutually disjoint fit clusters for the 192-complete-game cost pilot; eventual design target 12 fit + 10 calibration (strict gate requires at least nine independent groups) + 8 actual assessment groups. This audit concerns **source material availability only**. No teacher games, outcome labels, fitting, confidence calibration, or held assessment were performed.

## Current prospective source envelope

A new bounded read of the [completed Limitless VGC listing](https://play.limitlesstcg.com/tournaments/completed?game=VGC&show=100&page=1) yields 100 newest-first dated rows, raw response SHA-256 `df50017a54a3dc91147f253cb5b448ef1f3017a552a904d0a7a8bc48b7f66290`. The oldest page row precedes Dec24, so it covers the sampled time-forward Dec24 start-date window. Only event metadata are extracted; no winning player, private game data, individual match history or pairing API is used.

Two newly completed listings after the earlier corpus frame are:

* Hatterene Series #17, December 24 00:00 UTC, nine entrants.
* Curry Champions #5, December 23 23:00 UTC, eleven entrants.

Both fail the pre-existing ≥16 entrant eligibility gate. A contemporaneous upcoming-event list is not a completed eligible registration source. The two larger Dec23 completed events (Alpensee #89 and Glory #4) already appear in the old frozen tournament prior. The older 15-player HeroicTitan event also fails the threshold. **Zero** qualifying prospective event groups are confirmed in this dated public source frame. This is not an exhaustive claim about every organizer worldwide.

## Why even the archival fit-only alternative is blocked

We investigated two same-date Dec23 24-player events not in the 25-event frozen prior. The public organizer details specify Champions M-D, BO3 and no stated special competitive restriction; both events have 24 public full teams. All 16 top-eight OTS registrations admit native legal witness builds in each separately pinned simulator, historical `362d3972...` and current candidate `7aa073fb...`. Items, abilities, natures, species and moves are actually registered; SP/IV are not presumed. Temporary HP-point validator witnesses are not historical observed points. Full bring-four scenario construction and detached teacher parity are separate unsatisfied gates.

| Event | Source standings SHA-256 | Previous selected registration (not merely source-frame mention) |
|---|---|---|
| [Pomelo Late Night Practice (M-D)](https://play.limitlesstcg.com/tournament/6b2a35eeef9304f9b97ab4e4/details) | `df887982aa0e290ddaea79bd4cb481aa8d1a9bf67e062cf8bdea2e255c5f8bbc` | `progress-6`, place 3 |
| [Tuesday Throwdowns #6](https://play.limitlesstcg.com/tournament/6b283612d5f70d6bd1a1d347/details) | `8a88b84695c59510281946327f6b21c6bc50fe0d67374e4729918578f6731466` | `progress-2`, place 2 |

Both the standings and details hashes match their original historical metadata exactly in `tests/fixtures/competitive/md-progress-holdout-v1.json` (SHA-256 `11f630230694a80be51ce75d2405746a302266fda16c2db89768320e687e216d`). Hence **both entire events are already consumed**. Even different players or rosters in those events cannot give independent fit groups under the preregistered event-disjoint criterion. Their 16 top-eight rows are all excluded (some additionally overlap accounts and base six identities). Preliminary screening against only the frozen 1,824 rows would have suggested up to one dyad; the historical selected-event audit proves this wrong. There is **no** real fit dyad to reserve, and no relaxing entrant, group or placement criteria to create one.

The broader exclusion scan uses only named source/identity and pretrial manifests: prior 1,824 registrations, previously selected real and synthetic roster panels and event IDs, the prior and current preview panels, actual late/early-regret source manifests, native roster qualification source metadata, VR identity-only metadata, and earlier public Showdown source groups. Hashes and selected source evidence are in `audit.json`. Native base-family six and provider-account keys exclude repeated known participants/teams; exact digest-compatible previous event/place rows recover more public account keys. Some older placings still lack exact source-cache input, and cross-provider identity/alias disjointness cannot be guaranteed. This limitation prevents a stronger independence claim, not the decisive exclusion of the two consumed events. No personal names or raw standings/HTML retained in committed artifacts; no outcome values consulted or generated.

## Implications and next permitted step

* Real fit-only cost pilot: 0/2 groups; shortfall **2**.
* Prospective full real design: 0 newly qualified groups; shortfall **30** (12 fit, 10 calibration, 8 assessment). Strict ≥9 calibration group coverage cannot be shown. Repeated seeds, policies, variants, leads, duplicate players and alternative teams within an event cannot supply missing independent groups.
* Synthetic source-linked legal stress rosters may be **cost-only** pilot candidates if independently shown disjoint from every named prior/held roster and provider mechanics/parity qualify. Do not claim official registrations, actor superiority, human match frequencies, learned model validity or actual competitive assessment from synthetic pilot. In particular don't consume future eligible real evaluation events to reduce compute uncertainty.
* At the next dated source snapshot, review completed ≥16-entrant public event listings with explicit unrestricted M-D rules and public complete sheets. Prefer organizer sources and account/event/family-six disjointness; record all rejections. Upcoming Dec25–Jan5 listings may mature, but neither completion nor eligibility is guaranteed. The [M-9 notice](https://champions-news.pokemon-home.com/en/page/884.html) defines M-D through the active season; verify future season mapping and regulation window separately. Preserve prospective grouping before any outcome labels, prevent overlap across both participants in every cohort, and stop when real independent source groups are insufficient.

## Reproducibility and optional future source check

The [Limitless developer API documentation](https://docs.limitlesstcg.com/developer.html) states that the ordinary tournament API can be used without an API key, subject to rate limits. This pass made one bounded completed-index request plus ordinary public organizer details and [documented standings GET](https://docs.limitlesstcg.com/developer/tournaments) for the two existing events. No private endpoints, pairings, credentials, high-volume scans, contacts or raw identity publication.

Offline index metadata check (cached index bytes only):

```sh
python research/meta_preview_source/index_check.py --cached-index CACHED_COMPLETED_INDEX.html --output out/index-availability.json
```

An explicit datestamped future availability check may use `--fetch-once` **instead of** `--cached-index`, during known regulation window, to a *new* output. It checks only one completed listing page; partial coverage, new format, HTTP errors, and candidates needing source qualification are not success. Never silently replace frozen sources or use this as a battle-time feature.

For the full frozen audit, pass the exact previously checked source caches and metadata-only manifests:

```sh
node --test research/meta_preview_source/audit.test.cjs
node research/meta_preview_source/audit.cjs TEACHER_SOURCE_MANIFEST_ROOT LAB_SOURCE_MANIFEST_ROOT EARLY_REGRET_TEAM_EXPORT EXACT_NEW_SOURCE_CACHE EXACT_7aa_SIM_ROOT out/preview-source-audit.json OLD_LIMITLESS_CACHE [MORE_EXACT_OLD_CACHES ...]
```

The historical simulator is pinned by the frozen corpus builder; set `KIRLIA_SIM_ROOT` as needed. Expected new source cache names are `index-page1.html`, `EVENT.details.html`, and `EVENT.standings.json`; all hashes in `freeze.json` must match. Named metadata roots must match original artifact digests; a future source epoch is a new audit, not an in-place modification. Old selected account recovery can also read the freshly verified archived standings cache. No game simulation or training invoked.
