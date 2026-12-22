# Offline robust preview experiment

Previous coherent-plan results improved on a fixed opponent order but tied stock 23/36 when the same choices were tested against balanced brings. This new candidate explicitly evaluates opposing reserves as well as each lead pair, rather than perturbing the earlier heuristic or tuning on those outcome results.

## Frozen design (before evaluation)

Four fresh public competition compositions, each from a separate event. The full assumed legal sets are sealed in a local evaluation-only manifest SHA-256 `1eb5dcc34ba5e11038aea7aea6a0ae6c1fb5e15e9d773d62e91368921b3169fb`. Only the corresponding six visible species enter the worker, via canned IDs in a byte-pinned public fixture. Both alternatives and baseline use a common stock first-valid incumbent, same 5-second warmed decision deadline, common generic fallback, and discard late results. No captured opponent/current battle input or live service exists in this research tool.

**Stock** uses the earlier trained preview. **Coherent** is the unchanged prior 90-plan candidate. **Robust** evaluates all 90 legal lead/reserve partitions against all 90 opponent partitions, with 3 unweighted public signature-derived stress profiles (top support, fastest, guard/pivot-oriented). Distinct profile support may be smaller than three. Missing priors retain stock. These are proxy profiles, not guaranteed jointly legal opponent hidden sets; they may contain inconsistent item/mega assumptions. Own registered six and public species alone enter hypotheses.

Robust scoring caches damage/priority contacts by pair and models a capped two-attacker concentration, guard+attack, and one defensive switch from actual hypothetical brought reserves (the switching member cannot attack; the corresponding stationary member can). There is also reserve-vs-reserve and cross-coverage value. A response's guard/switch destination is visible to the static payoff evaluator, so these are optimistic conditional adaptations and approximate pressure, **not** exact native simultaneous move resolution. Joint double-guard, redirects, Fake Out, actual speed control changes, mixed Mega/weather and full action-level rollouts are not exhaustively modelled here. The robust score is fixed .6 lower-quartile + .4 mean across all 24,300 plan/partition/world cells. The pair payoff uses fixed .30 base + .40 opponent response floor + .10 own response ceiling + .12 reserve + .08 cross. Neither scores nor weights fitted on outcomes.

All evaluated games use the exact same frozen actor continuations for both teams. Opposing brings are 1234/3456/5612, every species leads once and appears twice. These are artificial unweighted choices, not an actual tournament usage distribution. Seeds 64811, 64823; both seats; 12 games per roster/arm and 144 total. The evaluator refuses incomplete, duplicate or censored games. Cluster by four independent rosters, not 144 games. Exact human leads, spreads, move choices and retail wins are not known.

Reproduce with the local sealed panel and M-D catalog:

```text
python tools/robust_preview_trial.py --panel out/elite-panel-v2.json --database out/champions-md.db --out out/new-robust-preview-results.json
python tools/robust_preview_report.py out/new-robust-preview-results.json
```

No default or model updates.
