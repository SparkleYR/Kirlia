# Does short-horizon verification actually improve an offline actor?

**Development trial, not a new default.** The comparison below uses simulated battles only. It does not analyze a phone feed, ask for real opponents' inputs or train new weights. Keep the standard public actor. Being able to explain a controlled position is not the same as winning more unseen games.

## Methods frozen before each campaign

* Both arms use the same frozen public actor, visible information, trainer bring, opposite rule opponent, seeded full native arena, per-turn parent deadline (3,000 ms) and total cap (480 native choices). The other controller plays the opposite seat; these are not matches against a human. Actor publishes first. An incomplete, late, unmatched or stale revision may not take its place. The real menu must accept both the candidate and the exact same comparison baseline; no change is allowed if compact slot remapping picked a different actor row.
* **V1** adds a projected one-world challenger when the actor guards, a foe is very low, an active ally is endangered, or Commander is publicly linked. Compare up to four actions and three replies. Carry each pair through its next actual move turn, including replacements, under paired simulator draws and explicit ranked continuation policies. Use a mixture of mean and worst estimated position (80:20). A challenger must improve on the actor by more than 0.18. For fully accounted-for small endgames with a solo active side, instead require all candidates and replies to finish natively within ten more move turns; delaying a loss does not increase its value. This is a comparison in one hypothetical build, not an exhaustive hidden-set search.
* **V2, development only**, was defined after analyzing V1 failures and tested on two new seeds, without consulting any independent holdout outcomes. Outside a fully accounted-for small endgame, it immediately retains the actor. It replaces an action only if **every** tested reply/seed wins for the candidate and the incumbent actually loses at least twice. Unfinished comparisons, marginal score tweaks, ties, and RNG differences among losing lines do not qualify. Remaining uncertainty about builds/replies is still real.
* Four previously used **synthetic** archetype rosters: snow, Commander, Trick Room and rain. Pair two player positions and two seeds per roster, alternating opponent fours 1234/1256 across seeds; the native practice preview fixes the trainer bring at 1356 in these games. A matched pair shares seed, both teams, ordered brings and player seat. Per-cell arm order alternates. Linux/Node 24.24, each of four simultaneous development shards pinned to a different logical CPU, same core within each paired roster. The CPUs were not reserved: another campaign shared host/core time during V2. This limits timing comparisons and is not an isolated latency benchmark. Process CPU covers the primary native game including startup; independent replay isn't timed. Further repetitions on a different host may produce different timely decisions, so don't substitute retrospective reruns for the original first attempts.
* No first attempts omitted. Each of the 64 primary games has a complete native outcome and independently replay-verified transcript hash. Only generated game aggregates and decisions are stored, not user journals. Seed IDs 43109/43112 (V1) and 43141/43173 (V2). Fallbacks are scored as deployed; a deadline expiry can retain a valid earlier action. Median/p95 use nearest rank. The descriptive 95% paired interval enumerates all resamples of four roster clusters, not individual actions or games. This is a small development sample with a public rule opponent. Real elite-registration testing is a separate study.

## Actual results, including fallbacks

| Study / policy | Wins | Generic fallback | Expired | First computed median / p95, ms | Final median / p95, ms | Native calls | Process CPU, s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| V1 baseline actor | 12/16 | 1/88 | 0/88 | 130 / 449 | 128 / 449 | 176 | 37.18 |
| V1 two-turn challenger | 10/16 | 1/89 | 2/89 | 116 / 431 | 170 / 2,930 | 2,383 | 65.68 |
| V2 baseline actor, new seeds | 10/16 | 0/95 | 0/95 | 170 / 687 | 170 / 688 | 190 | 35.89 |
| V2 terminal-gated actor | 10/16 | 0/95 | 0/95 | 194 / 786 | 219 / 1,016 | 434 | 40.24 |

V1 changed 8/89 decisions after 18 completed comparisons. Fourteen of sixteen matched outcomes were unchanged; ten had identical transcripts. Only Commander moved: 3/4 → 1/4. Snow 2/4, Trick Room 3/4 and rain 4/4 for both arms. Paired difference **−12.5 percentage points**, four-roster descriptive interval **[−37.5, 0]**. First-computed timing excludes fallbacks while final timing includes them, so the former can have a higher median.

V2 changed **no** decisions. Sixty-six of 95 positions were not eligible; 20 had no tactical trigger; three offered no competing plan, five completed comparisons found no qualifying unanimous improvement, and one hit the soft clock. All 16 paired transcripts were identical. Both policies won Commander 2/4, snow 2/4, Trick Room 3/4 and rain 3/4. Paired difference **0 pp [0, 0] in these four observed clusters**; a degenerate observed resampling interval does not establish equivalence on new teams. V2 closed the short-horizon override path, not the broader strategic problem. Neither campaign is evidence for a new practice default.

## Why the candidate can look better while playing worse

