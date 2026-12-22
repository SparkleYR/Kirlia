# Sealed offline strategy factorial: completed results

**Do not promote either experimental policy on this evidence.** All 48 games
finished with legal terminal scores. The stress-preview challenger never
changed the actual ordered selection, despite a nominal gain in wins.
The alternative world selection did change the modeled inputs, but its
estimated effect has wide uncertainty and slower first-valid decisions
in one condition. There is no established gain in competitive intelligence.

This is the separately frozen [offline factorial protocol](MD_STRATEGY_FACTORIAL_PROTOCOL.md)
on six previously unplayed synthetic roster constructions, one seed (52997),
both seats, and a fixed public-view defensive opponent. All four arms used the
same staged controller, 5 s hard preview and ordinary-decision deadlines,
and 8192 simulator-choose ceiling. The exact contract SHA-256 is
`4de55514aedbc1d524f3f7c5ae3fbad224f69edcb444893ff4c970dc7e64d9cd`.
The production subtree was unchanged at
`d3c936dc2b26f02e46b37680b84f024df61b5f07`.

[Compact public evidence](evidence/factorial/README.md) contains all
48 scored rows and sanitized telemetry (455 practice decisions, 455
defender decisions, 145 separately measured replacements across both sides).
The complete [reporter summary](evidence/factorial/summary.json) is exactly
reproducible from these rows; it retains only anonymous equality tokens,
not actual selected species, raw commands, hidden sets, or private recordings.
The upstream verified sealed summary fingerprint is
`94e5fad23ce2f7f56726f89137e16e128fc3a66db7a3ee77a16b6b234a81fa0e`.

## Terminal outcomes

| Condition | Wins / scheduled | Losses | Draws | Censored / failed terminal / missing |
|---|---:|---:|---:|---:|
| Reference (stock worlds + stock preview) | 9/12 | 3 | 0 | 0/0/0 |
| Worlds only | 11/12 | 1 | 0 | 0/0/0 |
| Preview only | 11/12 | 1 | 0 | 0/0/0 |
| Both | 12/12 | 0 | 0 | 0/0/0 |

| Roster (2 seats per arm) | Reference | Worlds | Preview | Both |
|---|---:|---:|---:|---:|
| Trick Room | 2/2 | 1/2 | 2/2 | 2/2 |
| Sun | 2/2 | 2/2 | 2/2 | 2/2 |
| Screens | 1/2 | 2/2 | 2/2 | 2/2 |
| Setup | 1/2 | 2/2 | 2/2 | 2/2 |
| Priority | 2/2 | 2/2 | 2/2 | 2/2 |
| Defensive | 1/2 | 2/2 | 1/2 | 2/2 |

There are 12 complete matched seat blocks and six independent roster units.
All actual fallbacks are credited in the played result, not removed. Readiness
errors before a battle are handled separately below. No terminal outcome
was discarded. These are not a replication of the earlier [5 s](MD_DEADLINE_PRACTICE_BENCHMARK.md)
or [18 s](MD_CLOCK_SENSITIVITY_18S.md) trials: different registered roster
constructions/seed, changed comparison arms and preview initialization.

## Paired effects and uncertainty

Differences are percentage points of actual game score, averaged over each
roster's matched seats. The two marginal effects average their corresponding
two simple contrasts; interaction = both − worlds − preview + reference.
The 95% intervals are the predeclared descriptive roster-cluster bootstrap,
not calibrated confidence for a population of real teams. Exact two-sided
sign tests omit ties; no multiplicity-adjusted confirmatory claim. Leaving
any one roster out gives the last column.

