# Independent test of the M-D practice observer: what it saw before the turn

**Result:** allowing plausible Champions stat investments greatly improved coverage of native damage rolls. On the second panel 109/124 qualified rolls fit a reported interval versus 34/124 before. The estimates became wider, and the engine still missed a Garchomp form. This is not a playing-strength, tournament-winning, or next-action-prediction result.

## Protocol

Two organiser-confirmed [Victory Road December M-D #1](https://circuit.victoryroad.pro/tournament/vr-dec26) and [#2](https://circuit.victoryroad.pro/tournament/vr-dec26-2) standings. Deterministic places 1–4 of each event were used for diagnosis. Places 5–8 were locked as a second roster/seed panel before revised forecasts. No picking teams/games that favoured the engine. Original public OTS provides species, four moves, ability, item and nature. Native simulation uses explicit imputed stat investment (32/32/2 via the repository's standard importer); not those players' real spreads or plays. Each panel: 8 public registrations × 2 matched lead/bring orders × 2 seeds × both seats = **64 native games**. Both parties use a fixed no-lookahead arena policy, not the new observer. Instrumentation was removed in a second native pass: all 128 saved command sequences reproduced the public transcript hash, victor and turn count.

For each match the first move request on turns 1 and 4 was locked before choosing either player's action. Two discovery games ended before their fourth window: 126+128=254 forecasts. The observer was given spectator lines, its own request and its own registration, **not** the opponent's hidden stats, requested moves, next action, RNG or outcome. Source instruments then recorded realized moves, revealed Mega forms, effective Speed at execution, and ordinary first-move damage before survival-item/HP caps. Clean-hit evaluation excludes critical and multiple hits, subsequent actions and residuals; immunities/Commander have separate controls. Hits are not turn-win or KO labels.

### The cross-source overlap we found

Different websites and event IDs were **not** sufficient to make teams unseen. Comparing the production prior's 1,824 accepted registrations with six full published builds found 8/8 exact top-four teams and 5/8 exact places 5–8 teams somewhere in the 25 Limitless events. Dates, organisers and placements indicate cross-event team reuse. For transparency, a preliminary blind run on the known-prior first panel had 39/110 clean hits covered by the single-SP examples. Do not call it an independent validation.

For the reported comparison **both versions** use a test-only prior: remove 712 registrations dated on or after Dec 12; remove 13 further earlier registrations matching *any* of the sixteen test unordered species sixes, regardless of move order, individual builds or players. Retained 1,099 teams, 16 earlier events, zero matching sixes. Production still uses the larger source pool. Individual Pokémon builds may recur; that is what the meta prior should learn. Sixteen registrations correspond to 13 distinct species compositions, and two replication registrations have a whole build identical to a discovery entry. These events are not an independent probability sample of the ladder. Source cutoff, per-event matches, and grouping are in [split audit](split-audit.json).

## Actual pre-turn performance

| Realized label / timing | Top four: baseline → revised | Places 5–8: baseline → revised |
|---|---:|---:|
| Ordinary damage covered, including absent lines | 43/110 → **94/110** | 34/124 → **109/124** |
| A matching damage line existed | 98/110 → 98/110 | 109/124 → 111/124 |
| Median matching interval hull width, % of max HP | 17.2 → 35.4 points | 9.5 → 22.1 points |
| p95 matching interval hull width, % of max HP | 58.7 → 97.5 points | 38.9 → 100.9 points |
| Observed opponent Mega form represented | 54/54 → 54/54 | 25/29 → 25/29 |
| Executed opposing move in compatible slot's move set | 179/179 → 179/179 | 185/185 → 185/185 |
| Realized opponent effective Speed numeric coverage | 179/179 → 179/179 | 181/185 → 181/185 |
| Correct non-overlapping Speed comparisons / comparisons with matched-form ranges | 165/300 → 165/300 | 161/323 → 169/323 |
| Per-prefix p50 / p95 wall time | 428/630 → 471/842 ms | 411/679 → 480/801 ms |
| Exceptions or observed >3 s latency, both versions | 0/126 | 0/128 |

Damage coverage tests membership in the **union of emitted conditional ranges** for actual actor, move, target and Helping Hand state, rather than counting gaps between ranges as successes. Width is separately reported as the hull of those matching ranges; it is not a 95% prediction interval, nor can every value within it necessarily occur. No matching line counts as a miss in the primary denominator. The interval test does not require correct item identification: it asks whether *any* emitted compatible scenario covers the hit. This makes it easier than choosing the correct scenario. The median number of candidate opposing moves per executed move was 13 on both panels. High move recall is **not** next-move prediction. Speed comparisons condition on realized form and own chosen form/effective threshold; ranks with overlapping intervals are not resolved. No wrong decisive order in these samples, but p95 matched-form Speed hull width was 238 Speed points. Actual action priority, queue effects and earlier actions make Speed alone insufficient. Numeric coverage is for all emitted hypotheses, not a claim that every line was foregrounded in the minimalist page.

Every second-panel form miss was an ordinary Mega Garchomp on one registration in four mirrored/seed windows (native effective Speed 144). The historical prior had 72 Garchompite Z sheets and **zero** ordinary Garchompite sheets. This is the case for “outside this sample; unknown,” not “illegal,” and for refusing to silently replace either Mega with base Garchomp. Conditioning on form improved no policy because no policy was given these forecasts.

**Uncertainty:** paired damage coverage change +46.36 pp [25.00, 65.74] / +60.48 pp [49.30, 71.93], descriptive percentile bootstrap over seven / eight unordered-six groups; resample each whole group with both versions and all seeds/seats, not independent turns. Only two source events; no reliable population-level event interval. Event-specific gains were +31.67/+64.00 and +63.79/+57.58 pp. Removing the two second-panel full builds also present in discovery: 29/96 → 81/96 (+54.17 pp; six groups). This is promising conditional **coverage**, not evidence of calibration, stronger play, or good advice in actual human games.

Measurements on a shared x86-64 Linux host, Node 24.24.0; four concurrent jobs pinned one logical CPU each. Wall time includes public state cloning and analyze; excludes one-time engine module/prior load, simulation between turns, browser display and device capture. Typical 4 native damage worlds, p95 5. Report all widths, support counts, per-roster/seed/turn metrics as [aggregate JSON](summary.json) and [scored prefixes](scored-prefixes.json.gz).

## Reproduce

From the project root with the pinned native M-D runtime (362d3972…) and existing Node deps installed:

```sh
node --test research/meta_validation/independent.test.cjs
python research/meta_validation/reproduce.py
```

The second command runs both frozen engines against the same earlier registration prior, reconstructing that prior **offline** from the included training index and only held-out species names. Saved synthetic pre-turn inputs and grader truth are provided; nothing reads a phone, user journal, browser, network or active battle. Results go to `out/forecast-audit/` without updating the published timing record. To independently refetch OTS inputs and rerun native simulation/transcript verification use `python research/meta_validation/reproduce.py --rebuild` (internet needed only for public OTS setup). Published normalized public-input hashes are [discovery](seal.json) / [replication](replica.json); changed input stops the audit. Source disclosures and human names are not copied into the artifact. On Windows `py -3` can substitute for `python`. Results can take several minutes on one core.

Six directed test groups compare the coach with native turnover and a separately implemented Champions calculator for supported on-hit cases: two Garchomp stones and hidden-input metamorphism, Scarf/Trick Room/Grassy Glide, rain Swift Swim plus a public Speed boost, Commander and non-targetability, spread/immunity/damage endpoints, and unknown-set/private-channel rejection. These are limited tests, not blanket validation of every move or effect. The earlier single-allocation implementation is retained solely for this comparison; do not wire it into the default interface.

[What a fair comparison to VGC-Bench, Oblivion or another human/trainer would require](POLICY_GATE.md).
