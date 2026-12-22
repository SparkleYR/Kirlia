# Learned team preview · 18 December 2026 IST

See the [20 December spread and matchup study](MD_SPREADS.md) for the subsequent GPU test, the full six and controlled lead comparisons.

Kirlia's offline M-D simulator chooses two leads and two reserves jointly. The default box player uses [preview weights](../src/python/kirlia/resources/md-preview.json) alongside the [trained move policy](MD_SELFPLAY.md). The [manual dashboard](MD_MANUAL.md) now shares these checkpoints. Training uses simulated battles and excludes phone records.

## What Kirlia learns

There are 15 ways to bring four from six and six ways to lead two from each four. Kirlia scores all 90 plans. Within each pair it uses team order, so it does not optimize left versus right or replacement order. It knows its own sets. It sees only the other six species at preview. Battle play uses the same simulator and move features as before. Both players commit their preview independently.

Each score has 40 features describing the four and another 40 describing the leads. They include estimated damage, weaknesses, speed, coverage across all six targets, safe switches, Fake Out, redirection, terrain plus Seed, weather, Mega options, Tailwind and Trick Room. These estimates simplify real damage, speed ties, Mega forms and hidden sets. Selecting the highest score at evaluation is a single prediction. It cannot establish optimal play or react to an opponent's habits.

Each training game draws both plans from the current softmax, then plays to a terminal result. Both sides use the frozen move policy. The winner receives +1 and loser −1 for their preview choice. Draws, cutoffs and fallback commands are excluded. The NVIDIA RTX 3050 runs the clipped policy gradients through OpenCL. The CPU handles simulation and Adam updates. Sampling probabilities are verified before every update.

The [public field](MD_FIELD.md) and roster split match the move-policy study. Training uses 257 earlier entries, with exact later sixes and all 40 winner sixes excluded. Held-out play uses 178 entries dated 14 December UTC or later. Repeated players and overlapping cores are possible. There are no learner records in training. Defensive-style rounds alternate with standard rounds during training, with the original spread assumptions in both.

[Training](md-preview-training.json) accepted 16,382 of 16,384 games, 32,764 preview decisions and 128 optimizer steps in 16 rounds. Maximum sampled GPU gradient disagreement was below 0.000007. The evaluation used the final round. No checkpoint was selected on test results.

## Does reinforcement learning help?

Each row uses both sides of the same matchup with the same seed. The candidate remains in seat one while the rosters switch. Intervals resample whole matchup pairs. All 13,312 games below finished without ties or exclusions. These are simulator results under the tested policies.

| Opposing preview | Candidate wins | Win rate | Paired 95% interval |
|---|---:|---:|---:|
| Original randomized preview | 1,886 / 3,072 | 61.39% | 59.73–63.02% |
| Same joint score before training | 1,813 / 3,072 | 59.02% | 57.36–60.64% |
| Original preview with defensive move styles on both sides | 1,889 / 3,072 | 61.49% | 59.86–63.15% |
| Reset the four-selection weights alone | 1,044 / 2,048 | 50.98% | 49.37–52.64% |
| Reset the lead weights alone | 1,143 / 2,048 | 55.81% | 53.95–57.71% |

[Head-to-head results](md-preview-matches.json) and [weight tests](md-preview-weights.json). The lead weights show a clear gain. The extra benefit from the four-selection weights alone is uncertain. Both blocks contribute to one joint score, so changing either block can change the entire plan. The change counters compare the candidate with its original randomized preview on the same roster, regardless of which control it faces.

## Salamence and Sneasler

The [standard run](md-preview-main.json) and [defensive run](md-preview-stress.json) tested 18 teams, including 12 paired variants. Each faced the same 40 tournament-winning rosters 32 times per condition. All 46,080 games finished with a winner and no default commands. Both players used learned preview and move policies. The second run used more defensive play, alternate opposing SP and fresh seeds.

