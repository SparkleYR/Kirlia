# Completed M-D replay: evidence before strategy

This update changes completed-journal tools, not the phone service, default policy, preview, network weights, or controls. Leave the original recording unchanged: recorded decisions and outcomes cannot improve retroactively. The pre-Mega damage overlay, unknown entry age and lost Mega/guard evidence in historical live decisions were real issues; the fixes here apply when **reviewing a completed game**, not during a ranked match.

## Reproduce on a completed recording

Build the pinned M-D catalog and simulator as usual. From the repository root, with `PYTHONPATH=src/python` set (`$env:PYTHONPATH='src/python'` in PowerShell):

```text
python tools/review_completed_game.py --database out/champions-md.db --order-review COMPLETED_GAME.jsonl.gz
python tools/replay_phone_prefix.py --trace COMPLETED_GAME.jsonl.gz --database out/champions-md.db --models PRIVATE_MODELS --own-team ORIGINAL_OWN_SIX.txt --observation-index N --review-state --diagnose
```

The first command does not need the models or team export. The second replays OCR chronologically up to the selected frame using the frozen models and same-frame archived HUD labels. `--practice-sheet` is appropriate only if it actually is the registered six. The corrected CLI requires a single closed M-D recording with an explicit outcome. `--legacy-state` reproduces historical decoder behavior without the repairs. Neither modifies the archive. No screenshots, device overlay timing, hidden enemy sheet or submitted button presses are available. This synchronous reconstruction is **not** a real-time deadline test.

### What changes a reconstructed fact

| Fact | Positive evidence required | What is not enough |
|---|---|---|
| Mega state, exact form/ability, spent Mega | Active side and base match; a stone reaction maps the exact registered species to the database form, then a same-turn completion names that form. The middle of the verb can be damaged. | Stone alone, proposal, wrong Mega variant, vague name, conflicting forms or another side’s action. |
| First opportunity to use an entry-only move | A unique active departure binds the trainer to a side. The same trainer sends the new species, the next battle board confirms one matching slot change, and no move by that entrant was observed. Only fill an unknown age. | Matching species alone, a second simultaneous slot change, the own-side mirror’s move, unknown trainer, already-consumed turn or intervening capture gap. |
| Protect chain | Known prior guard use by this actor, plus its success banner from two distinct captured times. The success may end in “itsel”; duplicate views of one frame are not independent. | An attempted guard, a predicted guard, a different actor’s success, the last-move flag alone or a repeated read of one frame. |

The order diagnostic separately labels **both moves observed** and **proposal not observed before faint**. It abstains for overlapping sampled speed ranges, incompatible or unknown priorities, Tailwind/Trick Room, capture gaps, and a possible opposing Fake Out on the interrupted proposal. It cannot identify a Choice Scarf, an unrevealed ability, or an unexecuted input. It intentionally misses single-frame events.

## Three completed-game checks (22 decision turns)

* Game 1: six decision turns; no archived first-fight-board disagreements with these three narrow checks. That does not certify the whole tracker.
* Game 2: eight decision turns; one previously unknown entry age. The observed enemy Draco Meteor and subsequent own faint are useful **manual** evidence of a possible speed-world miss (100–165 sampled versus 189). The two OCR variants with the exact actor and move were from the same capture. The automated order grader abstains, rather than counting that frame twice. The item and own move are still unconfirmed.
* Game 3: eight decision turns. On turn 2, reconciling the mirrored switch makes the new enemy’s entry move legal. Two of three contemporaneous sets contained Fake Out even before the repair. In a paired offline diagnostic with the same first-entry candidate selection in both arms, legal enemy joint commands went from 55/70/94 to 76/94/94, and one screened reply now includes Fake Out (0/1/0 across worlds). **This is not exhaustive reply coverage and does not prove Grassy Glide wins.** A previous success of Protect in turn 7 changes turn 8’s repeated-guard search from 2/1 root/refinement samples to 6/6 in the measured replay. It does not establish a different optimal move.
* In that third game, positive turn-3 completion evidence restores the registered Mega on the turn-4 and turn-5 decision boards. Independent native tests give 189 Speed, Aerilate and no second Mega command versus stale 167. Turn 5’s opposing action still preceded the proposed attack and the faint; restoring 189 does not explain away the sampled opposing 122–154 speed band. Treat hidden speed as unresolved, not as a confirmed item.
* Turn 1 contained a separate display issue. Use `--compare-transform OWN_ACTOR MOVE FOE_TARGET` on a completed prefix to compare ordinary-hit ranges before and after a **legal** enemy Mega in the same sampled set. In the three first-turn worlds, base-form Wood Hammer into Froslass was **130.3–153.8%, 128.6–151.7%, 106.8–126.0%** (aggregate equals the archived 106.8–153.8%). Native Mega + Snow Warning, all else held fixed, gave **87.6–103.4%, 86.4–102.0%, 71.8–84.7%**. The reported survival around 8% is compatible with the modeled sets. These are conditional damage rolls, not weighted KO probabilities. No particular set, target choice, replacement, critical, or alternate win is inferred.

## Paired synthetic entry-age trial

