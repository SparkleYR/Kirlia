# Public belief model (offline-only research pilot, 24 Dec 2026)

**Do not promote.** Verified registration evidence improves the distribution over known set identities in this tiny six-roster campaign, but most whole-team joint configurations remain outside the observed library. There is no measured strategic strength improvement, and the order-extraction gate was inactive on all campaign prefixes. This implementation is not connected to the stable trainer or a live advisor.

## What changed

Public input is limited to a spectator prefix, the learner's six, and seat. `compile()` constructs event-balanced joint set/whole-team hypotheses from the audited registration references. The model never receives the simulated opponent sheet, future command, RNG, outcome, or private battle channel. Whole-team candidates must match the six revealed preview species; exact sheets retain their linked item, nature, ability, moves, and potential Mega form. It is not permissible to multiply MunchStats's separate item/nature/SP/move percentages into a fictitious build. A known stone also does not imply that holder will transform.

`forecast()` checks cumulative public item, move and original ability/form reveals against candidates. The ambiguous identity/transfer guards withhold exclusions when needed. Event-macro calibration estimates the unseen joint signature category; it is a conservative UNKNOWN bucket, rather than a sampled generic opponent build. With an estimated missing-set mass u, the known-part's matching fraction m leaves u/(u+(1-u)m) UNKNOWN (unknown compatibility pessimistically treated as 1). This is a conservative model-design assumption, not an independently justified probability of speed or victory.

The member model uses an optional fixed 50% mixture of observed exact-six registrations and event-balanced member registrations **within the supported part**. Exact-six evidence is used only when available. No member-product is returned as a coherent observed whole team. The point output enumerates feasible integer Speed points, not frequency or probabilities. Whole-set/roster signatures do not include unpublished stat-point investment.

Order constraints are deliberately narrow: first two natural actions, both ordinary same-priority damage moves, no potentially order-changing intermediate event, no uncertain special priority or unsupported field effects. Compare described native Speed intervals at the first action's public state, allow ties, reverse inequality under Trick Room, retain one common SP across observations. Known Choice Scarf, stages, Tailwind and paralysis are represented. Auto-extraction abstains under weather/terrain, lost items, ambiguous identity or transfers and unsupported speed/priority effects. Broader situations require native event-queue auditing, not looser guessed timestamps. This is not a universal Speed predictor.

## Frozen campaign

