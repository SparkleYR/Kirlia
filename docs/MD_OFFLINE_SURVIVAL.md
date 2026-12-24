# Early-turn survival in the standalone M-D practice arena

**Status: experimental, not the default.** The ordinary two-click Watch launcher still runs the unchanged frozen actor. To try the new opponent explicitly, double-click **Watch early survival practice.cmd**, or run:

```powershell
npm.cmd run practice -- --self-play --survival-challenger --bot-side trainer --opponent recovery-rain --seed 55351
```

This runs a complete local native match. It does not read a phone, issue commands to another game, observe an ongoing Champions battle, alter the model weights, or feed a private battle recording into training.

## Mechanical cause and tactical change

* The ordinary public actor picks one legal command without searching survival alternatives. The prior optional progress challenger normally does not even compare a full-health first-turn pair unless some other trigger fires. Moreover, chopping a single ranked list at three or four joint commands does not reserve alternatives for *each* exposed slot.
* In the first three turns, when both sides have two actors, the optional verifier constructs a **hypothetical** world from the controller's own side and spectator-visible facts. It tests the already-accepted actor choice against a bounded set of opposing joint commands with two fixed, matched native RNG seeds. It reserves coverage for joint damage (including two spread attacks), opposing guard + attack, and Tailwind/Trick Room + attack from either eligible slot. It does not enumerate every damaging move, target, build, switch, lead or backline.
* Only if a modeled line loses two friendly Pokémon while taking fewer than two foes does the verifier compare candidate responses: the actor, direct damage, a guard or pivot for each slot paired with an attack, and interruption/redirection where the sampled menu supports it. The challenger must reduce the number of matched double-loss cases, introduce no new ones, not increase total friendly KOs across the compared cases, and not concede a KO that denied fresh opposing speed control. It also has to improve the matched board score at both the end of that turn and after a real native continuation including replacement prompts. This is deliberately **not** a global reward for keeping units alive or a blanket rule to Protect. A well-timed trade is often better.
* The essential actor and optional verifier run in **separate persistent workers**. The actor is computed exactly once; only a completed comparison against the same accepted command, revision and legal menu can replace it. Both workers together share a ceiling of 480 native `Battle.choose` calls and a three-second end-to-end decision budget. The verifier cutoff reserves 300 ms for returning. A verifier killed by the watchdog is parked for the rest of the match; it cannot cold-start the next turn's actor. Worker setup is outside the decision clock and included in whole-game cost below. Native-call counts are not measures of all CPU work: enumeration, serialization, mapping and judgment still cost time.

### Directed native case

A synthetic, partially depleted Mega Salamence + Rillaboom against Charizard-Mega-Y + Sylveon under sun reproduces the *actual unchanged actor's* Tailwind + Wood Hammer into Sylveon. Three of four matched reply/seed cells cost both leads for fewer than two opposing KOs. Hyper Voice + switching Rillaboom into Heatran brings this to zero of four and clears the second-turn comparison. This is **not** an exact reconstruction of a private game or evidence the switch would have won it. Ordinary moves and the replacement are selected by the engine, not inserted as the expected command at runtime.

### Two real failure modes found by playing the experiments

1. The first controller used one worker for the seed and its expensive verification. A late verification retired the already-warm actor. Following moves then missed before making even one simulator call. Its full development run had **7 zero-call generic fallbacks**. A regression now deliberately blocks a real verifier thread, observes its termination, and checks that the **same worker generation** supplies the actor on the following turn.
2. A first narrow double-loss guard went **0/4 vs the baseline's 4/4** on the rain registration. In a hash-checked seed-55351 replay, the actor's turn-two Draco Meteor + Wood Hammer removed Pelipper before Tailwind. Protecting Salamence blocked Archaludon's Draco Meteor but left Pelipper free to set Tailwind; later Floette and Basculegion won. The reconstructed Pelipper set already contained Tailwind. The reply list contained Weather Ball + Draco Meteor and Protect + Draco Meteor, **not Tailwind + Draco Meteor**. The final variant explicitly covers that coordination and vetoes newly conceding speed control by foregoing a KO. All four previously regressed seed/seat cases reproduced the baseline's winning public transcript, **by retaining the actor**, not by beating it. This is a directed repair check; it is not part of the independent final comparison.

## Experiment design

