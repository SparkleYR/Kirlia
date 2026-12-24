# Frozen public actor portability and proof hydration (development only)

**Subsequent information-boundary correction:** the original portability, parity, Fire Boost outcome and initial worker controls used an authoritative-clone native legal mask. The 7aa native Imprison twin witness now demonstrates that probing can remove hidden unavailable choices (88 vs 98) even when the visible request is identical (98 vs 98). Thus all prior actor win/availability/worker parity metrics here describe historical oracle-menu-constrained studies, not fully public-only policy qualification. Exact native replay and mechanics/proof findings still hold for those recorded runs. The corrected product uses a new own-request raw menu, preserves raw aliases, accepts a real actor-only unavailable update at most once under original deadline, and has separate native controls. New strict research adapter: actor-visible-request.cjs::rank; see ../meta_ui_next/request-boundary/README.md.

The corrected trainer does not silently load the legacy native actor workers. This directory contains direct public-sample portability adapters, explicit proof hydration, and a dedicated 7aa-only async worker/controller. Every experiment is an owned native simulation with only the acting side's known registration/request and public spectator prefix used for hypothetical roots. The authoritative native battle is not changed by analysis. Existing source version and weight manifests are preserved.

## Evidence and limits

**Initial matched native portability.** Six held development archetypes, two fixed seeds (47011,53867), both physical seats, simple scripted continuation vs direct frozen actor: 48 games per native pin (96 total). All completed and independently replayed; both versions script 11/24, actor 15/24; actor computed 125/139, all 14 gated known active Fire Boost, no 3s overrun. Exact identical 48/48 raw command tapes and outcomes old vs new. Forty transcripts identical; eight Commander case transcripts changed under the corrected native rules. This does not validate old worker parity or general ladder strength.

**Actual old deployed actor parity.** Twelve additional source games on fresh predeclared fixed seeds (17771,46801), scripted trajectories independent of actor choices, 116 native move prefixes in both seats. Actual shipped old public actor computed 116/116. The first direct adapter computed 112/116, all four misses conservatively gate observed Fire Boost. 105/112 jointly computed raw/semantic choices exactly matched. All seven differences were Commander positions where the initial direct adapter excluded a native-legal swallowed target-slot alias that the deployed policy retained. Neither adapter changed its output when an actual opposing unrevealed Garchomp item changed Z↔Scarf under the same spectator/own-request prefix.

**Raw alias correction.** Replaying exactly those fixed prefixes with a separately versioned adapter preserving the old policy's exact legal raw command gave 112/112 jointly computed raw and semantic matches. Four known Fire Boost gate cases remain distinct; this is a repair check, not an independent efficacy test. Native control with same seed, Draco Meteor + Moonblast directed to the host explicitly vs a swallowed-slot alias, showed **129 vs121 host HP loss**, different board and public logs, fish loss 0, on both pins and both physical seats. So 'alias retargets' is not the same as transition equivalence. Never canonicalize raw target slots.

**Fresh corrected Fire Boost qualification.** Same six previously used development registrations, distinct locked seeds 30911/59231, both physical seats, 24/arm; all 72 native games complete and replay independently. Script 11/24; raw but Fire Boost-gated actor 16/24 (132/144 computed); proof-hydrated raw actor 16/24 (144/144 computed), no actor decision ≥3s. Across both sets of actor trajectories 28 prefix comparisons contained verified active Fire Boost proof; all 260 jointly computed unaffected comparisons selected exactly the same raw choice. Native corrected proof hydration thus improves availability, not the observed overall win total. No external new tournament holdout, no retraining and no broad ladder/strongest-engine conclusion.

**Product async worker verification.** On selected recorded corrected development prefixes of both physical seats (Commander and Fire Boost), 26/26 exact direct/worker raw choices, ten actual witnessed boost prefixes. Worst test cold end-to-end 1.964s. Additional native hidden Garchomp counterfactual and stalled worker timeout/no late-overwrite controls passed. The worker uses the same 7aa position proof module, no original Battle/opposing hidden state in worker payload, and preserves the raw legal mapping. The timed controller can retire an expired worker asynchronously after resolving a valid scripted fallback. These are implementation controls, not strategic outcome trials.

The optional next trainer actor mode is **not** a general recommendation of stronger policies, and the old trainer remains unchanged. Exact statistics and latency, raw matched records, proof/alias evidence and first attempt archives are in `evidence/`.

## Reproduce

First build both historical M-D runtime and separate corrected native runtime:

```sh
python tools/setup_simulator.py --regulation M-D
python research/meta_ui_next/setup_native.py
```

From repo root, fresh directory per run:
```sh
mkdir -p out/meta-actor-portability
node research/meta_actor_next/campaign.cjs run old out/meta-actor-portability/old-first
node research/meta_actor_next/campaign.cjs run corrected out/meta-actor-portability/corrected-first
python research/meta_actor_next/report.py out/meta-actor-portability
node research/meta_actor_next/parity.cjs out/meta-actor-portability/parity-first
node research/meta_actor_next/parity_recheck.cjs out/meta-actor-portability/parity-first
node research/meta_actor_next/alias_control.cjs
node research/meta_actor_next/campaign_fireboost.cjs run corrected out/meta-actor-portability/fireboost-first
node research/meta_actor_next/fireboost_verify.cjs out/meta-actor-portability/fireboost-first
node --test research/meta_actor_next/worker-controller.test.cjs
```

Manifests identify exact source files and model checksums from the frozen attempts. The recorded pre-integration arena source snapshots in evidence match the historical manifests; the final optional experiment launchers add only a later product route. These versioned source snapshots are archived provenance, not current launchers. Replaying saved tapes does not repeat timed decisions. No captured/live user match record appears in these files.


### Separate effects-v3 offline-only actor adapter

The earlier worker, actor-visible-request.cjs, source locks and outcome records remain unchanged. The next candidate uses worker-effects-controller.cjs (same frozen raw-choice/deadline controller with a separate worker factory), effects-sample.cjs and actor-effects-worker.cjs. The public-proof helper restores verified same-entry type and the spent Protean/Libero flag, and only singleton source-linked binding support; it never selects a latent duration/divisor world from multiple states. On ambiguity the current product falls back to the current visible raw menu, and the worker independently rejects ambiguous support. actor-effects-visible.cjs is a separate synchronous diagnostic for matching the new actual worker, not validated new policy labels. See [PUBLIC_EFFECTS.md](../meta_ui_next/PUBLIC_EFFECTS.md).
