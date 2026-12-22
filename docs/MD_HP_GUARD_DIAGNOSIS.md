# Archived turn-3 missing recommendation: current own HP guard

The offline replay reproduced a recognized two-on-two fight selection at the 269th engine observation (turn 3). The original saved observation and chronological reconstruction independently agree that one own current HUD HP value is unreadable; both opposing current HP values and the other own current HP are readable. The last known own HP values remain present in the ledger. This is a current-frame eligibility issue, not a missing creature identity. The archived observation's original status was `searching`; its completed offline reconstruction originally reported `ready` without a recommendation.

The inspection deliberately substitutes only same-frame archived icon/HP labels for unavailable screenshots, replays earlier OCR chronologically, and does not consume prior suggestions or outcomes. No archived nickname, screenshot, identifying match path, or raw trace is included here.

## Causal results

| Quantity | Original reconstructed decision | Explicit forced-joint counterfactual (offline only) | Corrected normal decision |
|---|---:|---:|---:|
| Recognized active counts | 2 + 2 | same | 2 + 2 |
| Current own HP readable | 1 of 2 | still 1 of 2 (guard bypassed) | 1 of 2 |
| Cached own HP known | 2 of 2 | same | 2 of 2 |
| Confirmed own moves per actor, each of 3 scenarios | 4 + 4 | same | 4 + 4 |
| Registered own move conflicts | 0 | same | 0 |
| Legal own joint moves by world | 108, 108, 108 | same | 108, 108, 108 |
| Screened own root counts by world | 12, 12, 12 | same | 12, 12, 12 |
| Joint requested | false | true (hypothetical) | false |
| Raw recommendations | 0 | 3 | 0 |
| Raw recommendations rejected by registered-move mapping | 0 | not displayed/mapped | 0 |
| Display-safe recommendation / reference count | 0 / 0 | never display | 0 / 0 |
| Normal analysis status | ready (misleading) | not a live result | conditional |
| Wall time in local offline rerun | 1.028 s | 17.228 s | 2.505 s |

The same original decision also completed in another instrumented run in 1.676 s with identical eligibility counts. These are offline local computations, not a physical-phone or end-to-end latency benchmark; earlier concurrent runs exhibited substantially higher time.

In the ordinary planner `hp_complete=false` makes `joint=false`, even though the paired action enumeration itself exists. The manual path does not turn the resulting damage/speed table into a paired recommendation. Therefore there is no raw plan to hide during mapping or rendering. Forcing a joint call on the otherwise identical captured solver inputs produced three raw plans, demonstrating that diagnostic bypass changes the result. It does **not** establish those plans as legitimate live advice: the missing current HUD HP remains unverified, and the joint guard is appropriate. Actor assistance was not added to the forced-joint counterfactual.

## Safe correction and test evidence

`LivePlanner.analyze` now labels an otherwise complete position with missing current own HP as `analysis.status='conditional'` and `reason_code='own_hp_unread'`. It retains the existing conditional damage/speed evidence and clarifies the HUD warning. It does not synthesize HP from history, alter move eligibility, enable unauthorized paired recommendations, or change the normal single-option path.

The deterministic synthetic regression uses the pinned M-D simulator and the same roster/ledger/scenario twice. With one current own HP missing, it verifies conditional status, reason code, no paired recommendation, retained damage/speed estimates, and unchanged cached HP. With both own current HP observed, the control verifies a real joint call, status ready, and nonempty legitimate paired recommendations. Test passed.

The archive's exact same normal cutoff was replayed after the correction and returned conditional, no raw or displayed plan, no error, and the same current-HP evidence. This addresses the misleading ready status; it intentionally does not claim to solve the missing phone OCR reading or a complete device session.

## Reproduction

Authorized original local assets are required for archive-specific reproduction, but must remain outside source control. Use a generic local trace path and the correct original registered own roster:

```text
PYTHONPATH=src/python python tools/replay_phone_prefix.py --trace /private/authorized-trace.jsonl.gz --database out/champions-md.db --models /private/authorized-models --practice-sheet --observation-index 269 --diagnose
```

`--practice-sheet` applies only if the archived team is independently confirmed to match the packaged sheet; otherwise supply `--own-team` with the original local team. Optional `--counterfactual force-joint` performs a second separate offline kernel invocation after the ordinary guarded result and reports anonymous counts only. The hypothetical result must not be displayed as an actual live plan.

Synthetic verification without private assets:

```text
PYTHONPATH=src/python:tests/python python -m unittest -v test_hp_guard_status
```
