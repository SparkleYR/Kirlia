# Public M-D Bo3 OTS / early observed action diagnostic source

Research-only source audit, not encounter generator, learner, policy, completed-game outcome dataset, or strength benchmark. Checked December 24, 2026 UTC.

[Smogon VGC Fall Seasonal 2026 Round 7](https://www.smogon.com/forums/threads/vgc-fall-season-2026-round-7-losers-only-now-reg-m-d.3792376/) specifies M-D doubles best-of-three, same team within round, with required posting of replays. The organizer permits agreed cartridge play but the accepted replay sources themselves are **Showdown simulator** games. Web-indexed organizer rules and links were read; direct organizer HTML timed out, so its raw digest is explicitly unknown. This is not an official Pokémon Champions online-ranked/tournament export.

Selection rule: three full three-link plain-public-ID same-post groups found in the organizer thread; no score/result-based selection, no random sample claim. Exclude all password/unlisted suffix links outright; never strip the suffix. Follow the [documented public replay JSON interface](https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md), only the nine explicitly selected standard public IDs, with bounded serial ordinary anonymous GET requests. Stop on HTTP 401/403/429. Raw logs and player names are not retained; output source IDs, exact response hashes, timestamps, same-provider normalized account grouping digests, actual factual sheet fields, and resolved public event labels. No chats, hidden requests/inputs, or winner/outcome field are exported.

## Findings

* Six of nine inspected links pass strict checks; three SmogTours links in post17 fail player-seat metadata reconciliation and are excluded, without a permissive parser fallback.
* Six complete public replays form two Bo3 series (post6 and post10): four account keys and four distinct exact registered sheets, stable sheets for each account across the three games. **One source event**, not six independent events.
* 12/12 seats have both six preview identities and full public open team sheets listing exact species, item, ability, nature and four moves. Blank SP and IV fields are explicitly null. Each six-sheet passes native legality under the historical `362d3972...` and separate corrected `7aa073fb...` revisions (one temporary HP-point validator witness; never part of the observed sheet).
* 12/12 seats have two observed opening species, ordered by active slot A/B rather than log line order. 11/12 seats publicly reveal exactly four distinct unambiguous registered species by game end. The other provides a lower-bound bring set only; no fourth Pokémon is inferred.
* Early observed events: initial switches and turns 1–3 public moves, switches, visible form changes, denials and faints. A move's logged target/recorded spread slots are not necessarily the originally selected target (redirection, indirect calls, etc.). A resolved switch may have been forced; failure to observe a move does not establish what was selected. No submitted legal-menu actions, hidden information, outcome labels, counterfactual quality or actual game-platform timing.
* No accepted replay rating is published. Do **not** describe the games as top-ladder, esports elite, Champions cartridge, or a new ladder usage sample.

## Conservative overlap screen and reservation

`overlap.cjs` compares exact six-sheet keys, ordered-independent species six and broader base-species six versus the 1,824 complete Limitless registrations from 25 events, and exact base-six versus named previous/selected roster panels and the sealed prospective early-regret export. It also checks previous seven public Showdown account keys and conservative normalized public Limitless slug/display-name text collision indicators (potential overlap, not proof of cross-provider identity). No player name output. Source bytes verified. Prior panel hashes and exact historical/current simulator pins are in the audit. Same-provider aliases and cross-provider identities cannot be guaranteed from text alone. Prior individual set reuse is not full-team independence.

**Reserve only post6 as a retrospective observed-label diagnostic** after predictions are locked, not as a training example or competitive held-out win test. It passes every named screen: two accounts, two new base six identities, three dependent games. Post10 is disqualified for a base/form six shared by five registrations from three frozen prior events and the new prospective early-regret panel (both facts detected without reading any score or outcome). Exact six joint tuple matches in prior are zero for both series, but exact build differences do not make roster families independent. The audit deliberately excludes the entire affected series rather than keeping the opponent's row. All audited seats are retrospective (games Dec12 precede frozen corpus Dec23) and from the **same** organizer event. Event-level independent assessment is therefore impossible here.

Never feed `observed-labels.json` or later bring observations into preview features, opponent hidden worlds, or early-turn search. Future diagnostic assessment first freezes public preview/observations appropriate to each turn, then joins labels offline; only count observable coverage, not decision quality. Any cutoff, mapping, or evaluator development needs different events. The tiny three-game reservation licenses no prevalence or win-rate claims.

## Reproduce

Offline controls (no network):

```sh
python -m unittest discover -s research/meta_public_bo3 -p test_collect.py
```

The source-catalog and derived labels are committed separately. A manual, consent-respecting repeat of the **same nine public sources** to a new temporary output directory (no automatic battle-time downloads):

```sh
python research/meta_public_bo3/collect.py --fetch --output-dir out/recheck-public-bo3
```

Check original versus re-observed raw source hashes; if a source has changed/disappeared or access fails, record it as a new version or exclusion rather than overwriting the frozen artifact or trying private paths. The overlap audit additionally needs the old byte-pinned public Limitless source cache, sealed early-regret roster manifest (exact SHA recorded), VR factual normalized sheets directory, and the exact 7aa simulator candidate built independently of the historical simulator:

```sh
node research/meta_public_bo3/overlap.cjs PINNED_LIMITLESS_CACHE EARLY_REGRET_SEALED_MANIFEST VR_NORMALIZED_SHEETS_DIR EXACT_7aa_SIM_ROOT out/recheck-ots-overlap.json
```

The historical simulator must be the original prior's exact native pin. Its location can be set with `KIRLIA_SIM_ROOT`; dependencies must be built for each pin. No outcome or private logs required. `overlap-audit.json` is the frozen audited result, including hashes, strict screen results and disclosures. Do not use this audit as evidence of general M-D competitive strategy improvement.