| Contrast | Mean (pp) | 95% descriptive interval (pp) | Exact sign p | Leave-one-roster-out range (pp) |
|---|---:|---:|---:|---:|
| Worlds − reference | +16.7 | −16.7 to +41.7 | .625 | +10 to +30 |
| Preview − reference | +16.7 | 0 to +33.3 | .500 | +10 to +20 |
| Both − preview | +8.3 | 0 to +25.0 | 1.000 | 0 to +10 |
| Both − worlds | +8.3 | 0 to +25.0 | 1.000 | 0 to +10 |
| Worlds marginal | +12.5 | −8.3 to +33.3 | .625 | +5 to +20 |
| Preview marginal | +12.5 | +4.2 to +20.8 | .250 | +10 to +15 |
| Interaction | −8.3 | −33.3 to +16.7 | 1.000 | −20 to 0 |
| Both − reference | +25.0 | +8.3 to +41.7 | .250 | +20 to +30 |

No missing terminal rows, so whole-schedule identification bounds equal the
point contrasts. The intervals are arithmetic, not a demonstration that
the preview intervention had an effect: it was actually a no-op in all
completed matched inputs.

## Did the treatments actually change the chosen plans?

- **Preview:** every one of the 48 previews recorded `changed=false`.
  All 12 matched reference/preview-only ordered-four commands and all
  12 worlds-only/both commands were identical, including lead and order.
  All preview returns were valid and timely; no preview fallback occurred.
  The challenger evaluated 19–21 heuristic candidates versus 1 in stock,
  zero full simulation rollouts and zero simulator choose calls in every
  condition. It did not deliver different plans. The favorable nominal
  preview effect is a negative treatment-exposure control and cannot be
  attributed to improved preview strategy. The action controller is deadline
  constrained; different timing, surviving refinements, forecast and
  game trajectories can produce different wins even with identical preview.
- **World selection:** 55/110 worlds-only decisions and 47/113 both
  decisions replaced one compatible world with a coverage variant, for a
  total of 102/223. All replacements were unrepresented-coverage hypotheses;
  there were no observed scarf/speed-flip substitutions in this sample.
  Eligibility failures retained the reference worlds. Selection overhead
  (median/p95) was 1.264/7.692 ms in worlds-only and .744/6.101 ms in both.
- Comparing actual canonical world fingerprints at exactly matching public
  contexts avoids confusing divergence of later game positions with an
  unchanged forecast. Reference vs worlds-only: 18 changed and 16 same
  matching contexts, 176 unmatched context observations. Preview-only vs
  both: 24 changed, 15 same matching contexts, 133 unmatched. These count
  comparable context pairs, not independent terminal outcomes. The unmatched
  observations do not establish a no-op. Forecasts are hypotheses, not reveals.
- No duplicate registered game rows; six distinct observed roster
  signatures, six distinct preview context fingerprints, 240 action context
  fingerprints. No cross-roster context collisions in these records; shared
  seat contexts are expected. This is not proof of independence from all
  training sources.

## Deadline, timing and computation

There were 12 preview opportunities per condition. All 12/12 returned
a selected plan within the requested 5 s, zero late or fallback. Preview
median/p95 milliseconds including public input through returned plan:

| Condition | Preview latency med/p95 (ms) | Preview plus worker cleanup med/p95 (ms) | Candidates / sim choose |
|---|---:|---:|---:|
| Reference | 415.689 / 651.012 | 428.325 / 690.618 | 1 / 0 |
| Worlds only | 575.939 / 1103.365 | 634.970 / 1140.340 | 1 / 0 |
| Preview only | 740.069 / 969.962 | 754.190 / 985.962 | 19–21 / 0 |
| Both | 629.044 / 1056.546 | 641.042 / 1092.861 | 19–21 / 0 |

First valid incumbent is different from final selection returned before
cutoff. The latter can miss the wall clock while a legal incumbent already
exists. Count **every ordinary practice decision**, whether fallback,
clock expired, or no valid incumbent. First-valid latency is conditional
on having a measured valid result, not imputed for misses. Late final
returns remain counted; they are not retroactively on-time.