A separate, frozen public-log experiment tests one **analogue** of the switch correction: do not count a fresh preceding-turn switch by a previously unseen opposing actor as a move. It does not parse OCR. The comparator has the same frozen model, budget (8,192), 5-second deadline per action, staged planner, defensive-search opponent, preview, seed and both seats. All 16 complete games count, including fallbacks. Four synthetic held-out rosters were not in the previous scored clock/factorial runs. Prior campaigns remain untouched.

| Metric | Original public-log projection | Corrected entry projection |
|---|---:|---:|
| Wins, including fallback | 7/8 | 8/8 |
| Tailwind / priority / snow / redirection (each out of 2) | 2 / 2 / 1 / 2 | 2 / 2 / 2 / 2 |
| Decisions / eligible entry opportunities | 64 / 20 | 56 / 20 |
| No timely recommendation, fallback used | 2/64 (3.1%) | 0/56 |
| Clock expired, **including** usable earlier results | 12/64 (18.8%) | 5/56 (8.9%) |
| Time to first valid, median / p95 (conditional) | 143 / 2,824 ms (62) | 149 / 3,019 ms (56) |
| Total decision time incl. fallback, median / p95 | 2,568 / 5,016 ms | 2,723 / 5,005 ms |
| Recorded planner nodes (some lower bounds) | 19,788 (12 censored) | 19,026 (5 censored) |
| Cumulative simulated match wall time | 187.50 s | 159.17 s |

Only one paired game flipped. Difference +12.5 percentage points; descriptive paired **roster** bootstrap [0, +37.5] points, enumerating all four-roster resamples. This is not a population guarantee. One seed, four roster clusters, a single opposing policy, fixed preview and wall-clock variability cannot establish competitive improvement. Total wall time above the cutoff can include returning an earlier incumbent or fallback. First-valid does not include decisions that never obtained one. Do **not** change default opponent selection, team, preview, terminal evaluator, or weights on this basis.

```text
python tools/report_postgame_entry.py docs/evidence/postgame-entry-v1.jsonl.gz
node tools/bench_postgame_entry.cjs PRIVATE_MODELS out/champions-md.db out/new-postgame-entry-trial
python tools/report_postgame_entry.py out/new-postgame-entry-trial
```

The sealed [contract](../tests/fixtures/competitive/md-postgame-entry-clock-v1.json) pins the panel, simulator, frozen manifest, seed, schedule and budgets. The [public rows](evidence/postgame-entry-v1.jsonl.gz) contain allowlisted synthetic game/decision metrics, not private traces, raw errors, player names or model weights; SHA-256 `8d4867bcd32cfafa3117ede96caf565cd1c776998042f21c0fe543c3b6a9b779`. Use separate clean output directories for replications; real wall-clock decisions are not bitwise reproducible. The reporter rejects missing, censored, duplicated or differently configured cells.

Next validation: matched repeated seeds and more independently held rosters; conditional coverage of Fake Out + guard/switch pairs; order evidence that distinguishes priority, status, action denial and actual speed changes before testing fast-set diversity; test preservation and lead changes using complete wins under the same wall clock. Keep all challenger policies experimental unless those outcomes support them. A time-synchronized independently labelled device recording is still needed for physical display/recognition latency and definitive on-screen inputs.

### Reading Encore and Fake Out action windows

Drag a finished English-language M-D journal onto **Review completed battles.cmd**
with species names enabled. The JSON field
`completed_battle_review.action_window_evidence.findings` separates:

* **Evidence available at the first Fight board:** a named opponent used Encore,
  the named recipient was told it must encore, and repeated its prior archived
  move. This corroborates the previous turn's application; it is not an exact
  expiry counter. No earlier recommendation is treated as illegal merely
  because the opponent applied Encore later that turn.
* **A menu restriction:** independent frames saying the named actor can only
  use one move. The report distinguishes corroboration before vs. after the
  first displayed action. This message alone does not establish the cause.
* **An unrecorded first action opportunity:** a named recall and sendout in
  sequence, the entrant in the vacated slot at the next Fight board, a team
  sheet with Fake Out, no intervening observed use, and unknown archived age.
  A later partner faint or replacement need not invalidate a proven switch.
  This is evidence of entry timing, not that Fake Out would flinch or win.

These checks abstain on missing corroboration, mirrored species, incomplete
opposing rosters or interrupted capture. They do not change the archive, rank
actions, modify the simulator, or learn between games.

### A rounded empty bar is not a witnessed faint

The real-species completed review (`Review completed battles.cmd`) exposes
`low_hp_reconstruction` when a matching result screen and terminal result are
present. It distinguishes a visible rounded `≈0% (bar)` from **no HP reading**
on a named slot with a recorded but unconfirmed KO. At that reading the KO is
unconfirmed, not disproved. Later evidence in the same turn and uninterrupted
entry is dated separately: an exact survival banner, named move execution, or
printed positive percentage. Two independent, closely spaced captures corroborate
it; a single clean frame stays tentative. A confirmed KO cannot be undone by a
stale HUD. A displayed percentage is not an exact hit-point count.

When available, the first saved reference's displayed adverse-reply actors are
listed, not treated as a complete list of simulated replies. No missing choices,
player inputs, alternative wins, or device fixes are inferred. The recorded
journal, live state and recommendation availability are not changed.
