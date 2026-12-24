# Does Kirlia need training against Whimsicott, or better search coverage?

**Finding:** on a native board where one ally last used Protect, the previous bounded survival reply set omits the opposing Encore into that ally's slot. The native simulator can execute it. This is a search-coverage defect in that offline selector, not proof that a neural model needs retraining or that Fake Out was the best move in a specific phone battle. The frozen public actor is a separate policy: it ranks commands without this response grid.

**Status:** new, explicitly invoked offline research challenger only. No default, phone, overlay, ranked adviser, data or model weights changed. The extra work improved results on two of four targeted event rosters, all on the **same seed/bring order**, and slowed final answers. Do not promote on this evidence alone.

## What the challenger does

1. Publish the unchanged warm actor decision first. Consider a refinement only on a supported public 2v2 move state on turns 1–3. Use one reconstructed opposing set per visible species from the existing public model; the verifier does not receive an opposing registration. No invented switch if no reserve is publicly known. One legal action is protected against an expired or incomplete search.
2. Keep a foe-targeted Encore **for each** currently visible opponent with a known, available-in-its-set last move, paired with partner damage. Keep a first-entry Fake Out against each plausible opposing target, again paired with partner damage. This is candidate coverage, not an order to use either move. Also retain a representative Tailwind, damaging reply, personal Protect and switch as available, and a Wide Guard plus damaging partner for a spread anchor. These are representative pairs, **not** exhaustive enumerations. The selector doesn't insert Encore into a hypothetical set that lacks it; an unobserved move or target changing this turn can still be missed.
3. Compare the actor and alternatives across the **same replies and native RNG seed**, including replacements. A candidate must improve the mean native board value at root and after a matched continuation without materially lowering the worst sampled value. The worker cannot override on a partial grid or later turn. Fixed single-roll, one-world screening is narrow; the short continuation and point-value thresholds do not prove competitive optimality. Known Ghost immunity is considered for ordinary Fake Out, but a listed candidate may still fail to flinch; the native simulator resolves effects, priority denial and target changes.

Native controls in both slot orientations reproduce Encore on the actual previous mover, Fake Out flinching a Whimsicott before its Encore, and Protect preventing that flinch. A no-longer-fresh user is not reserved; a Ghost alternative isn't picked for a normal non-Scrappy Fake Out. When both allies have last moves, Encore aimed at one does not stand in for Encore aimed at the other; both generated commands induce the corresponding native lock. A separate Pelipper control retains Wide Guard against a spread anchor. This is not evidence that Wide Guard was clicked or changed an actual recorded battle.

## Paired tournament panel

All four distinct archived M-D registrations in the existing [recovery](../tests/fixtures/competitive/md-recovery-panel-v1.json) and [progress](../tests/fixtures/competitive/md-progress-holdout-v1.json) caches that list **both Tailwind and Encore on Whimsicott**, plus a fifth event's Whimsicott with Tailwind but no Encore. These are a census of those two small caches, **not random top ladder teams**, not a new collection or unseen-by-all-Kirlia teams. Moves are listed on the cached sheets; unreported spreads were previously reconstructed. Each uses the practice six, both physical seats and seeds 7147/28397. Opposing brings intentionally lead Whimsicott and rotate its three partners, unchanged between arms; these are prescribed stress-test brings, not tournament play logs. **Seed and bring are confounded.**

