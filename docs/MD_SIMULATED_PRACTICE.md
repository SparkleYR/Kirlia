# M-D: corrected decisions in simulated practice

`tools/practice_match.cjs` creates its **own local, synthetic M-D battle**, gives the frozen forecast our registered six and a spectator-view prefix, and sends its decisions to that simulated battle. It prints a summary only when the game ends (or is explicitly censored). It does not accept phone frames, operate a game client, or change the connected advisor. A prior completed journal can be audited with [the replay tool](MD_COMPLETED_REPLAY_REVIEW.md). A fix in these tools is **not** a fix in an active phone overlay.

From the repository root, with the pinned M-D simulator/database and validated frozen models installed:

```powershell
$models = 'out/engine/md/audit-v2/validated/models'
$db = 'out/champions-md.db'
node tools/practice_match.cjs $models $db snow-clock-3 63211 1
node tools/practice_match.cjs $models $db snow-clock-3 63211 1 --experimental-replies --experimental-worlds
```

Both use a five-second wall clock per action and the same 8,192 simulated-choice cap. The first uses the original staged policy on the repaired public state. The second turns on two *separable experiments*: a reply/candidate portfolio, and the existing fixed-count alternate compatible set hypothesis. To isolate either, pass only one flag. The opponent is fixed defensive search. The practice driver fixes the bring/lead and chooses the first legal forced replacement; it is **not** evidence about preview or intelligent replacements.

| Issue | What is now enforced or verified | Still unproved |
|---|---|---|
| Terrain 5 vs 8 | The simulated decision uses the setter’s **effective item at activation**, not its current item or the item on a same-species Pokémon across the field. Native per-turn checks run on both seats through expiry. Known ordinary item = 5, active Extender = 8. Unknown can remain 5–8; timer decrements on observed upkeep. In completed game 3, the registered own Grassy Surge/Assault Vest setter, opening board and two distinct terrain banners support exactly 5→4→3→2→1. In game 1 that was already exact. Game 2 had an **opposing** setter whose item was not known: leave 4–7 at T3. | Missing side/registration or ambiguous source does not become certainty. No claim that actual gameplay lasted eight turns in either loss or win. |
| Speed order | A native control shows 169 Garchomp versus 189 Mega Salamence flips to 253 with active Scarf, back to 169 with item removal or to 126 with paralysis. Trick Room changes the order. Compatible speed hypotheses can be exercised with `--experimental-worlds`; postgame evidence separates executed attacks from merely proposed attacks. | No hidden item was identified in the recordings. Three worlds cannot cover all speed changes, ties, abilities, and interruptions. |
| Low-HP priority | With Grassy Terrain, a nearly fainted Rillaboom can execute Glide before the ordinary attacking reply; without terrain, on an opposing guard, or if fresh Fake Out denies it, the result changes. The experimental portfolio retains ordinary and priority *joint commands* and scores their actual native results rather than multiplying damage by a speed guess. | This neither guarantees that Glide wins game 3 nor instructs the planner to always prefer priority. |
| Mega in the first turn | The recorded projection showed base-form damage; it was not proof all search branches used base stats. A retained legal native Mega command changes the opponent's form before the attack, including Snow Warning. The experimental reply search explicitly pairs Mega and no-Mega where legal while holding the other moves/targets fixed. | A sampled set still needs a compatible stone; an unobserved Mega can never be certain. Base-form and post-Mega conditional ranges are not KO probabilities. |
| Fake Out and guard | New incoming actors have a fresh chance before their first observed move attempt, including a mirrored species. Actual prior successful guards, not recommendations or attempts, carry the counter. Experimental replies retain fresh Fake Out, guard and switch branches when available. Native legality still provides a fallback when the only valid command would fail. | Compatible move in two worlds does not mean it occurs with that probability. All joint move/target combinations do not fit the budget. |
| Passive endgames | The earlier [rain diagnosis](MD_RAIN_HORIZON_DIAGNOSIS.md) separated pruning from continuation error. Repeated success is no longer assumed in the practice state. In the earlier production-like manual control the no-progress gate already rejected double Protect; the shorter nonmanual search could still favor it. | No arbitrary “never Protect” rule. Proving a new endgame evaluator stronger requires repeated complete outcomes under the same action budget; see [independent experiments](MD_PRACTICE_PLAN_TRIAL.md). |
| Preview plans | Preview is measured separately with two unused synthetic rosters, two new seeds and both seats. Compare chosen fours/leads as well as wins; a win difference with the *same choice* isn't evidence of better preview. | The proposed planner is not promoted. The three private games do not isolate bad team composition, a stronger lead, or better preview. |

