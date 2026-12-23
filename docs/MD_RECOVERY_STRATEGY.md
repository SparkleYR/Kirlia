# Offline strategic recovery experiments

These are new, independently executed checks on the recovered `ac260b1` source, not reconstructed claims about missing earlier runs. All experiments are local simulated practice, not phone/live ranked or tournament advice. The 18-registration panel is sealed before outcome testing (top six high-placing registrations and twelve core-stress registrations; public sheets with imputed spreads). Opponents are simulator-controlled policies, not the original tournament players. This is not a random sample of top-ladder players. See the panel manifest for source links, overlap and assumptions. Distinct rosters, not games, are the resampling unit; source-event dependencies can make these descriptive intervals optimistic.

## Candidate pruning and priority

`recovery_strategy_priority.cjs` selects first suitable native trajectory board in each roster/seat pair using HP, priority availability and legal-grid size (not a measured action outcome). It uses 2 fixed trajectory seeds, one fixed own bring, two alternating opponent bring orders. For both arms, retain top three heuristic action candidates, compare across up to five contextual response candidates (fresh Fake Out, guard, switch/pivot, priority, attack) and two common RNG seeds. The first valid heuristic command is available before simulation. The challenger appends, never evicts, one legal target-specific low-HP priority option (actor <=35% and opposing target <=40%, no Fake Out as a finish, check effective terrain and priority blockers). It adopts only a completed extra comparison that improves mean/worst utility and does not reduce the worst cell. Equal three-second elapsed and 240 native transition ceilings; a transition may require up to two native choices. Neither method uses observed future outcome or actual simulator RNG in scoring. Full held continuations use four disjoint seeds, equal reply/continuation policies (heuristic, aggressive, defensive) and exact native outcomes including fallback commands. The source receives the true native position; it is an **oracle-state diagnostic**, not a test of a hidden-set policy, nor a product controller benchmark.

Fresh tractable-grid cohort: **36/36 boards**, all 288 arm-continuations (144 unique) terminal, both arms **87/144 wins**; no draws, changed selections or deadline/generic/continuation fallbacks. Median/p95 initial computation 12.2/26.6 ms vs 12.3/20.4 ms, final 187/340 vs 176/339 ms. Native transitions 996 vs 1,016. Only two boards presented the stipulated priority opportunity: both extra comparisons completed, none changed the selected command. This is not evidence that priority allocation is solved. The one-step scorer evaluates the native state, not long-run winning probability.

Exact raw bridge-enumerator audit: 32 of 36 boards fell below the prospectively fixed 625-cell full grid cap; all 11,595 cells were simulated with one held RNG. The baseline retained an optimum of the one-step mean/worst utility among its rows on **19/32**; on 13 the entire optimal set was discarded. It retained a worst reply to its selected action on **30/32**. Four grids exceeded the cap and were reported as incomplete by design, not sampled then called exhaustive. This establishes real pruning exposure, not that simply widening the portfolio raises full-game wins. The enumeration is exhaustive relative to the existing bridge's returned inputs; it is not independent proof of enumerator completeness (see the separate Revival/menu repair). The audit does not filter failed entry-only moves or empty-target choices out of the raw bridge enumeration.

Constructed v3 controls, repeated under new screen and held seeds: 16 seat-boards, ten eligible, all ten added rows completed, four selected commands changed. Baseline 28/64 vs challenger 30/64; two improved, zero worsened paired continuations, no censor or fallback. Descriptive fixture-cluster interval +0 to +9.38 pp around +3.13 pp. These familiar constructed positions are not independent deployment evidence. All raw grids were over 625 cells; no exhaustive claim for these controls.

A separate threshold-conditioned trajectory cohort searches each roster/seat over eight new seeds and four own brings for the first valid low-HP priority opportunity (regardless of grid size); failed searches remain explicit. It is not pooled with the tractable-grid or constructed controls. Across all 36 attempts, 1,404 positions were inspected and 17 selected from 12 distinct registrations; 19 attempts found none. All 17 optional rows completed and three changed the command. The two arms each won **47/68** held terminal continuations, no paired result difference, no deadline/generic/continuation fallback. Median/p95 first 17/57→23/47ms; final 277/516→403/581ms; transitions 510→680. Additional computation without demonstrated improvement on the target opportunity subset. **Do not promote** the optional priority allocation by default. Priority and defensive reply coverage remain genuine strategic work, not a resolved bug simply because candidate availability and legality improve.

The frozen actor's static move-priority features and approximate action scoring are also a limitation: `md_policy.cjs` static priority fields cannot express dynamic Grassy Glide priority; `md_actions.cjs` uses the terrain token `grassy` for a bonus while native runtime uses `grassyterrain`. Native resolution itself recognizes grounded Grassy Glide. Changing frozen feature inputs would change model semantics, not merely repair a native calculation, and requires independent validation. Fake Out, Protect and switching can deny a nearly fainted Pokémon's ordinary attack; a proposed priority move can instead fail against a block, immunity, conditional Sucker Punch or defensive response. Neither label alone proves a better action.

