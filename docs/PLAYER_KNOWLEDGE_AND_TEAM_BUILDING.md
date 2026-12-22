# Player knowledge and inventory-constrained Doubles building

> Updated 29 October: the default [box team](CURRENT_BOX_TEAM.md) uses owned species and public item sources, requiring no new recruits or shop/stat scans. Manual additions automatically refresh recommendations. Account scanning is off by default. The strict observed-item/price constraints below apply only to the older collection mode.

## Why own sets were repeatedly uncertain

The earlier implementation persisted explicit imports, while move menus mainly updated a match-local dictionary. A development restart could rehydrate descriptive output through the user-import path, accidentally relabelling old observations as “user supplied.” The current live setup also had no `own-team.json` on disk. Those gaps were real; the displayed own roster was not a complete verified setup record.

The new local `out/live/player-profile.json` stores separate team slots, per-field evidence/time, set revisions, collection instances, temporary access, owned items, shop prices and VP. Moves/items/ability/nature/stat points persist; HP, PP, boosts, status and opponent observations do not become permanent set facts. Restored descriptive output is retained for review instead of promoted to verified player input. Current own simulation inputs no longer sample ladder item/ability/stat-spread defaults. Unread fields remain explicit unknowns with a neutral conditional baseline.

Repeated complete Fight menus can replace a stale saved moveset. A conflicting first reading suppresses that slot's old moves until confirmed. Partial menus still merge legal known moves. English storage-summary reading uses the heading, registered-team selection highlight and field geometry; a box Pokémon with the same species is not silently substituted into the registered team's set. The scanner persists a field after repeated agreement. Separate collection entries preserve duplicates and trial status.

The observed storage page contained 26 entries. Twenty-five were resolved from a reviewed screenshot; one Rotom form remains unresolved and excluded from proposals. Two timer-marked entries are treated as trials; expiry and permanent availability are not invented. A second Kommo-o and duplicate Gardevoir remain distinct visible instances. A team membership link is supporting evidence, not an additional physical Pokémon.

Your recorded Dragonite illustrates the difference: Draco Meteor, Fire Blast, Ice Beam, Extreme Speed, Multiscale, a Modest nature and 2 HP / 32 Sp. Atk / 32 Speed points were verified from its detail page. A common physical Dragonite prior must not overwrite that set. Other unread fields remain marked missing. Numeric OCR is supplemented by a narrowly calibrated reader for 0, 2 and 32; unsupported or ambiguous digits stay unread. An inferred nature is saved only when all six actual stats and point values uniquely match a legal nature's stat calculation.

## What the tournament research supports

The current library contains **556 leakage-purged training submissions, 473 distinct six-member teams, 20 recent M-C community events and 1,512 observed species-pair combinations**. It uses exactly the tournament model's training partition; test-event players and identical teams were purged. No participant names are packaged. Pair counts describe the submitted six, not the four brought, chosen leads, causal synergy or match win rate.

The builder combines those data with role checks and current Champions legality. It considers Fake Out, speed control, Protect users, redirection, physical/special damage balance, weather/terrain modes, shared typing weaknesses and basic coverage against frequent species. Mega stones change the role interpretation where applicable. This is a finite heuristic search, not a trained neural team-strength predictor or an empirical matchup win-rate model.

Some pairs available in your collection have meaningful representation in this sample:

| Pair | Submitted teams | Separate events |
|---|---:|---:|
| Archaludon + Raichu | 44 | 18 |
| Gholdengo + Raichu | 27 | 12 |
| Primarina + Raichu | 24 | 11 |
| Dragonite + Gholdengo | 10 | 5 |

The same base pair can use different Mega stones and roles, so counts alone cannot choose its exact strategy. Pairs need at least five submissions across three events before the score treats them as supported. Sparse favorite picks remain possible and are labelled as sparse evidence. The association measure uses smoothed observed-versus-independent-expected counts, not just the two species' individual popularity.

Recent expert guidance also supports evaluating a team's structure rather than six popular species. [Chris Han's official 13 October M-C article](https://www.pokemon.com/us/features/get-ready-for-regionals-with-pokemon-vgc-expert-chris-han) discusses a Mega's supporting core, speed control and contrasting team styles. The [official M-B overview](https://www.pokemon.com/uk/features/pokemon-champions-regulation-m-b-double-battles-overview) gives concrete partner interactions such as a Flying ally avoiding Earthquake while combining spread pressure. Older advice is strategic context; current catalog legality and current M-C samples still govern proposals. [The game's official training page](https://champions.pokemon.com/en-us/pokemon/) confirms that moves, abilities and stats can be changed with VP, while trial recruits cannot be trained. Exact account access and costs need live verification.

## Constraints and costs

Proposals use resolved available species and exclude trial-only access by default. Regional/form alternatives obey the species clause, and all six held items must be distinct. A bipartite item/species feasibility check prevents search pruning from discarding every valid assignment. Every proposed move and base ability is checked against the current catalog. Saved sets, empirical complete sets and clearly labelled item/move adaptations are separate candidate sources.

An item is usable when owned or seen in the Frontier Shop with a verified VP price. A legal item in the game catalog does not establish ownership or current shop stock. Shop prices older than 24 hours require refreshing. Budget is capped by known VP and covers held-item purchases only; training and recruitment costs remain unverified. An exact named item in the owned-item listing can establish “at least one” without inventing its quantity. Buying something is never automatic.

The dashboard has a **My collection & Doubles teams** section with saved-field completeness, collection and item evidence, corrections, a VP budget and proposals. Proposed leads are heuristic suggestions, not learned historical lead rates. Proposed sets are never written into verified current-team memory or applied to the phone. New market data can change the proposals without changing your actual team.

The first complete-collection runtime check took about **0.43 seconds** with a synthetic six-item fixture. That measures constraint/search behavior; it does not validate competitive strength or establish the actual contents of your bag. The UI deliberately requests item verification instead of claiming affordable teams when stock/prices are missing.

## Reproduction and next validation

```powershell
python tools/compile_team_library.py
python tools/read_inventory_archive.py
python tools/inspect_player.py
```

The archive reader is an offline recovery tool; avoid running it while the live service is modifying the same player profile. The live service synchronizes profile reads/writes through its advisor lock. The account reader targets the calibrated English phone layout; other layouts, unknown forms and incomplete numeric rows need review.

Further research should condition pair/lead recommendations on actual sets, weather/terrain, Mega choice and opposing archetype, then evaluate held-out full-team choices and outcomes. It also needs current regional/series action annotations, broader collection recognition and robust trial-expiry/price verification. The existing set-recall improvement is not an evaluation of this new builder's strategic quality.
