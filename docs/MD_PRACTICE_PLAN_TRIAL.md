# Offline practice strategy replication

The earlier completed factorial benchmark measured 48 games with five-second action and preview deadlines; one seed, six synthetic roster clusters. Stock won 9/12, preview-only 11/12, worlds-only 11/12, combined 12/12. Preview-only had 6/98 fallback decisions versus 2/134 stock. Conditional first-valid median was 2.149s versus 0.528s. These results did not justify changing the default.

The original rain endgame diagnosis showed that widening search alone cannot explain the reversal. Terminal scoring favored Protect plus Sludge Bomb or Giga Drain on the same eight screened replies. The manual search-only control already rejects double guard as ineffective/no progress. Never infer from the nonmanual diagnostic that manual decisions always have this error. See [rain diagnosis](MD_RAIN_HORIZON_DIAGNOSIS.md). The previous terminal study's 22/48→32/48 on two valid held-out positions used unequal compute and therefore does not establish five-second superiority.

## New preregistered checks

Two previously unused synthetic clock-3 roster IDs (rain and Commander), two disjoint seeds (63211, 63257), both player seats and two arms (baseline vs prior preview challenger). The same staged action planner, defensive opponent, fixed opponent lead, model and candidate budget apply in both arms. Only the preview ranking differs. Contract pins the existing engine data and code hashes; the historical factorial source remains unchanged. Selection sees six public species, not the opponent's actual team sheet or lead. All fallbacks are included in outcomes. Report refuses incomplete or changed cells. Two roster clusters cannot establish general population strength.

From the repository root with pinned simulator, M-D catalog and validated private local model:

```sh
python tools/practice_plan_trial_run.py --models PRIVATE_MODELS --database out/champions-md.db --output out/new-preview-replication
python tools/practice_plan_trial_report.py out/new-preview-replication
```

A separate small synthetic open-information endgame trial compares the existing depth-two planner and terminal chooser on four new one-on-one matchups and one two-on-two coordinated guard matchup. Both arms use the same 5s cold-start wall deadline and identical deterministic legal fallback; each chosen first command is evaluated through the same frozen actor continuation with six independent RNG seeds and both seats. The action chooser is canonicalized to practice POV in both seats; native legal sets must match exactly across the corresponding seat-specific and canonical boards, or the experiment aborts. Timed-out queries fall back; non-timeout errors stop rather than silently scoring. This is an isolated tractability study, not hidden-state prediction or a complete full-game benchmark. No external positions or capture events are accepted. No automatic promotion or weights change.

```sh
node tools/practice_plan_trial_endgame.cjs
```

Run sequentially on an idle machine. Generated output is experimental until all registered cells complete; a partial run or frequent fallback cannot certify improvement.

## Replication result: all sixteen games complete

| Metric | Baseline | Preview stress challenger |
|---|---:|---:|
| Wins | 5/8 | 7/8 |
| Rain / Commander (4 each) | 2 / 3 | 3 / 4 |
| Preview p50 / p95 | 360 / 505 ms | 525 / 2,706 ms |
| Actual preview changes | 0 | 0 |
| Action decisions | 59 | 56 |
| First-valid action p50 / p95, conditional on obtaining one | 129 / 2,560 ms | 172 / 3,366 ms |
| Action deadline expiration | 11/59 | 18/56 |
| Action fallback | 3/59 | 1/56 |
| Decision p50 / p95 including fallback | 2,544 / 5,014 ms | 2,969 / 5,029 ms |
| Observed node sum (lower-bound cases) | 19,878 (8) | 18,399 (17) |

All eight paired games used exactly the **same selected ordered four** in both arms: stock and challenger did not pick different previews. Two outcomes nevertheless flipped. The +25-point descriptive outcome difference is not evidence that preview planning improved: real-clock search/availability can vary even with identical previews. The mechanically enumerated two-roster bootstrap degenerates to [+25,+25] points because each roster happened to contribute exactly +25 points, which conveys no useful inference with two clusters and zero treatment exposure. Keep the preview challenger experimental. None of these results justify deploying a different preview policy.

The [sanitized synthetic result rows](evidence/postgame-preview-replication-v1.json) reproduce all numbers above with the reporter. SHA-256: `1a598146cde15a038e0084e9e566b04c1d36f8c4df9118553e80c4c5229b36cd`. No private traces, model weights or original action histories are distributed.

Final cold-clock endgame results: [completed comparison and limitations](MD_SIMULATED_PRACTICE.md#what-actually-happened-at-five-seconds).
