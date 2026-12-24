# Frozen M-D corpus freshness and provenance guard

This is an **offline dataset-preparation/review command**, not an advisor, live refresh, background downloader, UI feature or battle API. It checks the existing separate research corpus without editing it.

## Current checked finding

As of **Dec 24, 2026, 04:23 UTC**, [official M-9 ranked announcement](https://champions-news.pokemon-home.com/en/page/884.html) confirms season M-9 Doubles uses M-D. The [M-D regulation notice](https://champions-news.pokemon-home.com/en/page/878.html) gives the longer regulation interval. The [provider's documented API](https://championsbattledata.com/api_guide) rank slice still reports generation Dec 23, 21:55:59 UTC; a single latest daily Garchomp metadata probe points to **Dec 23**, not Dec 24. No new dated observation verified. One checked species is not proof all species have identical capture times. MunchStats' public Rillaboom timestamp remains Dec 23 14:05 UTC; Pokéginer's public fallback is Dec 9, synced Dec 10 13:01 UTC, as source-specific context only.

Battle data provided by [Pokémon Champions Battle Data](https://championsbattledata.com/), unofficial. Its [API rules](https://championsbattledata.com/api-rules/) permit attributed application use, not a bulk mirror. The scoped check fetches only tiny official notices, a ranking slice of one and a bounded latest-day metadata response for one species, retaining only date/source/hash metadata. A larger per-Pokémon endpoint was rejected by the size bound during reconnaissance; the focused documented daily endpoint returned ~15 KB. No full cohort was redownloaded. A newly generated ranking index alone is not a newly dated observation.

The frozen corpus is `md-m9-2026-12-23-r1`. At the checked UTC cutoff it is one UTC civil day old, passes the local daily recency and sampled metadata gate, and the tournament registration cutoff is recent. It has **not** been certified as the absolutely latest synchronized source for every species. The next condition for preparation is a genuinely later documented daily date, a source digest/semantics change requiring review, or a new official season/regulation boundary. Do not invent updated observations.

## What the guard verifies

* Exact SHA256 for **14 versioned corpus artifacts**: sealed registration frame, joint set counts, whole-team registration references, source audit/overlap, dated ranked context, gap/native legality and summary, source-separated cross-check, selected marginal catalog, public simulator trajectory manifest, and official rule/native migration audit. The Git versioned manifest is the trust anchor, not an external signature or security certificate.
* Internal binding between prior hash, 1,824 team references, dated gap/native study and selected marginal fact catalog. Exact event rule/standings digests agree with the archived frame. Every accepted event must be explicit M-D, unrestricted and inside the verified regulation period. The date of each ranked source is inside the verified M-9 and M-D time windows, with no hidden sample denominator or false joint-set claim.
* If the existing local Limitless raw source cache is explicitly supplied, verify all 50 exact public standings/rules archives byte-for-byte. **At this recorded check: 14/14 artifact hashes and 50/50 raw source hashes verified**, no errors. Without the raw archive option it truthfully reports only local integrity/internal source bindings, not external byte revalidation.
* Every selected marginal fact must still have an identical positive displayed source label (name, rank, reported percent) absent from exact-species prior labels. Missing percentages are unknown, and displayed 0/0.0% is rounded-or-exact-zero unknown, never a guaranteed impossibility. Invalid values fail the guard. No renormalization or invented category joins.
* One ranked population group covers ChampionsBattleData, MunchStats (separate in-game transcription) and Pokéginer (provider-attributed fallback). They are **not three independent groups of games**. Tournament and simulator sources remain distinct provenance lanes; Victory Road source sheets overlap Limitless registrations, so they are not independently pooled or treated as independent athletes.

## Recency and regulation boundaries

Use timezone-aware timestamps converted to UTC. Date-only observations mean a UTC calendar day, not local midnight and not a precise data-capture instant. The official window ending at 01:59 UTC is represented as ending exclusively at 02:00 UTC.

* **M-9 official season:** Dec 2, 2026 02:00 UTC through Jan 6, 2027 02:00 UTC exclusive.
* **M-D regulation:** Dec 2 02:00 UTC through Mar 3, 2027 02:00 UTC exclusive.

After the season ends, the regulation's longer window does not prove an unverified next season's ranked mapping. Do not treat M-10 as M-D automatically. Date-only metadata straddling a window boundary (e.g. Jan 6) needs exact timing or new official notice. A changed official notice digest merits review, even if cosmetic; never quietly overwrite a historical corpus based on a later version.

The explicit local review policies are ranked age **0–1 UTC civil days**, registration frame review after **7 days**, and metadata-check validity **24 hours**. These are project convenience thresholds, not provider publication guarantees or rules of battle. Historical integrity remains separate from recency. A historical corpus can be correct for its stated date while stale for a claim about the present. If metadata is missing, older, future-relative-to-evaluation, wrong season, wrong regulation, wrong format, wrong upstream, or newer than frozen date, report it; do not claim the frozen data is current. Availability may be unknown because the optional metadata check is old, even if all local hashes pass. No auto-networking.

## Use and reproducibility

Default guard performs **no network**. It returns JSON, including short truthful source label, exact integrity status, official windows and recency status. Exit 2 for local/raw integrity failure. Historical stale evidence can still be read; optionally exit 3 with `--require-current` when the sampled recency/availability gate fails.

```sh
python -m unittest discover -s research/meta_freshness -p test_guard.py
python research/meta_freshness/guard.py --now 2026-12-24T04:24:00Z --latest research/meta_freshness/latest-observation.json --require-current
```

With the already cached Limitless public sources add `--raw-limitless-cache PATH`. The committed `check-result.json` used that option and exact UTC cutoff. On another machine without that cache compare report integrity and metadata, not raw-cache status. No source cache paths are required for the offline trainer itself.

For an explicit **manual dataset preparation** metadata check while the verified M-9 window is still active:

```sh
python research/meta_freshness/check_latest.py --prepare-metadata --output out/latest-meta-observation.json
python research/meta_freshness/guard.py --latest out/latest-meta-observation.json
```

This helper first verifies the known official notices; stops before provider access if they changed or the known season/regulation expired. It checks only documented public URLs, bounded response sizes and exact provider scope. HTTP/rate/permission failures stop without retries. No auth, fallback private endpoints, background refresh, downloads or version changes during a battle. A subsequent operator may explicitly prepare a *new version* of the source dataset and manifest, re-run source/native/held-out audits, and review before adoption. Do not change a pinned hash merely to silence an integrity failure.

UI integration if desired: a tiny **M-D / M-9 Doubles; source as of 2026-12-23 (UTC date)** label (source attribution where ranked facts are shown). Never say “latest” during a battle just because a data file is installed. A single sampled metadata probe can support the local recency gate, never the stronger claim all external species and providers are latest. No production observer code changed here.
