# Full-game preview plan racing (isolated development experiment)

This study is about **whether a pregame plan improves eventual outcomes**, not tactical damage overlays or the relative strength of learned actors. It does not enable active ranked/tournament assistance, device monitoring or external battle inputs. Nothing is promoted into the stable trainer.

## Frozen experiment

The source witness is the existing 25-event archived meta registration collection. Before any games, `seal.cjs`:

1. Selects real top-eight late (December 18/23) public M-D registrations using fixed archetype priority, placing and content digest. Rejects exact unordered six known among prior JSON fixture panels, repeated provider player key, repeated six, and more than three selections per event.
2. Removes all registrations at or after December 18, all selected six-species keys, and all selected provider player keys from the **new hypothesis corpus**. Earlier individual Pokémon sets may overlap deliberately; the existing frozen stock preview weights are not retrained or proven retrospectively group-purged. No source data after the cutoff informs the new conditional worlds.
3. Six eligible distinct groups were selected among 20 later eligible rows: Commander, Trick Room, rain, sun, priority/terrain and general. Independent late Garchomp-Z and snow choices were unavailable after the constraints. This is a time-forward *development* split from a previously inspected archive, not a blind external tournament holdout. The published registrations have no complete point spreads: all test spreads and any missing hypothetical spreads are deterministic legal imputations.

Every actual cell compares the unchanged stock preview with the same stock anchor plus the new race under 3-second and 18-second preview deadlines. For each focal roster index, the two opponent indices are +1 and +2 modulo six. Both physical seats, two locked real simulation seeds, different spread/registration-order variants and opponent bring/lead orders are tested. Opposing mode is pressure or reserve. The continuation policy is identical across arms; the preview challenger receives only the focal registration and public opposing names. It never sees the actual opponent sets or opening order.

## Different strategy from one predicted opening

- Generate five native stock-ranked candidate plans: stock, same leads/different backline, same four/different leads, different four and disjoint leads, plus another diverse plan. Thus both lead selection and four selection can change.
- For each public opponent roster, select high-overlap earlier registered donor cores; fill missing species from complete earlier observed individual sets, preserving item clause and native legality. Require four different full legal hypotheses with real Mega-core registrations. Unknown support falls back to stock, never a fabricated default opponent. These worlds are examples, not calibrated frequencies or exact reconstructed teams.
- Screen across 2 hidden worlds × 2 possible opposing lead/four plans with paired seeds and balanced seats. Different opponent continuation styles provide distinct pacing. Each candidate experiences the entire identical predeclared block. Every score comes from a **finished native game**; a censored or expired continuation is not replaced by a material evaluation.
- A candidate survives only with at least 25 percentage points of paired complete-game gain versus stock in this screen and no losing stratum by hidden world, opposing bring or policy. At most one candidate advances. Confirmation uses two different hidden worlds × two brings × two opposing policies/physical seats/independent simulation draws. Apply the same conservative gate. An incomplete block cannot justify movement from stock.
- The real battle uses a different truth set/spread and order, excluded from the planner inputs. No outcome is used to tune candidates, thresholds or budgets.

The continuation policy here is a deliberately inexpensive public-information tactical heuristic with several risk/switch/setup styles. It sees only its own native choices/stats plus public species/HP and field state. Each selected action is validated on an independent native clone (exact legal menu fallback). It has crude damage/speed estimates and ignores many observed opponent mechanics. This study isolates *preview* decisions under this shared policy. It neither evaluates strongest Kirlia actor-assisted search nor measures absolute competitive strength against humans. In the frozen native replay, repeated same-plan arms deliberately share one complete result; they are not independent simulations.

Timeouts retain the stock order computed before worker launch. The API's final promise includes worker teardown: measure both logical decision timestamp and actual return timestamp, including deadline overruns. Native command-call counts include completed rollout transitions only (not legality probes or partial work), so they are a lower bound. The worker's partial completed rows are progress telemetry, not a confidence claim.

## Reproduction

Requires pinned local M-D simulator (revision `362d3972f02ecc7a1cf69de7d4415e37754202df`), Node and the versioned registration corpus. Run from repo root on a dedicated CPU if comparing clocks. Example Linux commands (use an available fixed CPU rather than assuming 4):

```sh
node research/preview_plan_race/seal.cjs
node --test research/preview_plan_race/controls.test.cjs
node research/preview_plan_race/campaign.cjs seal
taskset -c 4 node research/preview_plan_race/campaign.cjs shard 0 1 research/preview_plan_race/out/first-attempt
python research/preview_plan_race/report.py
```

The source lock fixes the native pin, source/data SHA-256, two deadlines and seeds. Existing outputs are not overwritten. A failed/censored/interrupted cell remains a first attempt, not a retry or a silently omitted observation. Report every resolution and compare actual terminal score, changes, deadline reliability and grouped uncertainty. Preview budgets and continuation policy are fixed across matched tests. Correct native replay is separate from evidence of better decisions.

## Correction replication and timing adapter

The original frozen continuation heuristic queried `getStat(Atk|SpA)` outside of an attack context. Native M-D starter abilities **Blaze, Torrent, Overgrow and Swarm** can dereference a null move in those stat hooks. This generated failures in the original actual games and in hypothetical screen games. All original 24 first-attempt records (including failures) are retained, not replaced. The corrected continuation policy uses the public player's boosted, **unmodified** offensive stat and a conditional explicit low-HP starter ability factor for the matching move type. This is a rough move score, not exact damage; other ability/item stat modifiers are omitted from the score. Native battle outcomes still resolve all native mechanics. Because this deliberately avoids context-dependent stat events, even other players' approximate scores may change; the correction is a new full policy version, not a claim that one isolated failed case was repaired with every other move unchanged.

The entire same 24-cell grid was rerun on the same dedicated CPU4 with identical roster split, actual seeds, hypothetical generation, candidate choices, opponent styles, budgets and acceptance thresholds. No failed cell alone was retried. The two locks include the distinct policy hashes. Native regression controls verify the actual null-move hook for all four starter abilities and the original sun match in both seats.

The standalone `progressive.cjs::PreviewController` is a further **unpromoted** API study added after the frozen timing protocol. It immediately publishes a valid stock order, and only accepts a complete confirmed refinement at a current monotonic revision before the hard acceptance deadline. Revision snapshots are cloned; superseded or late workers never overwrite later recommendations, and neither the initial nor the final order awaits worker shutdown. A separate four-control test covers actual local preview, stalled teardown, superseded revision, invalid/incomplete scores and mutable caller requests. This adapter was **not** used to retrospectively improve the measured 3s or 18s latencies or claim any new wins.

### Preserved evidence

`evidence/panel.json` is the exact sealed prospective panel. `evidence/original-lock.json` and `evidence/corrected-lock.json` hold each campaign source/data hash. The compressed first-attempt archives contain only internally generated native decisions and spectator digests; no user recordings or live match data. Use `materialize_evidence.py original|corrected NEW-DIR` to restore rows for review, without running a decision policy. `verify_saved.cjs NEW-DIR` replays those rows using the appropriate frozen source and regenerated `out/lock.json`/panel. To reproduce the **original** campaign in a disposable checkout, use its retained `evidence/original-policy.cjs` in place of the corrected policy; verify all source hashes against the original lock, run `seal.cjs` and the campaign in a fresh output directory. Never overwrite either archived attempt series. The exact retained original source is evidence, not a recommended current policy.