| Independent event registration | Actor → challenger wins (4 per arm) with frozen opponent | With reactive opponent |
|---|---:|---:|
| [2nd/24, snow + redirection](https://play.limitlesstcg.com/tournament/6b283612d5f70d6bd1a1d347/player/gaergaeaf/teamlist) | 2 → 4 | 2 → 4 |
| [2nd/41, Farigiraf + Primarina](https://play.limitlesstcg.com/tournament/6b20c3070b0fde77631de8ba/player/lunarlooser/teamlist) | 2 → 4 | 2 → 4 |
| [5th/47, Regidrago offense](https://play.limitlesstcg.com/tournament/6b0f1e53ada8eea1c94d6fbf/player/unknown6666/teamlist) | 2 → 2 | 2 → 2 |
| [5th/67, Gholdengo + Glimmora](https://play.limitlesstcg.com/tournament/6ac16eeb245696afb351590c/player/sitrusc/teamlist) | 2 → 2 | 2 → 2 |
| [Negative control, 3rd/24, no Encore](https://play.limitlesstcg.com/tournament/6b2a35eeef9304f9b97ab4e4/player/blazekick/teamlist) | 4 → 4 | 4 → 4 |

**First campaign:** the opposing frozen actor actually used Tailwind in all 32 Encore-sheet games, **Encore zero times**. **Separate sensitivity campaign:** to exercise an opponent that recognizes openings, start from the same actor and preserve its partner's command; if its own native menu offers Encore, target an active foe publicly observed using Protect/Fake Out/other specified support or first-entry move, excluding an already locked target and known Dark targets against Prankster. No access to either the player's selected command or the player's hidden sheet. This probe was added after seeing the first opponent's low Encore use; identical scenarios, not more independent rosters. Native results: **8 actual Encore locks** vs the baseline and **6** vs the challenger. The reactive policy is a targeted probe, not an expert opponent.

| On the four Encore registrations | Frozen opponent: actor / challenger | Reactive opponent: actor / challenger |
|---|---:|---:|
| Wins / 16 per arm | 8/16 (50%) / 12/16 (75%) | 8/16 / 12/16 |
| Generic fallbacks; expired decisions | 0/89; 0/89 / 0/86; 0/86 | 0/86; 0/86 / 0/88; 0/88 |
| First answer median / p95, ms | 105/321 vs 116/299 | 98/296 vs 104/296 |
| Final answer median / p95, ms | 106/322 vs 144/1,073 | 99/296 vs 112/1,059 |
| Native choose calls, controlled decisions | 178 / 862 | 172 / 854 |
| Process CPU seconds/complete game (both controllers, native match and replay) | 4.12 / 6.53 | 3.94 / 6.59 |
| Completed grids; changed actor commands (challenger only) | 26; 8 | 26; 8 |
| Different opening / final result, paired games | 2/16; 4/16 | 2/16; 4/16 |
| Own Fake Out executions | 14 / 10 | 16 / 14 |

All 80 first-attempt native games (including the 16 negative-control games) finished and replayed identically on a second native instance. Three seconds and 480 native choices/decision in all arms with pre-warmed workers; 300 ms reserved before the hard cutoff for actor retention. CPU-affined Linux, Node v24.24.0; CPU times are not end-to-end phone latency. No generic fallback/expiry on either seat in these runs. Final p95 rose ~0.75 s on the confirmatory panel, while first answers stayed available.

Per-opponent paired effect +25 pp; exhaustive resampling of the **four roster/event blocks**, not individual games, gives descriptive 95% range **0 to +50 pp**. All four flips came from two rosters at seed 7147; no gain at the other seed/bring. The control tied and, strikingly, the public model still screened an Encore in two positions against this actual non-Encore team; hidden hypotheses are not confirmed moves. The trial changes candidate/reply coverage *and* adds a verifier vs an actor-only baseline; it does **not** isolate the causal contribution of Fake Out, Encore, switching or the evaluator. A defensible next comparison independently varies each feature at the same search cost across fresh rosters and crosses seeds with brings. No general esports-strength, training or live-device claim follows.

## Reproduce (standalone, no phone)

Requires the existing M-D runtime at revision `362d3972f02ecc7a1cf69de7d4415e37754202df` (`python tools/setup_simulator.py --regulation M-D`). No third-party accounts or source downloads needed after installing the runtime. From the repo root:

```sh
node --test --test-concurrency=1 tests/js/practice-support.test.cjs tests/js/practice-survival.test.cjs tests/js/practice-switch-entry.test.cjs
python tools/practice_support_report.py docs/evidence/md-offline-support-v1.jsonl.gz
node tools/practice_support_trial.cjs actor-new.jsonl recovery-trickroom recovery-top-3 recovery-tailwind progress-2 progress-6
node tools/practice_support_trial.cjs reactive-new.jsonl --reactive recovery-trickroom recovery-top-3 recovery-tailwind progress-2 progress-6
python tools/practice_support_report.py actor-new.jsonl reactive-new.jsonl
```

Each output file must be new. Original runs used one process per roster reserved to CPU 3, 4, 5, 6, 7 respectively, sequential arms with balanced order inside each roster. Alternate hardware may change real-time outcomes. The compressed evidence has scores, native replay digests, decisions/expiry and measured timings from **local simulations only**.

## Corrected projection replication and fresh-seed check

The preceding 80 games ran against the projection at **aff6f10**. After the separate [offline state repair](MD_PRACTICE_NATIVE_MECHANICS.md) (909e192: witnessed moves and native entry-action counting), all 80 original cells were run again. **Every public transcript digest matched its earlier counterpart**, not just the final wins. The patch fixes verified state defects; these particular seeds do not demonstrate a win attributable to that patch.

Then the same locked policies ran 64 more complete, replay-verified games against the reactive opponent: **new seeds 11483 and 59221 fully crossed with both bring orders, both seats, both arms, same four Encore registrations**. No fresh opponent population, no retuning, no extra default-policy changes, and no control team in this additional panel. The reactive opponent only selects its own legal commands in response to public events.

| Controlled side: actor → challenger | Wins | Actual enemy Encore locks | Generic fallbacks / decisions | Expiries | First median/p95 ms | Final median/p95 ms | Native calls | CPU seconds/game |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Corrected; frozen, original seeds | 8/16 → 12/16 | 0 → 0 | 0/89 → 0/86 | 0 → 0 | 100/331 → 100/243 | 101/331 → 111/911 | 178 → 862 | 3.76 → 5.85 |
| Corrected; reactive, original seeds | 8/16 → 12/16 | 8 → 6 | 0/86 → 0/88 | 0 → 0 | 91/350 → 101/373 | 92/350 → 102/1170 | 172 → 854 | 3.53 → 5.61 |
| Corrected; reactive, fully crossed **new seeds** | 21/32 → 26/32 | 16 → 12 | 0/176 → 0/168 | 0 → 0 | 106/301 → 100/353 | 106/301 → 120/1382 | 352 → 1583 | 4.11 → 6.42 |

**Fresh seeds:** +15.6 pp; four-block descriptive 95% bootstrap **+0.0 to +31.2 pp**. Actual different openings **3/32** and final results **5/32**. The challenger completed 48 comparisons and changed the actor command 14 times; it did not turn Fake Out into a default. Own executed Fake Outs: 32 → 26. All five additional wins came on bring order 1, across both fresh seeds. Order 2 tied. The added coverage was useful in some openings, not evidence of a universal Encore answer. No general esports-strength or model-training claim.

Per independent roster, wins out of eight per arm:

- snow + redirection: **4 → 6**.
- Regidrago offense: **6 → 6**.
- Gholdengo + Glimmora: **6 → 6**.
- Farigiraf + Primarina: **5 → 8**.

Seed/bring checks (out of eight per arm across four rosters and both seats): 11483, bring 1: 5 → 6; 11483, bring 2: 8 → 8; 59221, bring 1: 2 → 6; 59221, bring 2: 6 → 6.

Re-run the original trial commands above on the corrected tree. Then, for the disjoint-seed fully crossed run:

```sh
node tools/practice_support_trial.cjs fresh-crossed.jsonl --reactive --crossed recovery-trickroom recovery-top-3 recovery-tailwind progress-2
python tools/practice_support_report.py docs/evidence/md-offline-support-corrected-v1.jsonl.gz
```

Both evidence files contain only bounded simulated games, not private battle recordings. The report refuses to calculate results from a missing, duplicated or unreplayed scheduled cell. No phone validation was performed. The unmodified default actor remains in place.
