# Public-meta build — reviewed 29 October 2026

> Reference mode only. The default is now the [current-box team](CURRENT_BOX_TEAM.md), requiring zero new recruits and allowing incremental upgrades.

The goal is a competitive Champions M-C Doubles team and useful decisions during matches. Reading a shop or your Pokémon's stats is not a prerequisite. Account scanning is disabled by default; USB battle observations remain available.

Build **Mega Charizard Y / Garchomp / Incineroar / Farigiraf / Sylveon / Venusaur**. This six won the 1,013-player Louisville Masters Regional on 10–11 October, piloted by Joseph Ugarte ([results](https://victoryroad.pro/2027-louisville/)). The packaged M-C community corpus contains 11 submissions of this six across seven events. The selected complete move/item/ability template appears five times across three events. These are submission counts, not win rates. Event identifiers, dates and hashed source URLs are returned by the builder API.

The recommendation keeps the six sets together rather than independently selecting each species' most popular moves and items. Nature/stat points are adaptations from the [September Champions M-C 1630 usage snapshot](https://www.smogon.com/stats/2026-09/chaos/gen9championsvgc2026regmc-1630.json). They are a reproducible starting point, not Joseph's unpublished exact spreads, damage-benchmark optimization, or proof of a universally strongest team. The complete simulator import is in [the team export](../examples/champions-mc-sun-balance.txt).

| Pokémon | Held item | Ability | Nature | Champions stat points | Moves |
|---|---|---|---|---|---|
| Charizard → Mega Y | Charizardite Y | Blaze → Drought | Modest | 2 HP / 32 SpA / 32 Spe | Ancient Power, Heat Wave, Protect, Weather Ball |
| Garchomp | Choice Scarf | Rough Skin | Adamant | 2 HP / 32 Atk / 32 Spe | Dragon Claw, Earthquake, Rock Slide, Stomping Tantrum |
| Incineroar | Chople Berry | Intimidate | Adamant | 32 HP / 32 Atk / 2 SpD | Darkest Lariat, Fake Out, Flare Blitz, Parting Shot |
| Farigiraf | Sitrus Berry | Armor Tail | Bold | 27 HP / 20 Def / 19 SpD | Helping Hand, Psychic, Thunderbolt, Trick Room |
| Sylveon | Fairy Feather | Pixilate | Modest | 32 HP / 2 Def / 32 SpA | Detect, Hyper Voice, Moonblast, Yawn |
| Venusaur | Focus Sash | Chlorophyll | Modest | 2 HP / 32 SpA / 32 Spe | Leaf Storm, Protect, Sleep Powder, Sludge Bomb |

Each allocation totals 66, with at most 32 in one stat. The import uses the simulator's `EVs` label for Champions points; do not substitute Scarlet/Violet 252-point spreads.

## Acquisition

[The public shop catalog](https://bulbapedia.bulbagarden.net/wiki/Shop_(Champions)) lists Charizardite Y at 2,000 VP, Chople Berry at 400 and Fairy Feather at 700: **3,100 VP** if you need all three. [The item acquisition list](https://www.serebii.net/pokemonchampions/items.shtml) lists Choice Scarf, Sitrus Berry and Focus Sash as available from the beginning. No shop screenshot is needed. These are public acquisition facts, not verified bag contents. Recruitment and training are additional costs; this is not a complete account-specific budget.

Recruit or transfer missing base species, train the listed sets, equip the items and register the six. The interface's **Save as my target** stores a plan. Only **Confirm exact build** records your statement that the in-game six now matches, selects its separate saved-team slot and supplies known own moves/items/abilities/points to the match engine. It does not operate the phone or buy anything. Battle observations can still expose a conflict with that confirmation.

## Four-of-six selection and positioning

Start with **Charizard + Venusaur**, **Incineroar + Garchomp** behind, when preview permits Sun offense. Mega evolve for Drought and Chlorophyll speed, pressure with Fire/Grass/Poison coverage, and use Protect or Fake Out to create safe turns. Keep Charizard available to reset opposing weather; don't assume Venusaur stays fast after a rain setter enters.

Against priority-heavy offense or faster opposing speed control, consider **Incineroar + Farigiraf**, with **Charizard + Sylveon** behind. Armor Tail protects your side while Farigiraf is active. Use Fake Out, Parting Shot and Helping Hand to position a damage dealer. Trick Room is a situational reversal option: compare the selected four and field conditions before using it. This is not a dedicated minimum-speed team.

Earthquake hits grounded partners; use it beside Charizard or choose Stomping Tantrum when ally damage is unacceptable. Choice Scarf locks Garchomp until it switches. Rock attacks threaten Charizard strongly. Wide Guard can stop the team's spread attacks, so retain single-target options. Sleep Powder can miss and has immunity/terrain counters. These plans are starting choices; the opponent's preview, revealed sets and actual board decide the four and the turn.

## Exact recent champion alternative

Kyle Livinghouse won [Puebla on 24–25 October](https://victoryroad.pro/2027-puebla/) with Charizard Mega Y / Froslass Mega / Sneasler / Kingambit / Whimsicott / Garchomp. Published Replica codes are **0QK4A** and **B237U**. This is a different team. The codes provide a route to its exact build instead of fabricating the champion's missing set details. [Replica training](https://www.serebii.net/pokemonchampions/replicateams.shtml) requires the Pokémon/items and spends VP to apply the saved moves, ability and stats; code validity has not been checked in game.

## Remaining research

This change removes an unnecessary setup bottleneck. It does not establish expert-level move prediction. Existing held-out set recall and replay action metrics measure different tasks; neither is a team win-rate evaluation. Next evaluations should compare complete legal teams and four-of-six choices on later events, include match outcomes and opposing archetypes, and test action/target/switch decisions on annotated games. Unpublished information must remain unknown rather than be invented from a public winning six.
