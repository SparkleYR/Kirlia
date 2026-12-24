# Shared public action slate: offline M-D teacher

This is a separate training experiment, **not** the stable Kirlia actor, a real-match advisor, or a new default. It fixes a training-data issue: an action proposed by a public student used to be unjudged if the private teacher independently shortlisted something else. Here the public nominator produces the candidate list **before** constructing either hidden world. The teacher must compare exactly that list; the experimental student uses that same public function. It cannot invent a win rate for actions outside the list.

## What it builds

1. Generate new synthetic pairs, verify all possible bring-fours are disjoint, play complete local M-D episodes, and record actual shipped public actor recommendations before simultaneous moves are submitted. The battle PRNG/state is unchanged by the decision process. Commands-only replay verifies every source game.
2. For each selected turn, form a public input (spectator history, own registration and own current resources/menu) and exact semantic own commands. Nominate up to six: actual public actor, previous public student's best other candidate for disagreement queries, immediate-pressure/priority option, defensive option, tempo/support option, and switch option. If a category is unavailable, fill with remaining public pressure options. These are *proposals*, not asserted winning actions. The prior ranker is a frozen public-only nominator, not a promoted policy.
3. Replay the entire prefix under an alternative legal selected four/item/Speed allocation. Keep only an exactly identical observable prefix, own full request/resources and legal menu with a genuinely different *surviving* opponent build or composition. Recompute the public slate and require byte-for-byte agreement. The two hidden worlds are deliberately constructed possibilities, not calibrated beliefs about human opponents.
4. Run the whole shared slate to terminal outcomes against four proposed opponent joint replies per world, 4 paired seeds per reply (16 blocks). The opponent reply roles cover greedy, switch/pivot, Protect/guard, and disruption/tempo; if unavailable, use another legal action, possibly a duplicate if few exist. A seed/response is paired across our candidate actions, not borrowed from the real episode. Primary native continuations use a heuristic policy with isolated policy randomness. An entire block in both worlds is masked if any action fails to reach a terminal result by 240 phases. The teacher uses extra information; the student never receives private simulator builds, policy/dynamics seeds, chosen simultaneous replies or later observations.
5. Emit training targets and **abstain** without strong cross-world support. Each action stores paired win/draw/loss evidence relative to the incumbent, not a fabricated loss for unlabeled actions. The worst reply stratum keeps a plausible tactical response from being diluted by easier continuations. In secondary diagnostics, independently retry all conservatively preferred decisions on the same states with new seeds and different continuation policy, not to overwrite labels. Protocol and caveats: [frozen design](PROTOCOL.md); [matched coverage diagnostic](MATCHED_COVERAGE.md).

## Try the trainer without typing
After checking out the experimental branch, open **[Open offline drills.html](evidence/Open%20offline%20drills.html)** locally in a browser (double-click the file in Explorer, not the GitHub source view). It's a self-contained offline deck: no server, phone, accounts, or network calls. Select a joint action before comparing the original actor with the independently confirmed alternative. Explore the visible history and own resources if needed. Only held-out synthetic diagnostic turns with cross-world confirmation enter; these are handpicked learning opportunities by the fixed evidence gate, **not** an unbiased estimate of decision strength. The deck doesn't grade other choices as wrong without independent evidence.

## Evidence and reproduction

See [results](RESULTS.md) for actual measured coverage, outcomes and limitations; see `evidence/summary.json` for exact counts and roster-level intervals. `evidence/public-corpus.zip` alone contains the declassified student corpus (public-*.json). `evidence/synthetic-replay-evidence.zip` contains synthetic privileged reconstruction and reply/terminal ledgers for independent audit, **never student features**. The independent held complete-game study, not these development labels, judges player strength. A paired conditional continuation count is not a ladder win rate.

From the **repository root**, with the project's pinned M-D runtime (revision `362d3972f02ecc7a1cf69de7d4415e37754202df`) and Node/Python available:

```powershell
# Audit archived outcomes and reproduce the published grids' reductions on a new output path.
python research/shared_slate_v2/run.py audit --output out/shared-slate-audit
# Regenerate source episodes, every terminal intervention, confirmations and audit. Takes longer.
python research/shared_slate_v2/run.py reproduce --output out/shared-slate-new --workers 4
```

On Linux optionally add `--cpu-list 0,1,2,3` to pin the four regeneration shards. Run controls via `node --test research/shared_slate_v2/controls.test.cjs`. Output directories must not already exist. Prefix actor inference has a 3-second wall clock, so slower hardware can generate different fallback decisions and hence source positions; archive audit tests the actual published artifact. Extraction of teacher labels uses a *fixed number of simulations*, not a player decision deadline. Native call counts here count rollout choices, not setup/proposal menus. Separate Windows CI status from any locally measured Linux timing.

This pilot is ordinary move-phase instruction only: not preview, forced replacements, all possible hidden builds, all joint replies, or a learned strategy against a human. Long-horizon outcomes are conditioned on the continuation policy. Multiple seeds on the same registration are not independent opponents.
