# Tournament-roster study: M-D simulated practice

**What this measures:** six high-placing human registrations, not six matches against those humans. All actions and positions below came from offline simulations. The connected advisor, capture, default search and neural weights are unchanged. No verified top-ladder ranking, official championship result, or general competitive win-rate gain is claimed.

## Which rosters?

For each public online tournament, take the highest placed complete, M-D-legal top-eight registration whose exact six did not match the screened Kirlia inputs. For the warm preview replication take the next qualifying registration, rejecting any with five or more species in common with a selected primary or secondary six. This filter is decided by registration/placement, not agent scores. Three distinct primary compositions and three additional *registrations* for replication; Pokémon still overlap and two events share an organizer.

| Event (December 2026) | Primary, used for decisions/endgames/cold preview | Fresh compositions for warm preview |
|---|---|---|
| [MetaVGC Arena #7](https://play.limitlesstcg.com/tournament/6b18276a13afd1a674546c27/details), Dec 12, 107 entrants | [1st, aerxdri](https://play.limitlesstcg.com/tournament/6b18276a13afd1a674546c27/player/aerxdri/teamlist), Heatran/Floette + Regieleki/Staraptor speed control | [4th, UrsavoGN](https://play.limitlesstcg.com/tournament/6b18276a13afd1a674546c27/player/ursavogn/teamlist), Hisuian Decidueye/Latias/Incineroar |
| [Talon's Fight Club #114](https://play.limitlesstcg.com/tournament/6ad8edbe8a8383117e3f0baf/details), Dec 18, 108 entrants | [3rd, annoyedpowere](https://play.limitlesstcg.com/tournament/6ad8edbe8a8383117e3f0baf/player/annoyedpowere/teamlist), Dragonite/Kingambit + Raichu/Rillaboom | [5th, ChwarVGC](https://play.limitlesstcg.com/tournament/6ad8edbe8a8383117e3f0baf/player/chwarvgc/teamlist), Whimsicott/Regidrago + Staraptor |
| [MetaVGC Arena #8](https://play.limitlesstcg.com/tournament/6b203e62d3a8bbad63669aa7/details), Dec 19, 72 entrants | [2nd, braydenthe](https://play.limitlesstcg.com/tournament/6b203e62d3a8bbad63669aa7/player/braydenthe/teamlist), Staraptor/Raichu + Whimsicott/Baxcalibur | [5th, Simba92](https://play.limitlesstcg.com/tournament/6b203e62d3a8bbad63669aa7/player/simba92/teamlist), Alolan Ninetales/Metagross + Heatran/Annihilape |

**Source and legality.** The [published Limitless standings API](https://docs.limitlesstcg.com/developer/tournaments.html) provides placement, species, item, ability, nature and four moves. Those fields were imported without altering the player's build. Stat Points were **not** published; a fixed nature/attacking-role-based 32/32/2 allocation was used for every set. Reference bring order `1234` and opposing decisions are experimental assumptions, **not** observed tournament choices. The platform metadata confusingly labels the two Arena events **M-C** and Fight Club **CUSTOM**. The organizers' linked written rules explicitly say **M-D**. We also checked the [official M-D start/end announcement](https://www.pokemon.com/es/noticias/el-reglamento-m-d-ya-esta-disponible-en-pokemon-champions) and validated all six registrations against native `gen9championsvgc2026regmd`, simulator revision `362d3972f02ecc7a1cf69de7d4415e37754202df`. Event-specific eligibility is not inferred from the API category alone.

**Exposure audit.** Zero exact six hits in 1,766 distinct field rosters (also reconstructed from individual teammate context), 42 explicit prior top sheets, 64 unique legacy/clock/smoke/practice benchmark sixes, or 109 documented preview challenge opponents. Three higher finishers were passed over in the primary cohort because their exact sixes were already in those priors. Conversely, **15/18** exact species + ability + item + nature + moves signatures in the primary and **18/18** in the replication already existed in our public sources. The frozen closed-sheet model split lists 151 training games with early-December split cutoffs; 117 training games had unknown event IDs and row-level training records were not shipped with the model. These are *held out against enumerated sources*, not proven novel everywhere. A roster after a model cutoff may repeat an earlier team. There is no evidence that Kirlia lacks tournament moves wholesale.

## Decision time: same-board control

The opt-in `--lean-replies` policy retains fresh Fake Out, guard/switch and matching transform/non-transform reply reservations; scores one ranking per side instead of three, memoizes action labels and reuses exact native transitions. Maximum comparison grids per world: *expanded* 4×6×1 then 8×6×2 versus *lean* 3×5×1 then 6×5×1. This changes both breadth and sampling noise. A partial grid never replaces an earlier valid incumbent. No computer/device input or live search path changed.

Freeze the same spectator-prefix and verified forecast once per primary opening (3 hidden worlds each). Each arm gets an independent warmed worker, the same 5-second policy clock plus 8,192 native-choose ceiling. Parent rechecks legal actions and timestamps. Shared forecast construction took 26–48 ms and is **excluded** from this matched-position table; normal full matches below include it. Accuracy coverage is audited outside the timer on the exact modeled worlds, not actual revealed opponent intentions.

| Arm | First valid ms, in roster order | Total ms for same three openings | Fully refined |
|---|---|---|---:|
| Stock | 2073 / 603 / 369 | 5014 / 5003 / 3791 | 1/3 |
| Expanded | 712 / 457 / 357 | 5063 / 5007 / 5009 | 0/3 |
| Lean | 771 / 344 / 443 | 2170 / 2793 / 2333 | 3/3 |

Of 8 worlds in which the same command was legal both with/without Mega, stock actually compared both in **0**, expanded in **5**, lean in **8**. The lean arm used 186 counted simulator calls on each opening; some setup and speed-control combinations were still omitted. A lower search cap is not, by itself, a better tactical decision. [Full matched opening metrics](evidence/tournament-opening-control-v1.json).

## Full simulated decision campaigns

Both seats, seeds 63301/63349, three frozen primary registrations, same assumed four, same opponent defensive policy, model and 5s/8,192 ceilings. All **36/36** games reached a native outcome; each arm includes fallbacks. Opponent/policy are not human tournament players. The earlier 2.73× median on the *synthetic* panel is a separate population.

| Decision arm | Wins | Decisions | First valid median / p95 | Total median / p95 | Expired | First-legal fallback | Native calls observed (lower-bound decisions) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Stock | 10/12 | 74 | 248 / 3,346 ms | 3,287 / 5,011 ms | 22/74 | 1/74 | 21,590 (22) |
| Expanded | 11/12 | 71 | 1,082 / 3,490 ms | 5,002 / 5,073 ms | 41/71 | 1/71 | 27,444 (40) |
| Lean | 12/12 | 78 | 187 / 1,154 ms | 1,847 / 5,155 ms | 9/78 | **5/78** | 12,938 (4) |

Totals can exceed the acceptance clock because the parent may return late; an expiry need not mean a missing recommendation if an earlier incumbent was accepted. First-valid times are conditional on receiving a valid computed choice (stock 73/74, expanded 70/71, lean 73/78), not on merely having a first-legal fallback. Each arm visited different subsequent positions; use the fixed-opening control above before attributing speed differences to the algorithm. Relative to the expanded arm, the lean median is 63% shorter (5.00→1.85s), but its p95 is *not* lower. Counts include incomplete refinements where instrumented; an interrupted count is a lower bound, not a complete CPU measurement.

Per roster (stock / expanded / lean): **Arena #7: 4/4/4 wins of 4 each; Fight Club: 2/3/4 of 4; Arena #8: 4/4/4 of 4**. Both stock losses occurred on the same Fight Club seat. Paired effects: lean minus stock +16.7 points (3-roster descriptive percentile interval **0 to +50**), lean minus expanded +8.3 (**0 to +25**). Per seed, wins of six: 63301: 5/5/6; 63349: 5/6/6. This is a promising *efficiency* result, not proof of stronger general play.

**Availability is not solved.** All five lean fallbacks occurred in one seed-63301 Arena #7 game on turns 5–9. Each entry reported three modeled worlds, zero recorded native calls, no accepted incumbent, and 5.12–6.42s total. The scored run did not capture a precise phase/reason. An isolated same-seed rerun with stage telemetry ended at turn 5; it accepted five refinements, with 15–58 ms adapter time and zero fallbacks. That is a different trajectory, **not a successful reproduction or a fix**; neither worker contention nor forecast delay is proved to be the original cause. Retain counters and cutoff reason per turn in future timed runs; require evidence on late boards and independent rosters before promoting the opt-in. [Separate diagnostic](evidence/tournament-fallback-probe-v1.json).

Inspect all timing strata without installing model weights: `python tools/tournament_results.py --evidence docs/evidence/tournament-decisions-v1.jsonl.gz`. The [portable rows](evidence/tournament-decisions-v1.jsonl.gz) exclude opponent registrations, raw human/device data and models.

## Preview

The cold pilot generated complete ordered plans only after setup. Stock selected in time on **one of three** registrations. The new plan generator missed **all three** cold 5-second deadlines. With a common fallback and both seeds/seats counted, the stock arm won 8/12 and the experimental arm won 10/12; the latter used the fallback for **every** match. This measures fallback behavior, not stronger planning.

In the separately locked warm replication, initialize both workers before opening the 5s selection clock. Publish a validated stock choice first. The challenger considers **90 distinct lead/reserve combinations** against **15 possible opposing lead pairs** and alternative public set signatures; it compares coordinated damage, ability to act before being removed, defensive switches, reserve matchups and incomplete matchup coverage. Only a complete validated plan received before the deadline can replace stock. This is a small, uncalibrated worst-case/average mixture, not a learned distribution of the opposing lead. No hidden registered opponent sheet enters the chooser.

| New roster | Stock | Stock with coherent plan option | What happened |
|---|---:|---:|---|
| Arena #7, 4th | 4/4 | 4/4 | Only 2 prior Hisuian Decidueye entries (gate requires 12); retained stock 1345. |
| Fight Club #114, 5th | 0/4 | 2/4 | 1245 changed to 1625. |
| Arena #8, 5th | 0/4 | 4/4 | 2514 changed to 1623. |

**4/12 vs 10/12** against a fixed frozen-actor continuation, two disjoint seeds and both seats. No generic fallback or warm expiry; stock was available at about a quarter second (median). +50 percentage points across three roster blocks, block deltas 0/+50/+100; descriptive cluster-bootstrap [0,+100] points. This range is a sensitivity description, not a reliable population confidence interval from three rosters. Both rivals used the same assumptions and own team; this is not a preview + full staged planner win-rate test. See [trial metrics and the reproduction command](tournament_preview_v1.md) for startup time; the 5s warm decision is not a 5s first-process-start guarantee.

### Does the preview gain survive a different opposing opening?

**No overall gain in this stress test.** Freeze the same six stock/challenger choices above: no re-selection, editing, or retraining. Rotate tournament registration order to `1234`, `3456`, and `5612` so every opposing Pokémon leads once and appears twice. Use new seeds 64711/64723 and both seats: all 72 games finished. Stock **23/36**, coherent **23/36**. Across opposing orders the bracketed win counts (each out of 12) were 4→6, 8→6 and 11→11. Across the three rosters they were 7→7, 8→4 and 8→12. Thus one composition improved and one regressed when the opposing four changed. The initial scorer never saw the withheld registered opposing order: the initial *evaluation* was too narrow, not evidence of leakage. These rotations are deliberately unweighted, not a fitted human lead distribution. Do not add the 72 games as new independent rosters, or imply the chooser is equally good on each team. Next test preview plans against *multiple* plausible opposing bring-fours on entirely new event clusters rather than one fixed order. [Paired evidence and reproduction command](tournament_preview_sensitivity_v1.md).

## Endgames

From neutral play on the primary tournament-derived registrations, freeze the first qualifying position with at most two Pokémon left on each side and at least four turns played. Unlike three arbitrary demonstrations, the reporter enforces the selection rule and requires both seats. It compares the same legal candidate/reply shortlist at a 5s cooperative cutoff and a 144 native-transition cap: short-horizon expected/worst reply value vs up-to-eight-request terminal win/loss selection. Four separate, paired continuation seeds per position, fixed reference reply/continuation, no future outcome at selection. A nonterminal-at-bound short rollout is not a proved draw. The opponent's registration and assumed spread are available in this *open-sheet/specified-position* study; this is not hidden-state reconstruction.

| Arm | Held-out terminal outcomes | Actual transitions (all selections) | Median / p95 selection ms | Cutoffs / no valid incumbent |
|---|---:|---:|---:|---:|
| Short | 20W, 4L | 838 | 3,400 / 5,037 | 1 / 0 |
| Terminal | 20W, 4L | 168 | 545 / 1,068 | 0 / 0 |

Every position changed command, but **none of the 24 matched outcomes changed**, and every terminal ranking tied at the top. The work ceilings were identical; early terminal states made realized costs lower. No censored final games, no draws, no endgame-strength gain demonstrated.

**Additional sensitivity check (exploratory):** separate discovery/probe/search/evaluation seeds. Allow pressure and mixed Protect+attack options, and use an independent neutral probe to select the first board on which two legal root lines led to different known terminal outcomes under the same reply/seed. In 30 neutral game starts, 22 qualifying late boards were probed with 610 continuations. Only two separated, **both from Fight Club**. Short, terminal and a zero-extra-simulation tie-break all chose the *same* action on both boards, each winning 8/8 held-out continuations. Do not pool these eight with the 24 above: different selection criteria, one roster represented. Next target is a larger pool of positions with decision-dependent outcomes, including forced switch, support+attack and 2v1 resource preservation across different opponents; measuring more seeds on already-solved boards will not settle it.

## Reproduce without distributing source sheets

Install the pinned M-D simulator and build the database as in [simulated practice](MD_SIMULATED_PRACTICE.md). From the repo root:

```powershell
$env:PYTHONPATH='src/python'
python tools/cache_tournament_panel.py --fetch
node tools/tournament_panel.cjs out/tournament-sources out/tournament-panel.json
node tools/tournament_panel.cjs out/tournament-sources out/tournament-panel2.json 2
```

Primary normalized SHA-256: `787bf921905ff2a41364fe6b5c41e94132d08c50e7c40197c6670c8df9bd8ec5`. Replication: `f2f6d48915a26e3f803c27f93c019c93993e63bd4fdac399412befe7ec55854b`. Public manifests under `tests/fixtures/competitive/md-tournament-provenance*` record the source hashes and complete excluded-placement trail. Original tournament exports, archive recordings and model files are never published.

```powershell
node tools/tournament_endgame.cjs out/tournament-panel.json | Set-Content -Encoding ascii out/end-rows.jsonl
python tools/tournament_endgame_report.py out/end-rows.jsonl out/tournament-panel.json
node tools/tournament_endgame_sensitivity.cjs out/tournament-panel.json | Set-Content -Encoding ascii out/end-sensitive.jsonl
python tools/tournament_endgame_sensitivity_report.py out/end-sensitive.jsonl out/tournament-panel.json
```

Exact timings depend on CPU, startup, scheduler and load; the reproduced result need not have the same bytes. A deadline run is never made eligible by giving it extra time. No model was retrained or promoted.

**Quick local sanity check** (model and catalogs already installed, from repository root):

```powershell
$models='out/engine/md/audit-v2/validated/models'
$db='out/champions-md.db'
node tools/practice_match.cjs $models $db snow-clock-3 63211 1 --lean-replies
```

With the tournament files materialized above, the raw campaigns can be repeated:

```powershell
$env:PYTHON='python'
$p='out/tournament-panel.json'
$h='787bf921905ff2a41364fe6b5c41e94132d08c50e7c40197c6670c8df9bd8ec5'
node tools/practice_lean_trial.cjs $models $db $p $h out/new-63301 63301 5000
node tools/practice_lean_trial.cjs $models $db $p $h out/new-63349 63349 5000
python tools/tournament_results.py --runs out/new-63301 out/new-63349
node tools/practice_lean_positions.cjs $models $db $p $h out/new-opening.json
```

On the measurement host the two full-game strata were separately CPU-pinned (seed 63301 on 0–3; 63349 on 4–5), balanced by arm within each; identical hardware allocation across seeds and a zero-contention end-user machine are not assumed. The public report includes each stratum as well as the pooled counts. A new run can time out differently or follow a different game trajectory with the same battle seed.

Follow-up: [four new tournament registrations, phase-attributed deadline misses, robust preview and decision-sensitive endgames](MD_ELITE_PRACTICE.md).
