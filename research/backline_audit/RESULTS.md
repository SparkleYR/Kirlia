# Two unseen reserves: samples are scenarios, not a reliable forecast

**Two simulated worlds included the correct unseen backline in only 35 of 78 uncertain replacement positions (44.9%).** The true missing identities were in the full public legal set in all 78. This is a validation of finite identity coverage on synthetic practice games, **not** evidence of esports bring frequencies, battle strength, or the value of an alternative command.

| Already revealed | Forks | Legal missing-identity set size | Two identity examples cover truth | Two complete worlds available | Complete worlds cover truth (all forks) |
|---|---:|---:|---:|---:|---:|
| 2 of 4 | 48 | 6 | 19 | 46 | 19 |
| 3 of 4 | 30 | 3 | 18 | 26 | 16 |
| 4 of 4 | 32 | 1 | 32 | 24 | 24 |
| Absent usable public projection | 2 | unknown | 0 | 0 | 0 |

The unknown reserve *pair* is one identity hypothesis, not two independent guesses. Across the 78 genuine unknown cases, two example pairs alone hit 37/78 (47.4%); fully building both examples produced 35/72 conditional hits (48.6%), with six additional positions withheld. Exact registration lookup did not match any deliberate unseen six and would still not label the chosen four on a match. In the 32 already known cases, missing build support in eight should not erase known identities. The other two boards had ambiguous visible active identities, not uniquely inferred opponents. Includes 92 single-slot and 20 two-slot vacancies. Of 118 total replacement requests, 112 distinct prescribed per-game conditions were sampled.

**Calibration and uncertainty.** Uniform enumeration over the 6 or 3 legal completions gave mean joint Brier 0.769 and negative log likelihood 1.525 on hidden cases. Uniform is an ignorance baseline, not a fitted human probability. Counting the two examples as equally weighted predictions gives stress Brier 1.026 and zero assigned probability for many legal outcomes: do not use those weights as calibrated bring frequencies. Nominal two-example coverage under uniform is 46.2%, similar to observed 47.4%. Across the 12 synthetic team groups the equally weighted mean two-example identity hit rate was 47.2%, range 25.0–83.3%; seeded descriptive roster-resampling interval 36.3–59.4%. Not a confidence interval for an esports population. For the independent simulated bring styles: complete worlds caught 10/24 random, 12/26 core-first, and 13/28 public-type choices when identities were hidden. Timing over all 112 forecasts: median 5.54 ms, p95 14.15 ms, worst 127.54 ms. These are local JS forecast times, not rollout or UI latency.

**Verification:** 72/72 complete real native simulator games (12 synthetic teams × 3 bring rules × both seats). The immutable replay script reproduced 72 terminal/prefix hashes and all forecast cells (excluding time). Two deterministic controls passed, including tampering with the native opposing side’s secret sets while holding public evidence fixed. Full samples, split and per-group metrics are in `first.json.gz`, `panel.json` and `summary.json`. Forecast never reads the selected opposing four, final opponent SP, opponent move request or future RNG. Public legal identity coverage alone does not prove complete *build* coverage or optimal handling of alternatives. The obvious next test is a separate prospective policy with exhaustive legal identity space, retained unknown build mass, and native decision budgets rather than treating two scenarios as a complete opponent.

```sh
node --test research/backline_audit/controls.test.cjs
node research/backline_audit/trial.cjs --verify research/backline_audit/first.json.gz
python research/backline_audit/report.py
node research/backline_audit/trial.cjs out/new-backline-trial.json.gz
```

Requires exact hashed research sources in `research/public_expectation`, `meta_belief`, `meta_only` and pinned M-D simulator. Frozen sampling adapter: 4372ce7; no game or fallback replaced. Future timed outcomes will differ by hardware.