Each of the four development/independent rounds below used 48 first-attempt native games on the pre-guard public-state projection (base tree equivalent to `8d9d4e8`). The separate integrated check below reruns the final design with the release’s companion Protect projection in **both** arms. Each round used: six public M-D registrations × two seeds × both *physical* seats (the same practice team swaps sides) × unchanged public actor versus challenger. The opponent is the unchanged frozen public actor on its own information, not the simple rule policy of two-click Watch. The practice six and stock preview are fixed. For the first seed both teams use stock preview; for the second the opponent uses registration slots 1, 2, 5, 6. Arms alternate ordering across cells. Every completed match is replayed from its submitted commands, and its terminal outcome and public transcript hash checked. Fallbacks count in results. Each game runs on one Linux logical CPU with the same nominal three-second deadline. Actual timing and turn-level RNG diverge after actions, so compare paired outcomes, not merely seeds or score changes.

The frozen public panel and sources are in [the registration manifest](../tests/fixtures/competitive/md-recovery-panel-v1.json). Set fields missing from the public sheet are imputed there. Rounds 1 and 2 reuse the same six high placers with different seeds; rounds 3 and 4 use *different* six-registration subsets of the existing Kirlia public panel, never adjusted against that round's outcomes beforehand. The latter are archetype stress registrations, **not** six new tournament champions. Some share event context, players are simulated, and all opponents use the same policy. Results are neither random ladder strength nor a direct measure of the active game advisor.

| Round (seeds) | Wins: actor → experiment | Generic fallbacks | Hard expiries | Experiment first / final p95 (ms) | Actual early double losses: actor → experiment |
|---|---:|---:|---:|---:|---:|
| Shared worker (50821, 51991) | 9/24 → 9/24 | 7/131 | 10/131 | 637 / 3014 | 7 → 4 |
| Isolated, broad (53227, 54833) | 15/24 → 14/24 | 0/132 | 0/132 | 328 / 1927 | 2 → 4 |
| Isolated, double-loss gate (55351, 56779) | 16/24 → 12/24 | 0/151 | 0/151 | 390 / 1646 | 4 → 3 |
| Final: tempo coverage + gate (57829, 59141) | 17/24 → 17/24 | 0/124 | 0/124 | 650 / 1259 | 2 → 2 |

Actual early double loss means losing at least two friendly Pokémon on one of turns 1–3 while taking fewer opponents on that turn. It is not synonymous with losing a game. The baseline had zero fallback/expired decisions in all four rounds. The second and third variants had one and two optional watchdog timeouts respectively; the final variant had two. These optional expiries are counted separately from actual decision expiries.

* **Shared (top 1–6):** wins per registration (actor:experiment, four games each): top-1 0:0, top-2 0:0, top-3 2:2, top-4 2:3, top-5 3:2, top-6 2:2. Paired roster-resampling interval for difference: [-12.5, 12.5] percentage points.
* **Isolated broad (same top 1–6):** wins per registration (actor:experiment, four games each): top-1 2:2, top-2 0:0, top-3 4:4, top-4 2:2, top-5 4:3, top-6 3:3. Paired roster-resampling interval for difference: [-12.5, 0.0] percentage points.
* **Narrow risk (archetype registrations):** wins per registration (actor:experiment, four games each): commander 4:4, rain 4:0, snow 2:2, sun 2:2, tailwind 0:0, trickroom 4:4. Paired roster-resampling interval for difference: [-50.0, 0.0] percentage points.
* **Final (different archetype registrations):** wins per registration (actor:experiment, four games each): defense 2:2, priority 4:4, redirection 2:2, sand 4:4, screens 4:4, setup 1:1. Paired roster-resampling interval for difference: [0.0, 0.0] percentage points.

**Before integrating the companion Protect projection:** both arms won 17/24 (70.8%); all 24 paired outcomes agreed. Two of 124 decisions changed the actor choice, two transcripts changed, no opening changed. Zero generic fallbacks or expired decisions (122 actor and 124 experimental decisions). First-answer p50/p95: 105/507 ms actor and 103/650 ms experimental. Final p50/p95: 106/507 ms and 322/1,259 ms. Native calls: 244 vs 1,174. Mean process CPU per complete game including both controllers, startup and replay: 5.56 s vs 8.90 s. Of 62 completed checks, two met the hazard condition. Keep the frozen actor as the default; no evidence here justifies retraining or a general strategic upgrade.

The intervals are descriptive percentiles across all resamples of the six **paired roster blocks**, not a binomial interval treating seats or turns as independent. The final event-group resampling interval is also [0, 0]. Identical outcomes on every block necessarily collapse both intervals; they do NOT establish true equivalence or exclude a substantial effect on untested teams. Five distinct events, correlated physical-seat pairs, only two draws per seat, one controlled practice six, one opposing policy and one hypothesized public build world limit generalization. The final exercise neither estimates the chance of winning the original reported battle nor diagnoses why a different recorded advisor ran out of time.