The [additional study](md-preview-challenge.json) selected the top two pairs by total wins, plus the earlier practice pair and two controls. Each met 109 other distinct later-event rosters 16 times, for another 8,720 decided games. The practice side used trained preview. Opponents used the old randomized preview and the same trained move policy. The later entries also contributed to policy evaluation. This tests robustness to a different population and opposing selector together, so it cannot separate those effects.

| Roster | Standard / 1,280 | Defensive / 1,280 | Combined / 2,560 | Other field / 1,744 |
|---|---:|---:|---:|---:|
| Jolly White Herb Sneasler over Terrakion | 817 | 846 | 1,663 | 1,261 |
| Adamant Grassy Seed with Fake Out over Incineroar | 782 | 864 | 1,646 | 1,297 |
| Earlier Adamant Grassy Seed with Acrobatics over Terrakion | 707 | 806 | 1,513 | 1,283 |
| Salamence with Terrakion and Incineroar | 724 | 890 | 1,614 | 1,329 |
| Original Dragonite six | 617 | 701 | 1,318 | 1,250 |

The first three all keep Mega Salamence. The first row won the pooled pair comparison. Against the second row its difference was +0.66 percentage points (95% interval −5.94 to +7.66) and −2.06 in the wider study (−5.22 to +0.97). Against Salamence without Sneasler it was +1.91 (−6.13 to +10.27) and −3.90 (−7.22 to −0.63). Intervals resample opponent rosters as blocks across settings, with no correction for choosing among 12 variants. Avoid inferring a universal winner or spending resources on this evidence alone.

### Review one loss

The White Herb six used seven different fours and three lead pairs across 40 previews. It chose Salamence every time, with Rillaboom 16 times, Heatran 11 and Sneasler 13. Both preferred partners made the four 19 times. Repeated seeds do not create additional independent preview choices. The plans in each scorecard use one-based positions in the corresponding practice paste. The first two digits are leads.

In [one completed battle](md-preview-example.log) the opponent showed Charizard, Indeedee-F, Metagross, Regidrago, Sneasler and Whimsicott. Kirlia led Salamence and Heatran into Regidrago and Whimsicott. Dragon Energy knocked out Mega Salamence after Hyper Voice had already reduced Regidrago to 58%. Intimidate lowered physical Attack and did nothing to that special attack. Primarina, a Fairy type, could have taken the Dragon attack without damage. Earth Power still threatens Heatran. Dragon immunity alone cannot answer both slots.

The [follow-up](md-preview-leads.json) fixed the same four and tested every lead pair over 128 fresh seeds each against two opposing preview methods. Against the fixed Regidrago and Whimsicott opening, Heatran with Primarina won 120 times, compared with 29 for the chosen Salamence and Heatran. Against varied opposing fours and leads the counts were 107 and 118 respectively. This was a deliberately selected failure case, outside the policy evaluation. It demonstrates how knowing the opponent’s opening can reverse the recommendation. Actual preview only reveals species.

## Reproduction

Use the local pinned M-D simulator, tournament archive, NumPy, Windows NVIDIA OpenCL and sibling Academy practice sheets. The training command writes a separate candidate and resumable optimizer checkpoints. It never installs a candidate. The reported production run is in preview-v1. Fresh reruns use preview-v1-rerun because the runner gained a study-only lead override after training. The override is disabled in training and normal evaluation.

```powershell
python tools/train_md_preview.py
python tools/check_md_preview.py weights --workers 3
python tools/md_games.py box --count 32 --foes 40 --workers 6 --seed 81226
python tools/md_games.py box --count 32 --foes 40 --workers 6 --seed 341226 --stress
python tools/score_md_box.py box-32-81226-actor-0266b438af-preview-4d29662fbd-pairs
python tools/score_md_box.py box-32-341226-actor-0266b438af-preview-4d29662fbd-pairs
python tools/check_md_preview.py challenge
node tools/md_lead_study.cjs
```

Use `--preview original` to restore the previous preview or `--preview PATH` to test a candidate compatible with the move-policy hash. Both box runs must be scored before the Academy exporter can verify the hashes and generate its practice sheet.
