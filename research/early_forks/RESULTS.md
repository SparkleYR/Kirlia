# Public early disagreement: measurable opportunity, no promotion

All 32 predeclared fork attempts yielded eligible public disagreement at
turn **one**; consequently this pilot does not yet measure turn-two-through-
four selection. 184/184 complete actual native continuations passed
deterministic replay: every accepted root alternative and the actor anchor,
all two fixed continuation seeds. No failed or skipped base/branch attempts.

| Scored root choice | Wins | Matched actor wins |
|---|---:|---:|
| Predeclared pressure | 28/56 | 28/56 |
| Predeclared preservation/tempo | 30/64 | 32/64 |
| Hindsight best one action per fork on both seeds | 49/64 | 32/64 |
| Per-seed hindsight envelope | 51/64 | 32/64 |

The last two rows use actual evaluator outcomes; they are optimistic
opportunity diagnostics, **not selectable public policies** or evidence of
competitive improvement. The two-seed fixed-action hindsight envelope
strictly improves 12 of 32 forks. Unlike the previously tested late
endgames, earlier decisions genuinely change actual battle outcomes.
Nevertheless, the declared public nomination scores fail to identify
which root to choose reliably.

Per-roster pooled candidate comparisons (pressure + preservation, some
shared anchors appear twice):

| Synthetic core | Matched actor | Alternatives |
|---|---:|---:|
| Mega Garchomp Z/Scarf + Tailwind | 18/24 | 18/24 |
| Froslass snow | 18/32 | 2/32 |
| Farigiraf/Camerupt hard Trick Room | 2/32 | 14/32 |
| Dondozo Commander/rain | 22/32 | 24/32 |
| Reference public actor | 36/60 | 33/60 |
| Reference independent | 24/60 | 25/60 |

The roster-macro mean contrast is -1.56 percentage points (descriptive
four-group bootstrap 95% interval [-35.94,+28.13]). Not statistically
powered, no claim of a general ladder improvement and no archetype-specific
promotion based on these four groups. In particular cherry-picking the
Trick Room result after looking at all outcomes is not a valid evaluation.

## Transfer is the central obstacle

* All 16 cross-hidden-build pairs had **identical public selection context,
  actor anchor and nominated commands**. Their actual different build
  variants are only known to the evaluator. Of 9 positive two-seed contrasts
  in variant A, 3 stayed positive in B, 2 became negative, 4 became ties.
  There were 3 oppositely signed contrasts across variants overall.
* All 16 paired opposing-policy comparisons likewise used identical public
  nomination contexts and commands. Of 8 positive two-seed contrasts against
  the actor ref, 4 stayed positive against independent.
* A deliberately non-deployable oracle which selects a candidate using the
  first actual continuation seed's outcome finds 11 strict improvements.
  On the second seed the selected roots won 5/11 vs their anchors' 2/11
  (4 improvements, 1 regression and 6 ties). Selecting and judging on the
  same seed overstates transferable strategy.

No real private set is recoverable from these public differences. The
equal-prefix native metamorphic test verifies identical input/result for
actual local Garchomp Z and Choice Scarf variants; no high-risk item or
future game source enters the nominator. Better ranking requires calibrated
expected paired outcomes *across* hidden hypotheses and opposing policies,
not stronger rhetoric or permissive overrides.

## Practical computation

AMD EPYC 7763, Node 24.24.0, four processes on cores 0–3, same native caps.
Outcomes include all fallbacks. Each nomination includes actor and isolated
public candidate forecast time from before legal menu extraction.

- 32/32 nominations accepted, 60 distinct non-anchor nominees, 160 sampled
  complete native damage worlds, 3,288 per-set Speed projections. Total
  instrumented actor + forecast native choices: 3,120. Median 1,409 ms,
  p95 2,174 ms, max 2,549 ms; no expiry or generic fallback.
- 897 focal continuation decisions: native choices 1,794, median 49 ms,
  p95 119 ms, 0 fallback/late. 897 opposing continuation decisions: native
  choices 14,802, median 113 ms, p95 494 ms, 33 generic fallbacks, 0 late.
- The first-turn nominator is a **hypothesis generator**: pooled on-hit
  sample summaries (including alternate form scenarios), approximate
  exposure/support features, and threat-based preservation. It does not
  resolve actual ordering/KO probability or infer calibrated frequencies
  from source set registration. Potential own form and Mega sample
  asymmetries, unknown SP, missing possible worlds/PP, and switch response
  uncertainty remain. This experimental surrogate is not to be deployed.

Three deterministic controls passed, including native cap incomplete-grid
rejection and hidden-world permutation. All 184 actual games use the frozen
actor and public-only independent comparator after the intervention. Five
terminal-racing prior controls and the prior 64-game no-promotion record
remain untouched. The sealed event panel remains unused.