## Closed-team-sheet preview

Stock preview versus the existing static v3 challenger, warm three-second deadline. A separate chooser process receives only the six opponent species and public database, never the held opponent moves/item/nature/spread/order, roster ID, seed or outcome. Both arms first submit stock, with a native-valid distinct four and parent clock check. Challenger compares multiple hypothetical lead/backline plans from public signatures. After selection, the isolated evaluator uses two alternative opponent spreads (original imputed spread and legal bulk stress variant), published fixture lead order and a separately seeded alternate order, two new seeds and both seats. Each distinct chosen four is continued to terminal with the same frozen actor on both sides, not the final product controller.

All **576/576** unique native games completed: stock **187/288 (64.93%)**, challenger **204/288 (70.83%)**, +5.90 pp, descriptive roster-cluster 95% interval **−3.82 to +16.67 pp**. Resampling the seven source-event clusters instead (preserving each event's roster weights) gives **−1.04 to +14.42 pp**. Changed all 18 orders; all selectors returned the chosen stage within three seconds, no generic selector fallback, unsupported roster or deadline expiration (the frozen actor continuation does not expose separate fallback counters). Median/p95 first accepted 177/248→182/275 ms; final 345/524→431/688 ms; separate cold worker warm-up 1,580/1,770→1,517/2,050 ms. Across opponent spread/order worlds wins 47/72→54, 54→55, 43→43, 43→52.

| Roster | Stock wins /16 | v3 wins /16 |
|---|---:|---:|
| Top 1 | 5 | 11 |
| Top 2 | 8 | 14 |
| Top 3 | 16 | 14 |
| Top 4 | 8 | 16 |
| Top 5 | 9 | 11 |
| Top 6 | 5 | 12 |
| Rain | 2 | 2 |
| Sun | 13 | 12 |
| Snow | 6 | 2 |
| Commander | 16 | 11 |
| Trick Room | 14 | 14 |
| Tailwind | 4 | 4 |
| Screens | 12 | 13 |
| Sand | 12 | 14 |
| Redirection | 16 | 16 |
| Priority | 14 | 14 |
| Setup | 15 | 13 |
| Defensive | 12 | 11 |

Top six registrations gained 51/96→78/96, while the twelve separately selected core-stress registrations declined 136/192→126/192. This is encouraging for some opponents, but the same chooser loses under snow/Commander and fails to improve particularly poor rain/Tailwind performance. These are imputed sets and simulated actor pilots, not measured human play. **Do not promote** the challenger by default on this evidence. Previously observed preview brittleness remains a real open problem; a stronger robust plan selector should improve consistently across alternative leads, hidden Speed and defensive responses rather than optimize aggregate gains on a small panel.

## Reproduction

From a prepared local checkout with public M-D catalog and pinned upstream simulator, run (new output names required; scripts refuse overwrite):

```text
node tools/recovery_strategy_priority.cjs tests/fixtures/competitive/md-recovery-panel-v1.json.gz 7459127cb704987242bc5c387cfe203e505f4f11a417354c0e2b4327a07b8184 out/recovery-priority.jsonl
node tools/recovery_strategy_priority_controls.cjs out/recovery-controls.jsonl
node tools/recovery_strategy_priority_eligible.cjs tests/fixtures/competitive/md-recovery-panel-v1.json.gz 7459127cb704987242bc5c387cfe203e505f4f11a417354c0e2b4327a07b8184 out/recovery-eligible.jsonl
python tools/recovery_strategy_preview.py run tests/fixtures/competitive/md-recovery-panel-v1.json.gz 7459127cb704987242bc5c387cfe203e505f4f11a417354c0e2b4327a07b8184 out/champions-md.db out/recovery-preview.jsonl
node --test tests/js/recovery-strategy-priority.test.cjs
```

Use `python tools/recovery_strategy_report.py priority|eligible|preview INPUT.jsonl.gz` (select one mode) to re-score compact evidence without model or native simulator. Supply `--panel-metadata tests/fixtures/competitive/md-recovery-panel-v1.json` for source-event cluster sensitivity on the public roster studies. All fixed roster/seat/seed keys, required terminal outcomes and completed grid counts are checked. The measured process was pinned to a single logical CPU per study with other studies on disjoint CPUs; wall latency can vary by machine. Current data are independent of any phone logs or proprietary weight archives. Native and closed-species selectors here are separate experiments, with different input boundaries; neither is a measurement of product acceptance latency.

Evidence files in `docs/evidence/`: `recovery-strategy-priority-v1.jsonl.gz`, `recovery-strategy-priority-controls-v1.jsonl.gz`, `recovery-strategy-priority-eligible-v1.jsonl.gz`, `recovery-strategy-preview-v1.jsonl.gz`. The previously published endgame/Speed conclusions are reassessed in [the separate recovery endgame study](MD_RECOVERY_ENDGAME.md).
