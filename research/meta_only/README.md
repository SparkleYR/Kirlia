# What “meta” means in this observer

This is a small, frozen, **offline** M-D registration prior for the battle engine. It is not a ladder scraper, a recommended-moves list, or a live opponent identifier. The normal application loads local JSON; rebuilding/research is separate.

## The Garchomp test

In **321 Garchomp registrations on accepted Limitless teams**, the most common single item was **Garchompite Z (118; 36.8%)**, followed by Life Orb (98; 30.5%) and Choice Scarf (72; 22.4%). Ordinary Garchompite appeared **once**. Among just the 28 Garchomp registrations on accepted top-eight teams, **Life Orb 10, Z 8, Scarf 6, Band 2, Vest 2**. Neither “usually regular Mega” nor “always Z” follows. The [Alpensee #87 sheet](https://play.limitlesstcg.com/tournament/6afff366ada8eea1c94ce8ca/player/nvboolbool/teamlist) is an example of an actual Modest Z set.

This matters to move order, not just naming. The pinned Champions dex has base Speed **102 / 92 / 151** for base / regular Mega / Mega Z Garchomp. Z gains **Levitate** on Mega Evolution. A Z holder may stay untransformed. A Scarf set may also outspeed a target but by a **different route**. Use the revealed form, observed battle state, move priority and active speed control before comparing speeds. Stat investment is not on the sheets; don't turn a listed nature into a single “correct Speed”. A faint, first move or failed Ground attack in isolation does not uniquely identify a stone.

**External tournament check:** per the organizer's [VR December Challenge #1](https://circuit.victoryroad.pro/tournament/vr-dec26) and [#2](https://circuit.victoryroad.pro/tournament/vr-dec26-2) standings, **21/43** and **24/45** visible Garchomp carried Z; each event also had two ordinary stones. The first event's winning team carried Z. The second-place or winning line of play is not inferred from a registration. All 532 rows were read (531 showed a full six). These event IDs and VR-originated sheets were **not directly ingested** into the joint prior. They are not a roster-disjoint or independent-athlete sample; see the overlap audit below. In #1, a registered Garchomp carried **Expert Belt**, absent in all 321 accepted Limitless Garchomp sets. “Not in sample” demonstrably does not mean “cannot happen”.

**Ranked is a different population:** on the Dec 23 M-9 Doubles [Pokémon Champions Battle Data](https://championsbattledata.com/) snapshot, Garchomp ranked 11th. Life Orb **28.2%**, Z **27.8%**, Scarf **19.2%**, ordinary stone **2.6%** are *separate source-reported item percentages* (no published numeric sample size). Z was second on this list, not first. The [small attributed context record](ranked-garchomp.json) contains the timestamp date, byte digest and selected entries, not a raw dataset mirror. Battle data provided by [Pokémon Champions Battle Data](https://championsbattledata.com/). It does not supply joint sets to the engine. PokéGiner and MunchStats reporting the same underlying in-game ranked population must not be averaged in as fresh samples.

## Where the data came from

* **Format:** [official M‑9 notice](https://champions-news.pokemon-home.com/en/page/884.html) confirms the ranked season uses M-D. The club events are separately verified by their respective event rules. M-C is not mixed in.
* **Frozen sampling frame:** the [source manifest](../shared_slate_holdout/panel.json) and [its selection logic](../shared_slate_holdout/panel.cjs) screened public completed Limitless VGC events from Dec 2–23, 2026 with at least 16 entries; removed previously studied/gimmick events; kept the first 28 candidates. Of these, 25 had matching rules and no listed special restriction. This is a convenience panel of **19 organizers**, not a random sample of global play. We use **all** usable registrations within it, not only the 12 prior experiment rosters. Evaluating on those 12 is not an unseen-roster test.
* **Inclusion:** one six-mon sheet per player per event, with at least one recorded match (including dropped players, not just finalists). All six must resolve to a complete species/item/ability/nature/four-move tuple and pass the pinned native M-D team validator. Of 1,910 organizer rows, **1,824** passed (196 top-eight). Excluded: 6 incomplete tuples, 36 unrecognized fields, 44 native rejections. These omissions, including some apparent typos or format ambiguities, can bias the distribution. No silent substitution. One HP point is used only to avoid the validator's zero-investment typo warning; neither that value nor a synthetic spread is ever stored as source evidence.
* **10,944** individual registered Pokémon, **188** dex base-species families, **2,720** distinct joint builds. Source JSON contains human names, not just IDs; distinct female/regional/form sets remain distinct in each family's list. No player names, ratings, or hidden EV reconstructions in the prior.
* **What's counted:** declared moves/items etc., not which four were brought, which moves were clicked, which Mega actually evolved, opponent skill, action probability or win rate. The same team or player may recur across events. Frozen dates, organizer, raw-source SHA256, per-event acceptance/rejection counts and public source links are in `observed-sets.json.events`.
* **Provenance by set:** `set.events` gives registration count per event; `topEight` is the subset placed 1–8. Inspect that event's public standings for the individual source team. A set count does not represent independently sampled players. No reads of student private logs, no weights and no downloads during play.

## Contract and uncertainty

`observed-sets.json` → `species[dex.toID(dex.species.get(name).baseSpecies)] = {total,topEight,sets}`. Regional/base form is **further conditioned on set.species**, not family alone. For example filter on Indeedee-F when observed, not all Indeedee. Each set has `{species,formOnMega,item,nature,ability,moves,sp,count,topEight,events}`. `formOnMega` is native dex lookup of that stone **on that exact registered species**, not a declaration the player evolved. `sp:null` always means **unreported**, not zero and not a guessed 32/32. Equal moves in a different team-sheet order are one set. Never mix marginal item/nature/move shares into an unobserved set and present it as registered.

The viewer may say “observed on X of N registrations”, **not** “X% chance you face this”. Recomputation on a public reveal can rule out established contradictions; if no observed sets fit, report unknown, not impossibility. “Cannot” must rest on a format rule that holds in the observed state. Items/moves not represented by the truncated recommendation budget or the prior remain possible where legal. Other providers’ ranked percentages must stay in separate, dated, explicitly attributed records; they must not modify this joint sample, the independent VR check, or their denominators.

**Recency and uncertainty:** Z share was 51/163 (13 events) on Dec 2–8, 38/89 (8 events) on Dec 9–15, and 29/69 (4 events) on Dec 16–23. `audit.json` lists each event's date, age at cutoff, Garchomp count, Z count and small-sample label. The cluster-resampled 95% descriptive ranges for pooled Z share are **28.88–44.41%** (events) and **26.34–44.59%** (organizers; 10,000 fixed-seed resamples). These describe variation in this convenience frame, not a confidence interval for the M-D ladder. Across all registrations, 9,086/10,944 (83.0%) had the same exact tuple observed in at least one other event. The rest did not; repeated teams/players and time overlap make this a source coverage check, not a prospective performance test.

## Reproduce

From the repository root, no external dependencies for the Python checks:

```sh
python research/meta_only/audit_prior.py
node --test research/meta_only/meta-prior.test.cjs
```

The dex test and full source rebuild require the pinned Champions simulator already built under `out/engine/md/upstream`, or `KIRLIA_SIM_ROOT` pointing to that compiled checkout (revision `362d3972f02ecc7a1cf69de7d4415e37754202df`). To independently reconstruct:

```sh
python research/meta_only/fetch_sources.py out/meta-source-cache
node research/meta_only/build_prior.cjs out/meta-source-cache out/rebuilt-prior.json
node -e "if (!require('fs').readFileSync('out/rebuilt-prior.json').equals(require('fs').readFileSync('research/meta_only/observed-sets.json'))) process.exit(1)"
python research/meta_only/verify_external.py out/vr-source-cache --fetch
```

The first script verifies each raw standings + rules digest before use. An upstream edit fails closed: obtain the exact existing archive or explicitly version a new prior; never quietly change a historical validation sample. For VR standings, a cosmetic HTML change prints a digest-drift warning; the verifier rejects any semantic evidence change. The external auditor never feeds VR item data into the prior; identical registrations across sources may still overlap. No evidence here establishes stronger in-battle decisions, better win rates or verified phone capture.

## Registration-conditioned belief experiments (separate research only)

`registration-teams.json` retains conjunctions that aggregation loses: six simultaneously registered builds on one published sheet. Each record has `{event,playerKey,placing,sets:[{family,index},...]}`, with each set resolved by `observed-sets.json.species[family].sets[index]`. The SHA binds the index ordering to the original prior. There are still exactly 1,824 teams; no new opponents added. Player keys distinguish **1,236 identical provider account slugs** (not certified unique humans). Event-disjoint evaluations should also exclude overlapping account keys and audit exact team overlap. Neither placing nor registration supplies an opponent's actual in-game bring order, item activation frequency, submitted move choice or hidden spread.

Rebuild using the same pinned public source cache (comparison includes all event and set counts):

```sh
node research/meta_only/build_registrations.cjs out/meta-source-cache out/rebuilt-teams.json
node --test research/meta_only/registration-teams.test.cjs
```


## Cross-source overlap: separate sites are not independent samples

We normalized all six registered species/items/abilities/natures and their four moves for the published top eight of each VR December Challenge. **13/16** whole teams occur verbatim in the accepted Limitless sample (8/8 of both top-four panels, 5/8 positions 5–8). This is a match of **public fields**; SP are not reported. Four already appeared at an earlier dated Limitless event, and most of the overlap occurs in the same/subsequent days. The matches are in different titled Limitless organizer events, not the two VR event IDs. None of the 16 VR display names matched the exact normalized Limitless registration name/account among these matching rows; handles and shared teams differ, so that is not proof of different players. We cannot establish whether the same individuals registered under another name, coaches shared teams, or some entries reposted builds.

Accordingly this is an external **source-specific descriptive item check only**. Never pool the VR and Limitless counts as additional independent observations, call VR exact-build evaluations blind using the full prior, or train on a validation team's later-dated repost. `vr-overlap.json` maps public paste URLs to matching Limitless event IDs and dates; the normalized signatures are hashed. A prospective validation should freeze the prior strictly before each held-out event and exclude whole-six overlaps regardless of registration source.

To reproduce the overlap (research only): use the two validation team's normalized top-four and ranks 5–8 arrays, produced by its VR public-sheet parser, alongside the same pinned Limitless cache. `vr_names.py` extracts a temporary local mapping from the cached VR standings HTML; only anonymous match counts are recorded:

```sh
python research/meta_only/vr_names.py out/vr-source-cache/vr-1.html out/vr-source-cache/vr-2.html > out/vr-names.json
node research/meta_only/vr_overlap.cjs out/meta-source-cache out/vr-names.json out/meta-verify-teams.json out/meta-replica-teams.json > out/rebuilt-overlap.json
```
