# Offline coherent-plan preview pilot (M-D)

This experiment evaluates a new independent generator, not a change to the connected advisor. The worker accepts only six canned public tournament registrations and the bundled practice sheet. No arbitrary opponent/paste or device state is accepted. Evaluation builds and bring orders do not enter the preview worker.

The independent candidate enumerates all 90 unordered lead-pair/reserve-pair plans. For each, it scores all 15 opposing lead pairs under public partner-conditioned set signatures. The static matchup proxy rewards coordinated pressure without double-counting the same target's HP, discounts slower threatened attacks, credits reserves only when they absorb pressure **and** threaten the attackers, estimates backline finishing matchups, and penalizes gaps against the entire opposing six. Tailwind receives contextual support credit only with a beneficiary. This is not exact native damage or calibrated win probability. Missing public signatures retain stock rather than inventing a build. All underlying model weights and default policies remain untouched.

## Primary cold-start pilot

Three public compositions, assumed legal builds and fixed opposing order; two seeds 64417/64439 and both seats; 24 full simulated games. Stock and challenger used identical 5-second process timeouts and deterministic first-four fallback. Both arms used the same frozen actor continuation for both teams. Neither actor receives evaluation outcome labels.

| Arm | Wins | Preview timeouts |
|---|---:|---:|
| Stock | 8/12 | 2/3 |
| Coherent | 10/12 | 3/3 |

The only differing order came from stock vs generic fallback. This **failed exposure** pilot does not provide any evidence of coherent-plan improvement. Cold startup dominated the clock. The worker's interface was subsequently restricted to sealed canned IDs rather than stdin carrying the same practice/public data; the initial cold run therefore has a slightly different initialization path.

## Independently preregistered warm-start extension

Three **different** real compositions from further registrations in the same events, screening out near-identical rosters; distinct seeds 64513 and 64537, both seats, 24 games. Assumed legal stat allocations and adversary orders are a simulation choice, not known actual competitive matches.

Both arms start the identical 5-second decision deadline after loading resources (warm-up measured separately). Both publish the stock validated incumbent first. Only the coherent arm may replace it with a fully scored legal four before the hard cutoff. If no valid stock exists, both have the same deterministic fallback. Any missing set-profile exposure retains stock. The same frozen actor continues both teams' games after preview. This deliberately isolates preview rather than measuring the full staged decision planner.

| Roster | Stock order / wins | Coherent order / wins | Coherent completion |
|---|---|---|---|
| arena7b | 1345 / 4 of 4 | 1345 / 4 of 4 | Stock retained (missing public signatures) |
| fight114b | 1245 / 0 of 4 | 1625 / 2 of 4 | 90 plans, 2,470 ms |
| arena8b | 2514 / 0 of 4 | 1623 / 4 of 4 | 90 plans, 3,719 ms |
| Total | **4/12** | **10/12** | Changed **2/3** orders |

All six stock incumbents accepted before deadline. First-valid median 236 ms baseline, 248 ms coherent; no fallback or expiry in either arm. Median warm-up excluded from decision budget: baseline 2,024 ms, coherent 1,631 ms. Each changed composition improved in paired terminal outcomes. The differences by independent roster are 0, +50, +100 percentage points; mean +50 points with only **three** roster clusters. This is promising actual treatment exposure, unlike the previous stress challenger no-op replication, but insufficient for generalization or deployment. Opposing policies are frozen actor continuations only, the exact real builds/lead orders are not known, and public data may overlap training priors. More independent real compositions and staged-planner continuations should precede any promotion.

## Reproduction and evidence

- Cold panel SHA-256: `787bf921905ff2a41364fe6b5c41e94132d08c50e7c40197c6670c8df9bd8ec5`.
- Warm panel SHA-256: `f2f6d48915a26e3f803c27f93c019c93993e63bd4fdac399412befe7ec55854b`.
- Worker species-only fixture SHA-256: `424d4e5d56548101edab1d7510969667479e51675635e6aae6a95f3c5996ce6f`.
- Raw [public simulation metrics](evidence/tournament_preview_v1.json), no original battle recordings, player identifiers or private model weights.

Run the warm panel through the fixed offline experiment, using the pinned native runtime/catalog and public assumed-team manifest:

```text
python tools/tournament_preview_trial.py --warm --panel PANEL2 --panel-sha256 f2f6d48915a26e3f803c27f93c019c93993e63bd4fdac399412befe7ec55854b --database out/champions-md.db --out out/new-tournament-preview-warm.json
```

No device connection, external move recommendation API or active ranked input. No inference-time model weights or live defaults changed.