## Combined release check

The same final six registrations, seeds, bring orders, opposing policy and both physical seats were run again with the companion offline Protect-ledger changes in **both** arms. All **48/48** first-attempt games completed and independently replayed. These are repeated cells, not another 24 independent pairs. They do not establish a before/after causal effect of the Protect fix: the timed campaigns differ in host scheduling as well as code.

| Integrated observation | Unchanged public actor | Optional survival verifier |
|---|---:|---:|
| Match wins | 18/24 (75.0%) | 17/24 (70.8%) |
| Valid computed incumbents; generic fallbacks | 121/121; 0 | 123/123; 0 |
| Final return past 3 s | 0/121 | 2/123 |
| First valid incumbent p50 / p95 | 193 / 766 ms | 169 / 1,401 ms |
| Final return p50 / p95 | 193 / 769 ms | 406 / 2,618 ms |
| Native calls at decision cutoff | 242 | 1,095 |
| Mean process CPU seconds per complete game, incl. both workers/opponents, startup and replay | 10.37 | 15.23 |
| Losing early double-KO trades | 2 | 2 |

First-valid time is when the controller accepted a legal command; the standalone arena applies its selection only when the controller actually returns. Four auxiliary verifications timed out; two final returns exceeded three seconds although a valid actor answer was available earlier. The optional route's generic transport phase labeled `actor` covers both workers; use the dedicated `survival_calls`, `survival_exit`, `survival_timeout`, first-valid and final metrics instead of interpreting that phase as neural inference. One experimental command overrode the actor, no opening changed, and two paired transcripts differed.

Per registration (wins out of four, actor:challenger): defense 2:2, priority 4:4, redirection 2:2, sand 4:4, screens 4:4, setup 2:1. Difference −4.17 percentage points, descriptive paired-roster percentile interval [−12.5, 0] pp; grouped by the five events [−9.375, 0] pp. The setup case that changed result (seed 57829, practice team in p2) had **no survival override**: the separately timed *opposing* public actor fell back on turns 1 and 2 in the actor arm, but not in its paired challenger game. We retain the measured outcome and do not credit that extra win to a superior policy. No evidence supports promotion; use the ordinary actor by default. The integrated raw ledger is `docs/evidence/practice-survival-integrated.jsonl.gz`.

## Reproduce

1. Install the repository's pinned M-D simulator. This study used upstream `362d3972f02ecc7a1cf69de7d4415e37754202df`. No model download is required.
2. Run a no-input demonstration above. Run `node --test tests/js/practice-survival.test.cjs` for the directed native hazard, per-slot defense alternatives, stale anchors, partial work, real worker retirement, and speed-control coverage. For the prior progress and product controls add `tests/js/practice-progress.test.cjs tests/js/recovery-product.test.cjs`.
3. To run the final competition from the repository root in PowerShell (new output files required):
```powershell
foreach ($r in 'screens','sand','redirection','priority','setup','defense') {
  node tools/practice_survival_trial.cjs "recovery-$r" "survival-$r.jsonl"
}
python tools/practice_survival_report.py (Get-ChildItem survival-*.jsonl).FullName
```
Use a consistent CPU allocation. New timed outputs can differ, especially when other work shares the machine. The stored first-attempt outcomes are not retrospectively replaced by retries.
4. Independently summarize any archived round: `python tools/practice_survival_report.py docs/evidence/practice-survival-final.jsonl.gz` (replace `final` with `shared`, `broad`, or `risk`). The four directed rain repairs are separately archived as `practice-survival-directed-rain.jsonl.gz` and **excluded** from the final strategic comparison.
5. For an exact earlier controller/harness, use a disposable checkout at the release containing this report. Restore the state-construction versions used in the first four rounds there: `git restore --source 8d9d4e8 -- tools/recovery_projection.cjs tools/practice_progress_policy.cjs`. Do not do this when reproducing the integrated final report. Decompress the corresponding `docs/evidence/practice-survival-{shared,broad,risk}.patch.gz` to a file and `git apply` it there. These source-only patches are relative to the final controller snapshot and restore the original design, registrations and seeds. Rounds 1 and 2 used `recovery-top-1` through `recovery-top-6`; round 3 used `recovery-{rain,sun,snow,commander,trickroom,tailwind}`. Call the same per-registration trial command as above. Never apply a research patch to your working tree by accident.
