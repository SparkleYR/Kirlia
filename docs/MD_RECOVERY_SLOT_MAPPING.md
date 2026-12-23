# Diagnosing a semantic actor dropout (standalone M-D)

A worker returning quickly is not proof it supplied an accepted native action. The completed 48-match recovered lifecycle cohort recorded the following first-valid service and fallback evidence:

| Route | Accepted / all move decisions | First-valid p50 / p95, ms | Warm completed positive-native fallbacks | Actual deadline fallback |
|---|---:|---:|---:|---:|
| Stock actor-first | 115 / 123 | 131 / 469 | 7 | 1 |
| Stable lifecycle actor-first | 118 / 125 | 139 / 403 | 7 | 0 |

All 15 fallback turns were ordinary public states and retained a public-rule choice. They had two observed native calls each, not zero-native stalls. Fourteen returned a completed worker response before the deadline, on warm workers, in approximately 19–54 ms. The one remaining stock fallback (top-4, seed 60317, trainer, turn 4) actually expired around 3,000 ms after cold dispatch at 2,684 ms; its two-call count is a lower bound. No recorded worker error or max-choice stop accounts for these 15. The original compact journal did not contain candidate mapping events; `actor unavailable` by itself lacked causal attribution.

## Direct reproduction, never rescored

Three fresh unscored local stock-controller matches independently replayed through the actual standalone entry point. Every fresh terminal transcript hash and actor command fingerprint matched the originally archived complete game. At the specified turns, a separate diagnostic ran the original public actor on an independent reconstruction of the exact present public state.

| Public registration / seed / pilot | Turn | Living own native slot | Completed actor slate | Exact existing native map | Diagnostic match ignoring slot only |
|---|---:|---|---:|---:|---:|
| recovery-top-3 / 61031 / trainer | 4 | B: Primarina | 4 | 0 | 4 |
| same | 5 | B: Primarina | 4 | 0 | 4 |
| same | 6 | B: Primarina | 4 | 0 | 4 |
| recovery-top-2 / 60317 / opponent | 9 | B: Camerupt | 4 | 0 | 4 |
| recovery-top-6 / 61031 / trainer | 5 | B: Primarina | 5 | 0 | 5 |

In each position native slot A was a confirmed fainted own Pokémon and the public projection compacted the sole remaining actor to native slot A of its hypothetical world. The existing semantic key includes slot index. For example, Moonblast by Primarina into the publicly visible Whimsicott was emitted with projected slot 0; the actual actor occupied slot 1. These were real complete actor slates, **not expensive no-answer computation**. Both archived lifecycle routes for all three games have identical full native transcript hashes and same-revision fallback command hashes. Five distinct stock positions were directly instrumented, accounting for 5/7 of stock's non-timeout misses; five matching stable positions were corroborated from the identical archived transcripts and outcomes, not directly reinstrumented. The two divergent top-4 complete misses per route remain unclassified. The separate stock timeout remains a latency issue, not shown to be this mapping defect.

The unscored diagnostic is reproducible with the existing matched archive, pinned simulator and locally available verified auxiliary model:

```sh
node tools/recovery_availability_diagnostic.cjs out/recovery-availability-v1.jsonl MODELS DATABASE recovery-top-3 61031 trainer stock out/top3-new-diagnostic.json
```

The script rejects a fresh game whose complete transcript or actor commands differ. Wall-clock reruns can differ; such a run does not identify the archived fallback. It uses a fresh private temporary replay, verifies it, then deletes only that generated replay. The checked [sanitized observation packet](evidence/recovery-slot-mapping-diagnostic-v1.json) contains hashes, slots, public actor/target identities and native choice-mapping counts, not captured device logs or model files.

## Separately tested candidate correction

The diagnostic comparison ignoring slot index is **not** a product rule. The isolated `recovery_slot_remap.cjs` helper allows one narrow bijection: a known sole living own slot B with empty/confirmed fainted zero-HP slot A, a move-phase native menu explicitly requiring pass in A, unique untransformed own actor identity, one matching compact projected actor, and a candidate whose unchanged actor, move/switch, public target and Mega intent already map to a unique valid actual native command. Reject duplicate identities, transformed or disguised own actor, waiting/replacement/Commander linked phases, unknown/zero/ambiguous target HP and incompatible worlds. For optional verification, the same validated candidate can be inverse-mapped into the compact projected coordinate and any result must map back through the original parent's hard-deadline legal-command mapper. No target, move, Mega choice or legality is manufactured. Ordinary states keep the unchanged path.

Five focused tests pass: four native-menu/unsafe-case/clock-cap/wrapper controls, plus a separate genuine native complete two-world verification grid confirming the inverse and return mapping and shared native cap. `tools/recovery_slot_remap_bot.cjs` is an experimental hook using the same stock lifecycle, frozen actor/verification and 3 s/480 cap as the baseline. This mechanical fix is tested separately from the older sealed 48-game study. A prospective independent 192-game core-registration experiment compares both stock vs remap and actor-only vs actor-assisted verification. The old 48 outcomes are not replaced, and neither stronger competitive decisions nor promotion is inferred from reproducing these mapping failures or green tests.