Seal/model frozen at commit **a6017c6**, before score outcomes. Protocol and digest are in `protocol.json` and `summary.json`; heldout native prefix/command replay archive is bundled as `holdout-prefixes.json.gz`. Native revision and source hashes are in summary. No VR mirror events used. Primary train event set excludes newest three test events (Alpensee #89, Glory of Champions #4, Chadweezy M-D Dec 18) and preceding four calibration events. It rejects any account slug digest or exact unordered joint-six matching heldout/calibration; calibration separately excludes test copies/accounts. The secondary split additionally rejects same base-species-six. Remaining 832 train/252 calibration (primary) and 612/192 (strict), against 275 total accepted test registrations. Counts are distinct **registration rows**, not independent people or battles. Only first two high finishers/event selected to generate games; no choice based on model scores. Two seeds × two bring orders × both seats × six rosters = 48 complete native games, 119 first move-phase prefixes sampled at turns 1/3/5, 714 member set-label observations (including unseen backline). Independently replayed saved commands: **48/48 end transcript hashes and 119/119 prefix hashes matched**. Actual historical SP are not known; simulation points from same deterministic 32/32/2 imputation policy as prior research.

Model truth category is exact verified joint set identity if trained support contains it, otherwise UNKNOWN. Wrongly excluding a known true set receives near-zero probability penalty, never reclassification as unknown. Coverage includes UNKNOWN as category. All methods use identical simulated prefixes. This tests the **belief**, not choosing actions, wins, or beating VGC-Bench/Oblivion. Within repeated prefixes/games of a roster, observations are correlated.

| Primary, OTS accounts + exact whole teams purged | Static frequency | Public reveals | + exact-six mixture | + observed order |
|---|---:|---:|---:|---:|
| Mean member negative log-likelihood (lower) | 2.483 | 2.406 | 2.304 | 2.304 |
| Brier (lower) | 0.843 | 0.855 | 0.831 | 0.831 |
| Top-1 known joint set / all member labels | 28.3% | 27.7% | 35.3% | 35.3% |
| Top-3 known joint set / all member labels | 48.0% | 48.3% | 52.0% | 52.0% |
| Nominal 90% category-set coverage | 84.3% | 84.3% | 84.0% | 84.0% |
| Mean predicted UNKNOWN | 34.0% | 38.8% | 38.8% | 38.8% |
| True UNKNOWN | 22.4% | 22.4% | 22.4% | 22.4% |
| Known true set falsely excluded | 0/554 | 0/554 | 0/554 | 0/554 |

The +team gain is entirely concentrated in **16/119 prefixes of ONE test roster**, whose six matched and at least five of its joint member sets appeared together in a training roster. Primary has no identical whole sheet or account overlap, but this is near-copy retrieval, not generalization. For strict species-six OOD, static NLL 2.369, reveal/mixture/order all 2.306; static Brier 0.836 vs 0.837 for reveal/mixture/order. Strict known support 530/714 (0 false reveal exclusions), mean predicted UNKNOWN 42.4% versus true 25.8%, and 87.7% nominal 90%-set coverage. No deployment/calibration claim. Whole-roster exact unknown category is mechanically nearly certain after copy purge: 0.981 mean assigned in primary, 1.0 strict, and cannot distinguish plans in strict split.

Equal-event mean NLL primary frequency 2.481 vs +order 2.292. Team-vs-reveals leave-one-event-out NLL improvement ranges 0–0.169 (omitting the single matching event eliminates it). Only three event clusters; no misleading independent game-level confidence interval. Blinded expansion across genuinely new event/date families is needed.

**Speed order: negative result.** 0/119 prefixes produced an automatic order constraint, all 33 SP retained for known sets. First actions frequently belonged to the same side, involved a KO or non-Speed stat change, or took place in Grassy Terrain, triggering the conservative predeclared gate. 0 false order exclusions is vacuous; this campaign does **not** validate Speed-order narrowing or improvement. Directed native controls (separate from heldout campaign) do establish automatic clean-pair extraction across Mega-Z, Choice Scarf and Life Orb Garchomp vs Mega Salamence, retaining true 32 SP; native effective-Speed intervals also cover actual Scarf/Tailwind/paralysis and ordinary/Mega-Z forms.

Measured on one cloud CPU during shared-host research: +order p50 2.08 ms, p95 5.52 ms (strict 1.25/3.05 ms). These measure only belief forecast, NOT the simulator/strategy search/entire trainer. Timing not a platform guarantee.

## Reproduce

From separate research checkout with pinned M-D simulator installed, copy **audited frozen** observed-sets and registration-teams files into out/ (paired hashes in summary; generated by the meta prior builder). Source/implementation commits should be archived together.

```bash
node --test research/meta_belief/belief.test.cjs
node research/meta_belief/generate.cjs out/belief-heldout.json.gz
node research/meta_belief/replay.cjs out/belief-heldout.json.gz
node research/meta_belief/score.cjs out/belief-heldout.json.gz out/belief-scores.json
```

Existing archive can be passed directly to replay and score. Seven deterministic/native tests passed. No change to sealed core after scores; a post-score scoring *label* correction records separate remaining versus excluded rows, and directed native tests verify narrow order paths. Next work: collect prospectively independent roster families, broaden certified observed action-order extractor using native modifiers and logged queue/effect transitions, fit/calibrate UNKNOWN with larger grouped data, and only then compare downstream offline action policies with equal clocks. Do not tune to these six test rosters or connect this pilot to external battles.
