# Frozen preview outcome sensitivity

The previous warm pilot found 4/12 versus 10/12 wins but tested only opposing bring order 1234. This **outcome-only sensitivity** holds the same three cohorts and each arm's previously selected ordered four fixed; no preview selector, score, weights, models, or plans are recomputed. All three artificial opponent orders 1234, 3456, 5612 are evaluated at both seats with fresh independent seeds 64711 and 64723. Every species leads once and is brought twice in this balanced order distribution. This does not imply those orders are equally likely in real play.

All 72 full-game outcomes completed (36 per arm), with identical frozen actor continuations in both arms.

| Cohort | Foe order | Stock / 4 | Coherent / 4 |
|---|---|---:|---:|
| arena7b | 1234 | 2 | 2 |
| arena7b | 3456 | 2 | 2 |
| arena7b | 5612 | 3 | 3 |
| fight114b | 1234 | 0 | 0 |
| fight114b | 3456 | 4 | 0 |
| fight114b | 5612 | 4 | 4 |
| arena8b | 1234 | 2 | 4 |
| arena8b | 3456 | 2 | 4 |
| arena8b | 5612 | 4 | 4 |
| Total | | **23 / 36** | **23 / 36** |

Per reused independent roster: 7/12→7/12, 8/12→4/12, 8/12→12/12. Equally weighted paired roster effects are 0, −33.3, +33.3 percentage points (mean 0). The promising original warm trial did not survive broader opposing bring orders; the candidate changes trade off different matchups. Do not promote it. These are **three reused roster clusters**, not 72 independent rosters, and these deterministic opposing fours are artificial/unweighted choices. The continuation actor and assumed registered builds are not verified human tournament choices.

The [public metrics](evidence/tournament_preview_sensitivity_v1.json) preserve every ordered paired outcome and the fixed selections, not any third-party team sheet, player identifier or private battle trace.

Reproduction against sealed panel2 in the existing local offline workspace:

```text
node tools/tournament_preview_sensitivity.cjs > out/new-preview-sensitivity.json
python tools/tournament_preview_sensitivity_report.py out/new-preview-sensitivity.json
```

No real-time preview service, connected device, planner or deployment updates. The earlier preview selection timing remains a separate measurement.
