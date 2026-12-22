# Why the rain/switch endgame preferred double Protect

This is a focused **synthetic development-position diagnosis**, not a live match result, proof of optimal play, or evidence about the sealed clock benchmark. It reuses the known `guard-switch-rain` position in `tools/audit_pruning.cjs`. No new held-out positions were consulted, no weights trained, and no production score, policy default, or clock-candidate strategy changed.

## Controlled position and known results

At turn six, one turn of rain remains. Arcanine and Venusaur face Pelipper and Gyarados, with a damaged opposing Rillaboom in reserve. The synthetic board, full revealed sets and HP are in the existing fixture. The original pruning audit enumerated 28 own and 24 opposing legal commands. Its depth-one planner retained 12 own and eight opposing commands.

The three alternatives compared throughout this diagnosis are identical across controls:

| Root command | Meaning |
|---|---|
| `move 2, move 3` | Arcanine Protect + Venusaur Protect |
| `move 2, move 1 1` | Arcanine Protect + Venusaur Sludge Bomb targeting Pelipper |
| `move 2, move 2 1` | Arcanine Protect + Venusaur Giga Drain targeting Pelipper |

All three were retained in the original planner's shortlist. Thus deleting or widening the own shortlist alone cannot explain why double Protect ranked first.

## 1. Short-horizon value, not merely missing tactical actions

These scores are heuristic board-value deltas, **not win probabilities**. The first-ply controls use identical simulator seeds and the same candidates. The original mode combines .65 weighted mean and .35 worst sampled outcome.

| First-ply comparison | Double Protect | Protect + Sludge Bomb | Protect + Giga Drain |
|---|---:|---:|---:|
| Original eight screened replies, weighted mean | +0.004133 | +0.511908 | +0.586397 |
| Original eight screened replies, worst | 0.000000 | -1.339490 | -1.339490 |
| Original weighted robust score | **+0.002686** | -0.136082 | -0.087664 |
| Same eight replies, uniform robust score | **+0.014438** | -0.243674 | -0.305169 |
| All 24 legal replies, uniform robust score | **+0.194882** | +0.044780 | +0.058012 |
| All 15 replies without attacks targeting an ally, uniform robust score | **+0.015401** | -0.087776 | -0.109857 |

A damaging branch can lose Venusaur immediately if Pelipper Protects and Gyarados uses Waterfall into Venusaur. That is a real near-term downside, not a fabricated penalty. In contrast the selected double guard avoids that immediate loss, and rain expires. The original nonmanual evaluation includes no actor, preservation or rollout bonus and no tactical cost for these three rows. The risk-sensitive short board evaluation itself makes double Protect appear preferable.

Notice that uniformizing the original reply weights, expanding to every legal reply, or excluding deliberate ally-target attacks does **not** reverse that ranking at one ply. The 15-reply subset is an explicit non-ally-target action filter in this fixture, not a claim of calibrated opponent plausibility.

## 2. Refinement makes the preference more pronounced

The original nonmanual depth-two analysis uses the same root board, three root candidates and eight screened replies. Its refinement chooses bounded adverse branches and evaluates a short continuation; it is not a terminal rollout over every root reply.

| Original nonmanual search | Double Protect | Protect + Sludge Bomb | Protect + Giga Drain |
|---|---:|---:|---:|
| Depth-one score | +0.002686 | -0.136082 | -0.087664 |
| Second-turn mean | +1.347752 | -1.332561 | -1.332561 |
| Second-turn worst | +1.347752 | -1.338870 | -1.338870 |
| Final depth-two score | **+0.876979** | -0.915228 | -0.898282 |

The second-turn refinement reinforces rather than fixes the preference. This is a bounded evaluation result: it does not separately identify how much of the error comes from the continuation policy, root-reply selection, or the underlying board-value function.

## 3. Terminal comparison with the same reply coverage

The earlier independent terminal audit used two fixed seeds per legal reply, a separate fixed continuation heuristic and a 12-decision continuation cap. The selected three root actions have 144 completed trajectories (three actions × 24 replies × two seeds), no censored results. The reported terminal robust utility is .5 mean per-reply terminal utility + .5 worst per-reply terminal utility; terminal win/draw/loss is valued 1/.5/0. It is a different quantity than short-horizon board utility.

| Terminal reply set | Double Protect | Protect + Sludge Bomb | Protect + Giga Drain |
|---|---:|---:|---:|
| **Same eight screened replies** | 0.125000 | **0.250000** | 0.218750 |
| All 24 legal replies | 0.197917 | **0.333333** | **0.333333** |
| All 15 non-ally-target replies | 0.150000 | **0.300000** | **0.300000** |

