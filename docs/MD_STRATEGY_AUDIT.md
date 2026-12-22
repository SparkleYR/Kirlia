# Independent Regulation M-D strategy evaluation

22 December 2026 UTC · Champions 1.3.0 · Showdown revision `362d3972f02ecc7a1cf69de7d4415e37754202df` · Kirlia planner from `eb72d23`.

**Regulation correction.** The Las Vegas Regional used M-C under its event-specific rules. The Las Vegas figures below describe M-C registered teams tested in the M-D simulator as a cross-format stress test. The community and replay panels used M-D. Las Vegas sheets are excluded from the live M-D opponent evidence. [Event regulation and teams](https://limitlessvgc.com/tournaments/452/teams) · [Event-specific rule confirmation](https://victoryroad.pro/category/events/page/4/)

## What explained the original results

| Kirlia leads | Reserves | Wins as player 1 | Wins as player 2 |
| --- | --- | ---: | ---: |
| Salamence and Sneasler | Heatran and Primarina | 225/240 | 226/240 |
| Salamence and Sneasler | Heatran and Incineroar | 235/240 | 235/240 |
| Incineroar and Sneasler | Salamence and Primarina | 239/240 | 238/240 |

The original trial used the same frozen actor on both sides. It fixed Heatran and Mega Charizard Y to lead, with Baxcalibur and Rillaboom in reserve. I reproduced the original seed and style assignments, then swapped seats while keeping each team's style stream attached to the team. Identical opposing teams and builds produced 121/240 wins for the tracked team in the mirror control. Reversing the order of the equipped moves on the opponent's sheet shifted the original six from 225 to 235 wins in the player-one run. This shows sensitivity to shortlist order and its seeded proposal noise.

The opponent played only three opening pairs and selected zero pivots or Ancient Power lead attacks in these three controls. Sneasler targeted Heatran with Close Combat in all 240 openings with each selection. When it led beside Incineroar, Fake Out targeted Charizard every time. Heatran's side ended turn one down a Pokémon in 203/240 games in that line, with no corresponding loss on Kirlia's side. In a further check on the reconstructed opponent six, changing the selection and lead policy and searching joint actions brought the original four down to 4/16 wins in one tested build. The same build and selection gave the frozen opponent 0/60 wins.

The control supports a genuine advantage for those openings against the responses the frozen actor generates. Most of the extreme margin was specific to the roster, forced lead and poor policy response. The seat swap, mirror and simulator checks found little evidence of a seat artifact or illegal mechanic causing it. An exploit outside these checks remains untested. The original score measured the **actor** piloting the team.

## Live data and evaluation sources

- Kirlia's live set prior contains 3,226 validated registrations from 74 community M-D events ending at the 17 December collection cutoff. It conditions set hypotheses on teammates and revealed information. The move model also uses public Showdown executions and simulated position pressure. Published placements, Pokémon and sets establish actual roster construction. They have no per-turn target labels. [Live field record](MD_FIELD.md) · [Execution-model audit](DOUBLES_ENGINE_TRAINING_AUDIT.md) · [Limitless data contract](https://docs.limitlesstcg.com/developer/tournaments)
- The live actor is a learned linear scorer over a heuristic shortlist. It was optimized on self-play scores using teams derived from public standings. The exact Stat Points were inferred for simulation. Silph Scope was checked as a ranked-usage and leaderboard source. The deployed planner has no Silph Scope feed and this evaluation found no public turn-by-turn expert-action feed there. Aggregate usage is useful for set hypotheses. [Self-play record](MD_SELFPLAY.md) · [Silph Scope usage](https://silph-scope.com/usage) · [Silph Scope ladder](https://silph-scope.com/ladder)
- The new community panel uses nine distinct published high-finishing sheets from 19–21 December. They include the winning Salamence and Sneasler team from the 157-player Charity Christmas event. The panel keeps moves, items, abilities and natures as published and brackets the unknown Stat Points. [Charity Christmas standings](https://play.limitlesstcg.com/tournament/6b15d5ab13afd1a674545b60/standings) · [Metal’s Meteor Mash-Up #12 standings](https://play.limitlesstcg.com/tournament/6b1f5adad3a8bbad636694f2/standings) · [Extreme Speed standings](https://play.limitlesstcg.com/tournament/6b24648d0b0fde77631e03b7/standings)
- A separate panel uses the four highest-placed Las Vegas Regional Masters sheets. Conner Pietrusinski finished third with both Salamencite Salamence and White Herb Sneasler. Joseph Ugarte finished fourth with Ancient Power on Mega Charizard Y. Those sheets were cross-checked against the event results and used as scrimmage inputs. The automated policies made the battle decisions. [Official results](https://www.pokemon.com/us/play-pokemon/regionals/2027/las-vegas/event-results) · [Published standings](https://standings.limitlessvgc.com/0048/standings) · [Third-place sheet](https://standings.limitlessvgc.com/0048/player/0677/teamlist) · [Fourth-place sheet](https://standings.limitlessvgc.com/0048/player/0877/teamlist)

## Opponent panel

All configurations used the same player six and frozen preview. Each build and seed was played in both seats. For each published opposing six, one trial condition paired an offensively allocated spread with learned preview. The second paired a bulky spread with a distinct fixed bring and lead order. That design tests varied builds and choices together. It does not separately estimate their contributions. The search opponent independently enumerates its own shortlist, tests several ranked possible replies, and picks by immediate board value. It has simulator state access and rolls forward independent random seeds. The imitation opponent independently learns a move-frequency bonus by species and turn from 1,969 observed executions in 98 older public Showdown games. Its switch and target logic are heuristic. The three hand-authored policies use different rules for pressure, speed control, guarding and pivots. The frozen actor was included as a control.

| Opponent policy | Community wins | Community 95% roster bootstrap interval | Las Vegas wins | Las Vegas 95% roster bootstrap interval |
| --- | ---: | ---: | ---: | ---: |
| Heuristic | 214/360 | 49–69% | — | — |
| Aggressive | 252/360 | 59–80% | — | — |
| Defensive | 259/360 | 61–82% | 137/192 | 39–100% |
| Independent replay imitation | 250/360 | 56–83% | — | — |
| Same frozen actor | 232/360 | 51–78% | 154/192 | 63–98% |
| Independent search | 49/108 | 29–65% | 35/64 | 34–70% |

The nine community results against independent search ranged from 17% to 100% when averaged within a roster. Against community search, the two seats were 25/54 and 24/54. The bootstrap resamples the nine community rosters or four official rosters, not the individual games. These are descriptive intervals over the tested configurations. Official and community event populations, real opponent behaviours, repeated players and simulator differences are outside those intervals.

## Search ablation and held-out human positions

The actor-only arm uses its native heuristic proposals and learned linear scores. There is no independent neural layer to isolate. Search-only runs the production search with actor availability disabled in the benchmark process. This removes learned proposals and learned continuations. The switch preservation bonus gated by the actor is also disabled, so the ablation changes that package as a whole. The combined arm uses the frozen planner as shipped.

| Policy | Wins against defensive | Wins against independent search | Same move or switch as the observed player |
| --- | ---: | ---: | ---: |
| Actor only | 10/12 | 2/12 | 19/66 |
| Search only | 8/12 | 6/12 | 29/66 |
| Combined | 10/12 | 10/12 | 29/66 |

The full-game ablation has six opposing rosters, two opponents and both seats. The snapshot adapter provided each arm with the same known party and sets. This is an open-information sample with one seed pair per configuration. The human comparison uses 42 pre-decision positions from 22 unique public Showdown player pairings, one game per pairing. The held-out games were uploaded on or after 20 December and checked against the local older replay IDs. The benchmark preserved all 42 in the failure denominator. The 38 successful positions supplied 66 distinguishable moves and voluntary switches. Only four successful positions had a previously seen healthy reserve. The three methods were evaluated with the same reconstructed open sheet and two plausible Stat Point spreads. Full command agreement, targets, player skill and hidden switch choices are unverified. Passive, flinched and otherwise unexecuted choices remain unlabelled. A match here measures agreement with an execution, even if the execution was strategically poor. Game-cluster 95% intervals were 16–40%, 30–59% and 29–58%, respectively. Combined and search-only chose different lines in nine scored positions despite the equal total.

Four held-out positions failed during Encore simulation with an undefined `failencore` flag. That is a general failure in the frozen simulator/search integration. It occurs in the decision simulation, before a recommendation can be scored. It is recorded as a missing decision, with no planner change made.

## Preservation, switching, Tailwind and backline

Each intervention used a fresh public roster, a simulated board and five paired random seeds per distinct opposing reply. The same independent heuristic played both continuation sides starting on the next request. In 12 cases, I recorded both the immediate utility delta and terminal trial counts for the three finalist lines.

| Probe | Result |
| --- | --- |
| Unique Ground immunity against an opposing reserve | The score for keeping an otherwise identical Gyarados gained 0.14 when Excadrill had Earthquake and the own four were known. When the party was unconfirmed, the extra role value disappeared. |
| Preserving a switch in a losing exchange | Against the Meteor Mash-Up winner's Rillaboom and Primarina under one remaining Tailwind turn, the chosen Wood Hammer and Heat Wave line won 7/10 independent continuations. Wood Hammer into the other slot and a Heatran switch to Salamence won 10/10. The largest immediate score belonged to a two-attack line that won 5/10. |
| Tailwind duration | Going from one to three turns changed the continuation ranking in that matchup, but the planner's recommendation stayed the same. With three turns, its original line won 10/10 and the switch line won 7/10. Simulated expiry matters. The evaluator still assigns a flat bonus to an active Tailwind. |
| Backline matchup | Changing one reserve from Primarina to Incineroar changed the chosen switch into Tyranitar and Excadrill. In another probe against the Meteor Mash-Up winner, the same change left the recommended moves unchanged while their wins fell from 7/10 to 2/10. |

These probes establish that the engine can respond to immunity, available switches, timer expiry and a reserve identity. They also expose missed preservation and timing decisions. The immediate search score measures position value. The terminal trial count depends on the assumed reply, stat points and continuation policy.

## Mechanics and reproducibility

Standalone pinned M-D checks passed for automatic retargeting after the selected foe faints, Protect resetting after another action, first-turn Fake Out becoming unavailable on the next turn, and Mega Charizard Y consuming the side's Mega Evolution and setting sun. The local recorded regression also exercises the Mega, Protect and Fake Out state tracking. The held-out Encore errors remain separate from those passes.

The [public source manifest](md-strategy-sources.json) keeps the accession IDs. Git stores scripts and aggregate results. Raw public replays, local phone data and generated records stay under ignored directories. Run from the Kirlia repository root with the pinned M-D simulator installed.

```powershell
python tools/setup_simulator.py --regulation M-D
python tools/strategy_sources.py
node tools/strategy_eval.cjs mechanics
node tools/strategy_eval.cjs control > out/strategy-1221/control.jsonl
node tools/strategy_eval.cjs intervene > out/strategy-1221/revised-intervene.jsonl
0..2 | ForEach-Object { node tools/strategy_eval.cjs panel $_ > "out/strategy-1221/revised-panel-$_.jsonl" }
node tools/strategy_eval.cjs regional > out/strategy-1221/regional.jsonl
node tools/strategy_eval.cjs ablation 0 > out/strategy-1221/ablation-0.jsonl
1,2,4,7,8 | ForEach-Object { node tools/strategy_eval.cjs ablation $_ > "out/strategy-1221/revised-ablation-$_.jsonl" }
0..3 | ForEach-Object { node tools/strategy_eval.cjs heldout $_ > "out/strategy-1221/heldout-$_.jsonl" }
node tools/strategy_eval.cjs strategic > out/strategy-1221/strategic.jsonl
node tools/strategy_eval.cjs preservation > out/strategy-1221/preservation.jsonl
python tools/strategy_summary.py
```
