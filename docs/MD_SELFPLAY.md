# M-D self-play and move selection · 18 December 2026 IST

**Historical preview baseline.** The current player combines this move policy with [learned team selection](MD_PREVIEW.md). The figures here use the original preview. Explicitly request it to reproduce them.

The offline battle runner uses the packaged policy by default for box comparisons. It issues joint choices on each move request. It can pick attacks and targets, Protect, setup, redirection, Mega Evolution options or voluntary switches. The preview logic selects the four and the leads. The original replacement logic handles forced switches. The [manual dashboard](MD_MANUAL.md) uses the same move policy alongside its simulator search.

## Method

* Use the same pinned Champions simulator, validated team sheets and M-D rules as [the historical study](MD_GAMES.md). Use no learner logs. Start from up to eight placed, validated teams per event in the [field audit](md-field-20261217.json).
* Separate events at 14 December UTC. Exclude from actor rollouts every six-species roster present in the later partition, plus all 40 winning rosters in the box comparison. This leaves 257 earlier entries and 178 later entries. Players and smaller cores can repeat. Several winning rosters can also occur in the evaluation population. A prior public position evaluator provides a state baseline during training. It does not select actions or score the team comparison.
* Two sampled copies of the current actor play each game. For each move request, the simulator adapter ranks up to 12 candidate joint commands from the original heuristic. The actor reranks those candidates using 58 features, including estimated damage, priority, targeting overlap, support, weather and switch risk. It samples during training and chooses the largest logit for evaluation. The learned weights modify actual play. It does not search all legal actions and it cannot repair every strategic blind spot of the shortlist.
* Victory gives 1 and loss gives 0. A frozen state baseline estimates value from public completed logs. Temporal difference advantages use lambda 0.83 with no time discount. When public state parsing is unsupported, terminal returns alone supply credit. Both seats receive opposite advantages. No outcome, opponent command or future random number enters the actor's features. The automated players have some set information and are not an exact model of a closed-sheet human opponent.
* The RTX 3050 OpenCL kernel computes softmax probabilities and clipped policy gradients, using the stored sampling probability and a 0.8–1.2 ratio range. Adam runs on the CPU. CPU workers run the simulator. The optimizer verifies sampling probabilities and compares GPU gradients against a CPU calculation. It keeps checkpoints after each round.
* Twelve initial rounds learned from 12,285 complete games. An audit found the actor's own Speed estimate reapplied Tailwind and paralysis already included by the simulator. The corrected encoder uses the simulator’s own modified stat once and estimates the opponent separately. Six further rounds learned on the corrected inputs with a fresh optimizer. Only the corrected actor was used for the published comparison. Both stages together accepted 18,427 of 18,432 games, 195,246 joint decisions and 144 optimization steps. Five games with an invalid trajectory, fallback, draw or missing result were excluded. The largest sampled GPU gradient disagreement was below 0.000009.
* An initially hidden trapping effect can reject a voluntary switch. On the simulator's explicit disclosure the player selects again from the updated request. The earlier flow replaced the whole command with a default. A regression case exercises this event. No hidden trapping flag is consulted before disclosure.

[First 12 rounds](md-actor-training.json) · [Final 6 rounds](md-actor-refinement.json) · [Warm-start checkpoint](md-actor-pretraining.json) · [Installed actor](../src/python/kirlia/resources/md-actor.json).

## Evaluation design

After training, each held-out matchup runs twice with rosters swapped and the same seed. The trained actor stays in seat one. An untrained actor uses the same ranking code with its initial weights. The original heuristic uses its own top-ranked command. There is no player feedback or simulation outcome between the two sides' choices. Pair intervals bootstrap both games together. These estimates describe these opponents and these simulation policies. The players share a shortlist and the measured percentages are not ranked ladder predictions.

Box runs match the previous 40 winning rosters and 32 seeds per opponent, with the trained actor on both sides. The same 18 team configurations play the ordinary and defensive runs. Twelve configurations keep the requested pair. The second run changes the spread assumptions, increases defensive play and uses another set of seeds. Results are correlated across settings. Select the pair with the greatest total number of wins across settings. Holding both Pokémon on the roster does not require leading or bringing both in every game.

## Final measurements

The final actor won 1,651 of 3,072 games against the original player (53.74%, paired bootstrap interval 52.38–55.14%). Against its own untrained starting rule it won 1,622 of 3,072 (52.80%, interval 51.53–54.10%). The same 1,536 roster matchups and seeds were used for both controls. Each comparison recorded three trap disclosures. All 6,144 games counted. No earlier checkpoint scores enter these totals. [Matched evaluation](md-actor-matches.json).

The box runs finished 46,080 games, all decided without fallback commands. The learned players chose a different joint action from the heuristic leader on 196,930 of 515,294 requests across both sides. A change does not by itself show that a decision improved.

| Practice team | Standard wins | Defensive wins | Total out of 2,560 |
|---|---:|---:|---:|
| Salamence, Grassy Seed Sneasler with Acrobatics over Terrakion | 836 | 823 | 1,659 |
| Salamence and the other original five | 827 | 829 | 1,656 |
| Salamence, Jolly White Herb Sneasler over Incineroar | 831 | 819 | 1,650 |
| Original Dragonite team | 816 | 826 | 1,642 |

The preferred pair was selected from twelve alternatives after pooling both settings. Its advantage over Salamence with Terrakion was 0.12 percentage points. Resampling the same 40 opponents as blocks across both runs gave a descriptive 95% interval of −2.93 to +3.09 points. The result is effectively tied. It cannot establish a recruitment advantage. [Standard trial](md-actor-main.json) and [defensive trial](md-actor-stress.json) include all 18 variants.

The selected roster brought both Salamence and Sneasler in 1,018 games and led them together in 160. Sneasler appeared on the field in 1,687 games and spent its Seed in 1,112. These counts are a property of the preview heuristic and simulated play. Use them as reminders to consider separate modes instead of fixed bring rules.

## Run locally

The project needs the local simulator, catalog, tournament cache, NumPy and sibling VGC sheets. Training uses the installed Windows NVIDIA OpenCL driver. The packaged actor runs without GPU training dependencies in the Node simulator. Use the provided initial checkpoint to reproduce the six corrected rounds. The cache is under out/engine/md/full-games/actor-v2. Each round stores action features and sampling probabilities, so reruns can reuse the same trajectories. Do not mix checkpoints from different feature versions or seeds.

```powershell
python tools/train_md_actor.py --rounds 6 --warm-start docs/md-actor-pretraining.json
python tools/evaluate_md_actor.py 6 --pairs 1536 --seed 199101 --workers 4
python tools/md_games.py box --count 32 --foes 40 --workers 4 --seed 81226 --preview original
python tools/md_games.py box --count 32 --foes 40 --workers 4 --seed 341226 --stress --preview original
$hash = (Get-FileHash src/python/kirlia/resources/md-actor.json).Hash.Substring(0,10).ToLowerInvariant()
python tools/score_md_box.py ("box-32-81226-actor-"+$hash+"-pairs")
python tools/score_md_box.py ("box-32-341226-actor-"+$hash+"-pairs")
```

Training creates a candidate, never overwriting the packaged actor. The box CLI accepts a candidate JSON path via `--actor`, or `--actor original` to reproduce the historical runs. The Academy exporter now requires the current preview as well as the move policy.