**Same targets in disguise.** On both development Commander trainer games V1 assigned an opening utility gain of +0.326 to a raw command change. Both selected Mega Draco Meteor plus Wood Hammer; in both actual transcripts both moves hit Dondozo. The actor targeted the swallowed slot; the challenger targeted the host explicitly. Under the pinned simulator, the Champions mod's `getTarget` redirects a single-target pointer to a commanding passenger via `getRandomTarget`; sampling the only eligible foe can consume a random draw where explicit host targeting does not. The *same initial seed* therefore does not guarantee the same later damage rolls. On seed 43109 the host ended the actor's first turn at 14% after healing; it fainted on the challenger's line and Arcanine entered a turn earlier. Different rolls can flip the result without demonstrating a genuine targeting improvement. In general, the two raw actions are **not** globally interchangeable if the host can faint before a later move and release its partner.

**Unseen backline and speed-control debt.** On seed 43112, V1 also replaced Tailwind + Wood Hammer with Grassy Glide into Dondozo + Hyper Voice; this knocked out the host first and damaged the newly free Tatsugiri. The completed two-turn grid valued this at +0.603. It lost the real fight after Terrakion entered; the actor set Tailwind and won. `buildSample` includes opposing *previously revealed* living reserves, not the true unrevealed four. The utility gain could not value the exact response by unseen Arcanine or Terrakion. These are two paired examples, not proof that priority, host targeting or a particular speed-control move is universally better. `tools/practice_progress_prefix_witness.cjs` reconstructs the original accepted stage, checks its recorded value, asserts the entire transcript matches the stored primary hash, and independently verifies replay. The four matching witnesses are diagnostic only; relaxed diagnostic clocks are not treated as outcome or latency evidence.

**Mechanics are not a blanket strategy rule.** In a constructed state with *exactly* one HP left on Froslass, base Salamence's Normal Hyper Voice is immune (zero wins across six seeded completed lines) while Dragon Claw wins all six. Replacing the attacker with correctly formed **Aerilate Mega Salamence** makes both lines win all six. Do not infer an immunity from faint HP, a zero-damage frame or an observed Protect. In another state, an already 1-HP Salamence versus Ice Shard loses on all six lines whether or not it spends an extra turn on Protect. Conversely, repeated Protect by 1-HP Heatran against a poisoned faster Froslass wins three of six completed lines; attacking loses all six. The exhaustive control explicitly includes that residual Protect; the actual bounded worker retains Earth Power in the same constructed position and reports “no competing plan.” Its nominee list fails to keep solo Protect here, even though it can include a guard paired with a partner attack. A search cannot choose a move it did not nominate. These deliberately small, inspectable fixtures show why a blanket Protect ban is wrong; they do not estimate a general win rate or re-create a private battle.

## Reproduce

With pinned native M-D simulator installed, from the repository root (PowerShell):

```powershell
node --test tests/js/practice-progress.test.cjs tests/js/practice-terminal-gate.test.cjs
python tools/practice_progress_report.py --read docs/evidence/offline-tactical-development-v1.json.gz
```

**Frozen-source reproduction.** The integrated release corrects native Encore,
guard history, and screen projection for ordinary offline practice. Those repairs
were not in either measured arm and must not be silently mixed into historical
measurements. For exact measured source, use two clean checkouts at published
commit `92ef994adc284862e530932908b4ed2f3111ef71`. Apply the matching gzip Git patch
from this release using `gzip -dc PATH_TO_PATCH | git apply --index --binary -`.
Both restored index trees were checked before release:

| Variant | Patch in `research/progress/` | Compressed SHA-256 | Restored tree |
| --- | --- | --- | --- |
| V1 development | `development-v1-runtime.patch.gz` | `90e70aeeb3dc2f5adb54e9ac68111649377a591537bbdbe4b09dd547cb51ea88` | `f64ea4df4c13f8e65ca3a43fa1b34a0ecbc8caef` |
| V2 development | `development-v2-runtime.patch.gz` | `5940c26881814190554dda40a5b3a5b4ca8377d9da0acf74c37324931da6ce60` | `8632ec19b1ccd86ff6daec8c7eb93c13b3b56177` |

Install pinned native dependencies in each restored checkout. Reporting the
recorded evidence can be done from the integrated release, with no re-simulation.
The optional experimental CLI on the integrated tree is not the exact measured
runtime.

To re-run new first attempts, create two empty directories. Keep each roster's arm order and run V1/V2 separately. The original arms ran as four concurrently pinned single-core shards; this portable sequential command need not reproduce timing.

```powershell
New-Item -ItemType Directory out/dev-progress-new,out/dev-terminal-new
foreach ($r in 'snow-1','commander-1','trick-room-1','rain-1') {
    node tools/practice_progress_development.cjs $r "out/dev-progress-new/$r.jsonl"
}
foreach ($r in 'snow-1','commander-1','trick-room-1','rain-1') {
    node tools/practice_progress_development.cjs $r "out/dev-terminal-new/$r.jsonl" terminal-gate
}
python tools/practice_progress_report.py --v1 out/dev-progress-new --v2 out/dev-terminal-new
```

To reproduce just the original four Commander transcript diagnoses: extract the V1 Commander records from the shipped evidence and run `node tools/practice_progress_prefix_witness.cjs PATH_TO_PRIMARY_COMMANDER_JSONL NEW_DIRECTORY`. An unmatched SHA or changed accepted comparison is a failure, not grounds to substitute a different game. For one optional practice experiment only: `npm run practice -- --self-play --plan-challenger --opponent recovery-commander --seed 43109`. The V2 gate exists only in the development harness. Launchers, default actor, neural weights, live capture, and tournament behavior are unchanged.
