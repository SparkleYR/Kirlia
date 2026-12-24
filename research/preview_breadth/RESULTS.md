# Corrected early-preview breadth: source-sanitized scripted feasibility

**No policy promotion or actual outcome claim.** Keep stock. The objective was whether a broader opponent-bring screen keyed to real M-D registered builds, not one predicted lead, can be computed under practical clocks on corrected native 7aa.

The two timing-only feasibility roster groups were high placers #1 Garchomp-Z and #5 Commander. They came from separate public events, source joint builds intact, SP imputed. Five other selected registrations (Trick Room, snow, rain, Fake Out/pivot, general) remain unscored. Fitting uses 461 earlier Dec2–5 registrations only. The archive is already known to prior research; this is not external independent esports evidence. Sun unavailable under the preregistered exact-six/account/event restrictions.

| Source-sanitized feasibility | 3 s / 480 calls | 18 s / 2,880 calls |
|---|---:|---:|
| Timed decisions | 4 | 4 |
| Valid first / final orders | 4 / 4 | 4 / 4 |
| Complete identity opening blocks (of 60) | 49 | 60 |
| Decisions with all 15 identity blocks | 0 | 4 |
| Completed terminal confirmation blocks | 0 | 3 |
| Matched complete confirmation pairs | 0 | 18 |
| Selected order changed | 0 | 0 |
| Native Side.choose calls | 1,920 | 3,278 |
| First p50 / p95 | 59.97 / 77.78 ms | 6.79 / 14.98 ms |
| Final p50 / p95 | 1,789.81 / 2,724.66 ms | 4,202.05 / 5,124.00 ms |
| External deadline miss or returned over budget | 0 | 0 |

3 s stopped at the native cap in every cell (13,13,12,11 of 15 identity blocks); 18 s finished all four, three reached terminal confirmation, none met the frozen sampled-gain requirement. The other had no opening survivor. Neither result establishes that stock is strategically optimal. In particular, the short-horizon HP/material screen can undervalue setting up a win condition.

**Uncertainty matters more than a strong-sounding meta guess.** On the two true registered feasibility sheets, 5/6 and 2/6 exact member-set signatures were present in the earlier source pool. Across four decisions, the two constructed worlds represented only **3/24** true linked-member signatures (item/ability/moves/nature/form; SP unspecified), no exact full-sheet match. Distinct legal bring identities are exhaustively enumerated, but two uncertain source-compatible worlds do not exhaust legal builds or estimate human bring frequencies.

**Source hygiene:** the initial eight attempts were archived before correction. They have a later-aggregate metadata tiebreak flaw: joint set frequency/event metadata from the whole prior can affect source sampler sorting, despite early registration cutoff. Do not credit these as clean results (their descriptive 3s and 18s metrics are preserved in summary). The isolated sanitized rerun used only linked registered fields, ignoring aggregate counts/events and global indices. Perturbing those fields left sanitized input and both sampled worlds identical. Five controls pass, including raw all-360-order native legality, both-seat replay, strict native call cap, public-input contract and source-metadata invariance.

Corrected scripted feasibility only: the worker never receives actual evaluation hidden opponents or their native menu. Scripted native legality probes occur solely in the two disposable public-generated source worlds and are charged. Strong actual actor/independent provider evaluation remains separately qualified; none of the five reserved evaluation groups was consumed. No retraining or production change.

## Reproduce

Set KIRLIA_NATIVE_7AA to the clean compiled corrected native checkout and NODE_PATH to this project's dependencies. From this repository root:

```sh
# New workdir needed for these two materializers; they refuse overwrite.
node research/preview_breadth/panel.cjs
node research/preview_breadth/sanitize-training.cjs
node --test research/preview_breadth/controls.test.cjs research/preview_breadth/clean.test.cjs
node research/preview_breadth/feasibility-clean.cjs out/new-feasibility.json
node research/preview_breadth/source-coverage.cjs
```

The frozen source panel is checked in. In a new reproduction checkout where the sealed panel already exists, call `fitAndPanel()` as a data-only generator, compare its panel bytes against the frozen panel, and write only the new training artifact before sanitizing. Do not overwrite historical records. Timings are hardware-specific. Exact raw result records and source/module locks are in this directory.
