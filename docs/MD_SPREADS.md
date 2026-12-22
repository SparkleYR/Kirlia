# Regulation M-D • 20 December 2026 IST

## Decision

Keep [the tested six](../../vgc/public/paired.txt). Each row uses all 66 Stat Points. The simulator calls them EVs. Read points and final stats in HP / Attack / Defense / Special Attack / Special Defense / Speed order. Level 50 numbers are before items, field conditions and stat stages. The team is a recommended practice baseline, with availability and actual spreads unconfirmed on the phone.

| Pokémon and item | Nature and ability | SP | Final stats | Moves |
|---|---|---|---|---|
| Salamence · Salamencite | Timid · Intimidate → Aerilate | 2/0/0/32/0/32 | 172/139/100/162/100/167 → 172/148/150/172/110/189 | Draco Meteor, Hyper Voice, Tailwind, Protect |
| Sneasler · White Herb | Jolly · Unburden | 2/32/0/0/0/32 | 157/182/80/54/100/189 | Close Combat, Dire Claw, Fake Out, Protect |
| Rillaboom · Assault Vest | Adamant · Grassy Surge | 29/32/0/0/0/5 | 204/194/110/72/90/110 | Fake Out, Grassy Glide, Wood Hammer, High Horsepower |
| Incineroar · Sitrus Berry | Careful · Intimidate | 32/0/14/0/20/0 | 202/135/124/90/143/80 | Fake Out, Flare Blitz, Darkest Lariat, Parting Shot |
| Heatran · Shuca Berry | Modest · Flash Fire | 21/0/0/32/0/13 | 187/99/126/200/126/110 | Heat Wave, Earth Power, Flash Cannon, Protect |
| Primarina · Leftovers | Modest · Liquid Voice | 32/0/14/20/0/0 | 187/84/108/182/136/80 | Hyper Voice, Moonblast, Haze, Protect |

Mega Salamence and Sneasler tie at 189 before Unburden. Rillaboom and Heatran tie at 110. Primarina and Incineroar tie at 80. Never base a same-priority combination on one of these partners moving first without another speed modifier. Before choosing Tailwind, identify the partner who actually gains a useful attack from it.

## What was learned and measured

The [initial preview policy](MD_PREVIEW.md) and [move policy](MD_SELFPLAY.md) were trained on full simulated games from public sheets. Game resolution uses all six stats, moves, items, abilities and natures. Preview uses features including estimated damage, bulk and speed, with species-only information about opponents. The move actor ranks a limited set of joint commands. The engine estimates hidden spreads and some matchup features. It has no access to actual hidden SP. The policies learn actions rather than optimizing every possible team.

The [additional GPU run](md-1220-training.json) warm-started the same preview encoder on 257 earlier entries. Twelve more rounds accepted 12,288 games and 24,576 decisions. Alternate spread assumptions and defensive play were varied separately. The RTX 3050 computed policy gradients while CPU workers simulated the battles. The [candidate](md-1220-candidate.json) won 1,526/3,072 standard games and 1,532/3,072 defensive games against the installed preview on held-out teams. Both [paired confidence intervals](md-1220-matches.json) include 50%. Keep the prior policy. The [manual dashboard](MD_MANUAL.md) uses the installed preview and move weights alongside its M-D search and opponent forecast.

The [spread study](md-1220-sp.json) used 13 variants. One set at a time changed its SP or nature. Each faced 40 winning rosters with 12 seeds per condition across two settings, for 12,480 games. The reference won 627/960. Modest Salamence won 646, bulkier Rillaboom 630 and physically defensive Incineroar 626. These three advanced to a later field with the reference. Moving points to faster Heatran and Rillaboom or making Sneasler Adamant performed worse on this particular panel. The attack choices and rosters remained fixed as sets, but each preview and each turn could be played differently.

Six new Limitless events supplied 443 entries, including [Friday Fight Night 86](https://play.limitlesstcg.com/tournament/6b1d054ad3a8bbad63667e92/standings) and [Crown Fight 95](https://play.limitlesstcg.com/tournament/6ac969448a8383117e3e816c/standings). The top eight validated sheets per event yielded 28 distinct rosters after excluding training and earlier winner sixes. The original 60-turn cap affected three paired seeds against one roster. [Final confirmation](md-1220-cores.json) replayed all 3,584 games with a 200-turn ceiling, zero cutoffs, ties or fallback commands. Use those totals instead of the shorter trial. Timid won 540/896 and Modest 504. Bulkier Rillaboom won 523, physically defensive Incineroar 544. All three differences versus the reference include zero in their opponent-block 95% intervals. Four extra wins do not settle the Incineroar spread.

## What to practise

The training pool contained 59 Rillaboom–Sneasler entries, 31 Whimsicott–Regidrago, 14 Pelipper–Archaludon and 10 Dondozo–Tatsugiri. Co-occurrence alone says nothing about actual lead choice. The [forced lead evaluation](md-1220-cores.json) fixed each of ten opposing lead pairs across six distinct published rosters each and let Kirlia select the best-scoring reserves with those leads. The practice side saw only the opposing six. Across 1,920 games the practice team won 162/192 into Rillaboom–Sneasler, 105/192 into Commander, 89/192 into Whimsicott–Regidrago and 75/192 into Pelipper–Archaludon. There were no eligible Garchomp–Rotom Wash examples for the requested panel. Repeating seeds measures game variance, not new independent opponents.

[Response study](md-1220-drill.json) tested all 15 own leads on three opposing rosters per difficult matchup. The best-scoring reserves were selected for each opening. On three different rosters per matchup, with fresh seeds, the results were as follows.

| Opposing pair | Alternative | Pair forced, default → alternative | Opponent free to choose, default → alternative |
|---|---|---:|---:|
| Pelipper + Archaludon | Rillaboom + Sneasler | 43 → 82 of 96 | 66 → 78 of 96 |
| Whimsicott + Regidrago | Heatran + Primarina | 60 → 79 of 96 | 76 → 70 of 96 |

Against rain, check which opposing slot can use Protect to waste a Fake Out plus attack into the same target. Against Regidrago, a Dragon immunity and resistance can make Dragon Energy expensive, but Heatran must still respect Earth Power. After a completed game, compare the opening you expected to the one they brought. Did your lead still have a useful second turn? These are small simulator studies. They should inform practice, not dictate every preview.

## Reproduction

Use the pinned simulator and original archive. The new Limitless snapshot is cached locally. The tested sweep and longer confirmation use separate output files. A fresh work directory avoids reusing the original checkpoint cache after the study-only runner changes.

```powershell
python tools/collect_md.py out/tournaments/md-20261220 --since-report docs/md-field-20261217.json
python tools/train_md_preview.py --refine --rounds 12 --seed 292001 --eval-seed 922004 --work out/engine/md/full-games/preview-sp-1220-rerun --workers 5
python tools/md_sp_study.py
python tools/md_core_study.py
python tools/md_lead_drill.py
node tools/md_practice.cjs
```