| Arm | Ordinary decisions | First valid ≤5s | Final valid selection ≤5s | Final over deadline | Fallback (all) | First valid med/p95 (ms) | Final return med/p95 (ms) | Choose med/p95 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Reference | 134 | 132/134 | 67/134 | 67/134 | 2/134 | 528.119 / 3828.953 | 4956.273 / 5053.410 | 218 / 390 |
| Worlds only | 110 | 108/110 | 37/110 | 73/110 | 2/110 | 2107.907 / 4017.178 | 5001.572 / 5045.848 | 182 / 390 |
| Preview only | 98 | 92/98 | 22/98 | 76/98 | 6/98 | 2148.955 / 3949.000 | 5002.206 / 5150.850 | 200 / 390 |
| Both | 113 | 113/113 | 60/113 | 53/113 | 0/113 | 645.390 / 3101.209 | 4759.820 / 5010.571 | 362 / 390 |

No ordinary-practice fallback was returned within 5 s in these rows.
Maximum choose count observed was 390 in all conditions, under the common
8192 cap. The recorded cutoff samples can be lower bounds; counts omit
other CPU work. The final-return median + p95 includes actual fallbacks,
not merely successful ranks. Two action errors were reported in preview-only
and none in the other arms; no game scored as an error. Its max final return
was 12.856 seconds; the cutoff rejects late work but process scheduling
and cleanup can lag. Thus the configured 5 s limit is not a promise of
5 s end-to-end availability. Cleanup is logged separately; including it,
final median/p95 in seconds was 4.960/5.213, 5.014/5.195, 5.019/5.568,
and 4.760/5.092 respectively.

Forced first-legal replacements are separate: reference 12/12, worlds
14/14, preview 14/14, both 10/10 practice replacement opportunities returned
within deadline; these are not planner successes. Defender ordinary fallback
was 3/134, 2/110, 4/98, and 2/113 respectively, and its final over-deadline
counts were 1, 0, 3, 0. A fixed policy with a clock is not a fixed-quality
opponent trajectory. Number of decisions differs with state outcomes.

### Operational readiness deviation

After 45 completed games, the first attempted Defensive/preview-only/seat-1
run failed the simulator startup ping (5 s), before a preview or turn was
executed. It generated zero decision rows and no terminal score. The frozen
launcher halted as specified. After verifying the stopped attempt, the
same contract, seed, code and host resumed; the original failure was retained.
The next attempt completed with a win. No played terminal outcome was
replayed. There were **49 attempts and 48 completed games**, 47/48 first-attempt
starts and 48/49 successful starts over attempts; preview-only had 11/12
first-attempt starts. This is a readiness failure, not an observed tactical loss.

Treat just that retried score as unknown for first-attempt sensitivity:
preview-only 10–11 wins/12, compared with reference 9/12, giving a simple
difference +8.3 to +16.7 pp. Counting the pregame failure as a separate
operational loss yields 10/12, not the tactical 11/12 completed result.
The terminal-table inference above is conditional on completion and keeps
the operational denominator visible.

## Decision and next experiment

Six selected synthetic rosters, one seed, a fixed defender, correlated
same-roster seat matches, host clock variance, no genuine human outcomes,
no current-device measurements. A favorable but unexposed preview contrast
and a world contrast with uncertainty spanning zero are insufficient to
promote either variant. No change to production defaults, no retraining.

First preregister a development preview effect-exposure test requiring
meaningfully different ordered selections on cases with competing viable
plans, and a deterministic no-op replay control with fixed simulator
expansion rather than wall clock to estimate trajectory variance. Freeze
both before independent evaluation; do not tune on these 48 games. Then
test world substitution and genuinely different previews on new roster
clusters, multiple seeds, stronger independent opponents and controlled
matched budgets, measuring outcomes and practical deadline availability
including failed attempts. Recheck the [reply-screen joint coverage gap](MD_PUBLIC_REPLY_COVERAGE.md),
[public set and reply diagnoses](MD_TARGETED_PUBLIC_SET_REPLY_STUDY.md),
[preview stress limits](MD_PREVIEW_DRAGON_ENERGY_DIAGNOSTIC.md), and
[execution order](MD_EXECUTION_ORDER_DIAGNOSIS.md). Any tactical change must
survive independent replication and [postgame current-device validation](MD_DEVICE_VALIDATION.md).