The reversal is already present when both evaluations use the exact same eight root replies. Opening up the omitted replies is therefore not necessary to produce the reversal. The original reply screen nevertheless missed defensive switches and coordinated guards; this is an additional coverage risk. The earlier audit recorded five omitted switch-containing replies and four omitted guard-containing replies; one omitted switch and three omitted guards defeated the selected double guard in both sampled continuations. This does not establish a calibrated reply model or prove those choices are optimal.

## 4. Do not confuse the audit mode with the deployed manual search gate

The original pruning fixture did not set `use_actor:true`: it was a deliberately nonmanual depth-one audit. In that mode the manual double-guard progress gate is absent.

A separate production-like manual search-only control sets `use_actor:true` and uses the existing actor-disabled ablation, preserving the manual tactical filters. It retains the double-guard candidate but rejects it as **ineffective or no progress** (weighted mean +0.002792, below the +0.5 progress condition for two guards even though the rain timer expires). Its leading recommendation is Protect + Giga Drain targeting Pelipper. Both guard+attack alternatives already existed.

This means the original nonmanual result cannot be presented as proof that the current manual advisor necessarily makes that same error, or that actor retraining is needed. The remaining concern is the general horizon/risk problem and validation in the real operational mode.

## 5. Separate incremental candidate and reply-diversity checks

The offline staged candidate, using the same synthetic forecast, emitted:

| Completed stage | Actual Battle.choose calls so far | Recommendation |
|---|---:|---|
| Actor | 2 | Protect + Giga Drain |
| Screened | 18 | Protect + Giga Drain |
| Refined | 130 | Protect + Sludge Bomb |

It is evaluated only on completed comparable batches; these counts are simulator calls, not elapsed milliseconds or proof of a real-clock advantage. The terminal utility of both guard-plus-attack options was 0.333333 in the earlier 24-reply audit.

As a separate development-only experiment, a fixed four-reply subset explicitly reserved a coordinated guard+attack and defensive switch. It turned out to select **the same four replies as the staged candidate's existing default** for this board: a double attack, Protect + Waterfall, switch-to-Rillaboom + Waterfall, and Hurricane + Protect. With those exact four replies and common first-ply seeds:

| Four-reply control | Double Protect | Protect + Sludge Bomb | Protect + Giga Drain |
|---|---:|---:|---:|
| Immediate robust board delta | +0.009626 | **+0.622698** | +0.563522 |
| Terminal robust utility from earlier two terminal seeds | 0.062500 | **0.375000** | 0.312500 |

Because the reserved-diversity subset is identical here, it provides **no evidence** that adding that extra policy rule helps. There is no change to the staged default or frozen clock policy based on this fixture.

## Reproduction and limits

The public synthetic artifact `tests/fixtures/engine/md-rain-horizon-diagnosis.json` stores the prior completed selected-row terminal outcomes, controlled score tables, command-level reply lists, and fixture/source hashes. It contains no phone traces, personal recordings, real opponents or sealed panel data. The optional diagnostic is separate from production and the clock trial.

From the repo root:

```sh
# Fast: verifies pinned fixture/historical source provenance, all 144 terminal cells and
# same-reply arithmetic. No new policy search or terminal battles.
node tools/clock_rain_diagnosis.cjs

# Optional: recomputes bounded immediate/depth-two/staged comparisons;
# does not rerun terminal trajectories.
node tools/clock_rain_diagnosis.cjs --rerun

# Optional and slower: independently rerun the exhaustive tiny fixture,
# then compare the saved selected-row terminal trajectories cell by cell.
node tools/audit_pruning.cjs guard-switch-rain > out/rain-terminal-audit.jsonl
node tools/clock_rain_diagnosis.cjs --terminal-audit out/rain-terminal-audit.jsonl
```

The saved diagnostic predates the clock worker's one-line atomic counter callback; the verifier pins both the original candidate bytes and the subsequent counter-hook-only revision. At the published frozen study revision the production search source hash matched the saved diagnostic. On later maintenance revisions the default verifier still checks the literal archived artifact against its fixed SHA-256, the archived arithmetic and frozen source digest (and the exact earlier Git source when available), but reports whether the current source matches. A shallow checkout may only verify the recorded historical digest. Recompute with `--rerun` only in a detached checkout of the exact frozen revision described in [MD_CLOCK_REPRODUCTION.md](MD_CLOCK_REPRODUCTION.md); changed runtime source is rejected.

These controls diagnose one already examined synthetic board. Two seeds and a fixed continuation policy provide a finite oracle comparison, not a statistically independent estimate of tournament strength. No new competitive policy was selected on this case, and the sealed multi-archetype clock experiment is the appropriate independent test. The finding supports evaluating horizon, response coverage and complete outcomes; it does not justify universally banning Protect, mechanically widening every shortlist, or treating the board score as a win-rate estimate.
