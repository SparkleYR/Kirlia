# The turn that kept the Swampert answer alive

Completed Champions doubles game • 20 December 2026 IST. Reviewed 21 December IST.

## What changed on turn two

Swampert had switched out for Archaludon. Pelipper had eaten its Berry and was near 53%. Archaludon was near 87% with two Defense boosts. Mega Salamence was healthy. Rillaboom had 94/204 HP and confusion after Hurricane. Rain and Grassy Terrain were up. Heatran and Primarina were in reserve.

In the recording, Wide Guard stopped Hyper Voice. Wood Hammer removed Pelipper, but Rillaboom stayed exposed. On the next turn Draco Meteor missed Archaludon and Heat Wave took out Rillaboom. Swampert later returned against a pair with no Grass attack.

**Alternative** — switch Rillaboom to Heatran and use Draco Meteor on Pelipper. A single-target move bypasses Wide Guard. Heatran resists Dragon Pulse aimed at that slot. Rillaboom loses confusion on withdrawal and can reset terrain when it returns. Knocking out Pelipper does **not** end existing rain. A faster Water attack into Heatran, a miss or an opposing switch can punish this choice. Draco Meteor drops Special Attack two stages on a hit.

## A simulated win

Standard profile, seed 43777, Wide Guard and Dragon Pulse into the switching slot. No critical hits or misses. Later actions are one continuation chosen by simulated players, never instructions to lock in future turns.

| Turn | Actions and outcome |
| --- | --- |
| 2 | Heatran comes in. Draco Meteor removes Pelipper through Wide Guard. Dragon Pulse hits Heatran. |
| 3 | Mega Charizard Y brings sun. Salamence sets Tailwind and Heatran uses Earth Power into Archaludon. Salamence falls to the opposing attacks. Send in Primarina. |
| 4 | Heat Wave and Hyper Voice hit Charizard while Archaludon protects. Charizard uses Solar Beam. |
| 5 | Heat Wave finishes both opponents before Primarina needs to act. Swampert returns. |
| 6 | Switch Heatran to Rillaboom and use Moonblast into Swampert. Grassy Terrain reduces Earthquake damage to grounded targets. |
| 7 | Grassy Glide finishes Swampert. |

## Other replies

Wins out of 192 per column. Each reply was tested across three opposing builds and 64 matched seeds. The last column combines all four equally. No actual reply frequencies are implied.

| Turn two | Wide Guard + Dragon Pulse into Rillaboom’s slot | Hurricane + Dragon Pulse into Salamence¹ | Hurricane + Protect | Weather Ball + Electro Shot into switch slot | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Hyper Voice + Wood Hammer into Pelipper | 52 | 122 | 90 | 124 | 388/768 |
| Draco into Archaludon + Heatran | 168 | 128 | 118 | 36 | 450/768 |
| Hyper Voice + Heatran | 112 | 143 | 169 | 128 | 552/768 |
| Draco into Pelipper + Heatran | 182 | 146 | 176 | 167 | 671/768 |

¹ Hurricane targets Rillaboom’s slot in both Hurricane columns. Dragon Pulse targets Salamence in the second column.

Fresh seeds, 96 games per column. Both switch columns pair the switch with Dragon Pulse into Salamence.

| Turn two | Wide Guard + Protect | Tailwind + Protect | Pelipper to Charizard | Pelipper to Swampert |
| --- | ---: | ---: | ---: | ---: |
| Hyper Voice + Wood Hammer | 56 | 60 | 27 | 85 |
| Draco into Archaludon + Heatran | 67 | 48 | 84 | 54 |
| Hyper Voice + Heatran | 57 | 82 | 86 | 29 |
| Draco into Pelipper + Heatran | 95 | 93 | 81 | 27 |

If you expect Swampert to return immediately, Wood Hammer into Pelipper’s slot threatens both occupants. This is the main counterexample to the switch recommendation. No line forces a win.

## Reproduction and limits

[Main results](md-rain-review.json) cover 11 lines and 8,448 games. [Additional replies](md-rain-stress.json) cover 1,536 more. All finished. Run `node tools/md_rain_review.cjs 64` and `node -e "console.log(JSON.stringify(require('./tools/md_rain_review.cjs').stress()))"` with the pinned simulator installed. The bridge test replays the winning seed.

The [script](../tools/md_rain_review.cjs) anchors observed HP, item use and confusion after recreating turn one. The rematch uses the four later seen on each side, inferred opposing moves, items, stat spreads, a presumed Dragon Pulse target, and a preference for Charizard to replace Pelipper. The recorded game cannot establish hidden sets or every target. These results measure a reconstruction with a frozen actor on both sides. They do not measure ladder win rates. This case guided tuning and is a regression check, not independent validation.

Separately, the live planner regression feeds observations in order. At turn two it knows Swampert was withdrawn and has no access to the later Charizard reveal. It ranks the Pelipper attack and Heatran switch first. The live decision uses sampled opposing builds and legal joint commands. No private replay went into a weight update.