The subsequent [tournament-roster study](MD_TOURNAMENT_PRACTICE.md) compares stock, expanded, and lean search and validates the preview gains against different opposing leads. The historical v1 campaign below remains sealed: to **rerun its simulations**, use commit `1424ceb7` in a separate checkout and its pinned dependencies. Reporting its unmodified archived evidence still works from current main.

## Reproducible tests

```powershell
node --test tests/js/practice-match.test.cjs tests/js/practice-projection.test.cjs tests/js/practice-order.test.cjs tests/js/practice-reply-search.test.cjs
$env:PYTHONPATH='src/python'
python -m unittest discover -s tests/python -p test_completed_terrain.py
python tools/review_completed_game.py --database $db --order-review COMPLETED_GAME.jsonl.gz
python tools/practice_match_trial.py out/new-practice-reply-trial --models $models --database $db
python tools/practice_match_trial.py out/new-practice-reply-trial --report
```

The [reply portfolio contract](../tests/fixtures/competitive/md-practice-replies-v1.json) fixes a two-arm comparison on defensive and setup rosters, two new seeds, both seats, identical deadlines, and identical baseline state repairs. It excludes the alternate-world flag so the comparison measures the combined candidate/reply change, not set coverage or preview. Outcomes count fallbacks; conditional first-valid latency excludes decisions that never received a valid result. Report whole-decision latency, expiries and available node counts separately. On two roster clusters a paired bootstrap is descriptive only. Real-clock experiments vary; short smoke runs, diagnostics or passing regression tests are not evidence of higher win rate.

## What actually happened at five seconds

All 16 games finished. Baseline won **5/8** and the coverage challenger **8/8** (defensive matchup 1/4 vs 4/4; setup matchup 4/4 vs 4/4). The paired difference was +37.5 percentage points; descriptive roster-bootstrap interval **0 to +75 points**. All three flips came from the same roster. Individual reply changes, priority, and Mega effects were not separately ablated. Do not change the default on this result.

| Measured outcome | Repaired-state baseline | Optional portfolio |
|---|---:|---:|
| Decisions; fallback | 98; 0 | 47; 0 |
| Search expired with an earlier valid answer | 10/98 (10.2%) | 21/47 (44.7%) |
| First valid, median / p95 | 98 / 2,237 ms | 448 / 2,644 ms |
| Total, median / p95 | 1,607 / 5,004 ms | 4,384 / 5,031 ms |
| Recorded native choices; censored counters | 26,324; 10 | 21,874; 21 |

The challenger played shorter games; fewer total decisions is not evidence of faster per-decision inference. Reproduce the published numbers with `python tools/practice_match_trial.py docs/evidence/practice-replies-v1.jsonl.gz --report`. The [synthetic metrics](evidence/practice-replies-v1.jsonl.gz) omit forecasts, sheet contents, raw actions and private recordings.

**Terminal and preview:** The [separate preview replication](MD_PRACTICE_PLAN_TRIAL.md) changed none of the eight paired selections, despite different outcomes in two pairs. Five open-information endgame fixtures, including a two-on-two guard matchup, produced **36/60 vs 36/60** terminal outcomes (no draws/censoring, no fallback). In the 2v2, both chose two attacks and won all 12 continuations. Median/p95 cold time to a valid selection was 2,440/4,453 ms for bounded search and 1,932/4,712 ms for terminal rollouts. Each of five fixed positions received two seats and six disjoint evaluation seeds; those 60 outcomes are not independent positions. Both policies tied on every fixed-case win count. This experiment found no endgame strength advantage.

The original terminal chooser broke all-loss ties lexically, sometimes selecting a native input targeting an empty slot. On the fire/water fixture, the fixed-case diagnostic `node tools/practice_terminal_ties.cjs fire-water` removes two empty-target inputs and reports **no unique sampled best** between the remaining attack and Protect, rather than recommending the first string. It is a presentation/correctness safeguard, not a new win claim. Verify all [synthetic endgame rows](evidence/practice-endgame-v1.jsonl) with `python tools/report_practice_endgame.py docs/evidence/practice-endgame-v1.jsonl`.
