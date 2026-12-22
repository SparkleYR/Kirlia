# Kirlia battle-state and decision review

Reviewed 22 December 2026 UTC. The original recordings were read locally. The replays supplied the original OCR and already-recorded portrait and HP readings. They did not recreate raw camera frames or rerun the phone's image classifier.

## Opponent evidence

Kirlia now uses 43 distinct top-16 sheets from three completed M-D community tournaments on 19–21 December to supplement the installed 3,226-team set prior. A separate aggregate uses 1,947 legally attributable move executions and observed opening pairs from 98 public M-D Showdown games uploaded before 20 December. The same replay supplies no unseen commands, hidden moves, or targets to live decisions. Registrations still provide the displayed set frequencies. The extra evidence adjusts compatible set and move weights and helps choose opposing preview combinations to test. These weights are uncalibrated. [Source manifest](md-strategy-sources.json) · [Public tournament source](https://docs.limitlesstcg.com/developer/tournaments)

Earlier reporting mislabelled Las Vegas as M-D. It used M-C under the event-specific rules. Those sheets remain a cross-format stress test and are excluded from the new M-D prior. Singapore's official M-D broadcast is a source for manual expert annotations. No verified logs of its selected actions were included in this build. [Las Vegas regulation and teams](https://limitlessvgc.com/tournaments/452/teams) · [Singapore organizer](https://trainers-asia.portal-pokemon.com/sg/2026-27/premier-ball-league/) · [Official Singapore broadcast](https://www.youtube.com/watch?v=2A3FZEhzfMM)

## Rain and Commander · 172952Z

- Pelipper set Tailwind on turn 2. The new replay carries 3, 2 and 1 turns on turns 3, 4 and 5, respectively, and clears it before turn 6. The modeled speed for Archaludon was 210–274 with Tailwind, twice its 105–137 speed in those worlds. Pre-existing stages and other effects still apply. Grassy Terrain from known Assault Vest Rillaboom lasts five turns, so Grassy Glide has ordinary priority once it expires.
- Archaludon's first Draco Meteor was blocked by Protect. The second connected into Heatran with a corrupted Special Attack message. The new reducer keeps the confirmed −2 until Archaludon withdraws and clears it on withdrawal.
- On turn 5, Tatsugiri occupied a slot under Commander but could neither act nor be directly targeted. The replay restores Dondozo's Attack, Defense, Special Attack, Special Defense and Speed at +2 and removes the link when Dondozo faints. It directs Rillaboom at Dondozo. Preview flags Commander and rewards bringing reset or disruption. Switch prediction samples the partner when the other half is on the field.
- On turn 6, Pelipper switched to Archaludon and Tatsugiri Mega Evolved before using Muddy Water. The following trials fix that reply and vary three pre-decision opponent set and stat hypotheses. Candidate quality changes if Pelipper stays. In the recording, Heatran fainted. The bounded revised search can still prefer a staying line under its broad reply distribution.

| Turn 6 response | Heatran fainted | Opposing KOs | Mean immediate change |
| --- | ---: | ---: | ---: |
| Flash Cannon into Pelipper's slot + Grassy Glide into Tatsugiri | 97/192 | 48 | −0.605 |
| Heatran to Primarina + Grassy Glide into Tatsugiri | 0/192 | 49 | +0.239 |
| Heatran to Salamence + Grassy Glide into Tatsugiri | 0/192 | 49 | +0.126 |
| Heatran to Primarina + Grassy Glide into Pelipper's slot | 0/192 | 0 | −0.376 |
| Heatran Protect + Grassy Glide into Tatsugiri | 64/192 | 50 | −0.391 |

Turn 7's Wood Hammer was a redundant damage commitment. The old rationale mentioned Wide Guard because it could deny Hyper Voice, and a single-target hit covers that reply. The log does not show Pelipper using Wide Guard on turn 7. Even if it did, Grassy Glide was sufficient damage at 5%, without recoil. Kirlia now prefers Grassy Glide as the backup hit. The played Hyper Voice + High Horsepower line removed Pelipper with Hyper Voice and damaged Archaludon with the other slot. Kirlia's revised line still spends both moves on Pelipper if it stays and no Wide Guard is used. The right target depends on the likelihood of that guard and the opposing switch.

## Snow and Aurora Veil · 175037Z

- Preview now checks all 90 lead and reserve combinations for shared weaknesses, weather synergies, likely attacks, and available defensive answers. The replay chooses **Incineroar + Primarina**, with Salamence + Heatran in reserve. The played lead remains Salamence + Rillaboom in the turn-by-turn reconstruction. Salamence is 4× and Rillaboom 2× weak to Ice.
- At the first decision, the old reader identified Froslass but could not identify its nicknamed partner. The new planner can compare one line across each of the five remaining legal species hypotheses. The replay recovered a plan while the nickname was still unresolved. Later it linked names to verified portrait, move or ability evidence. In the final turn, the old recording remained in the searching state. Its frames already identified both opponents. The revised replay gives Haze in the losing position, and the board still admits a Thunderbolt response. One replay verifies recovery with the recorded OCR. It does not measure phone OCR latency.
- The parser now retains the confirmed opposing Flash Fire activation across the first HUD update, records the one-time Weakness Policy boost as +2 Attack and +2 Special Attack, and marks the item spent. The stat banner corroborates the item activation. Substitute remains attached to the right Heatran, and the simulator applies Sound-based Hyper Voice's normal Substitute interaction.
- Turn 4 was the last Tailwind turn. Heat Wave hit Regice for possible damage but did zero to opposing Heatran. The old search put too much weight on a favorable follow-up in its limited branch set. The updated comparison keeps a plausible reply alongside an adverse reply, explicitly tests Protect and repositioning lines, and charges for needless recoil, equivalent spread attacks that feed an immunity, and surviving Weakness Policy activations.

### Reconstructing the original +0.767

The log archived an immediate weighted mean of +0.127320 and an immediate worst reply of −0.610597. Applying the original 65/35 weights gives −0.130951 at the root. The second-turn mean/worst blend was +1.250499, inferred from the archived total because the log did not store the two components separately. The 35/65 root and continuation blend yields +0.766992. The actor contribution added +0.005648 for a displayed +0.772640. The simulator's score units are position values.

The revised offline audit scored 48 legal roots including the requested moves and the recorded double-spread line. It refined 47 after the no-progress filter. **Protect + Hyper Voice** was the strongest full comparison and is the revised bounded recommendation on replay. Flash Cannon or Earth Power into Regice with Hyper Voice cover a different read if Regice attacks. Repeated Protect with the last Pokémon requires a meaningful reason to spend the turn, such as beneficial expiry, residual damage, or recovery.

Here the forced reply is the opponent's observed Earth Power into Heatran and Regice Protect. Counts represent three pre-decision hypotheses with 64 paired seeds each.

| Turn 4 response | Heatran fainted | Opposing KOs | Mean immediate change |
| --- | ---: | ---: | ---: |
| Heat Wave + Hyper Voice | 6/192 | 0 | −0.393 |
| Flash Cannon into Regice + Hyper Voice | 5/192 | 10 | −0.257 |
| Earth Power into Regice + Hyper Voice | 5/192 | 10 | −0.257 |
| Earth Power into Heatran + Moonblast into Regice | 4/192 | 2 | −0.221 |
| **Protect + Hyper Voice** | **0/192** | **8** | **+0.364** |
| Protect + Haze | 0/192 | 0 | +0.071 |
| Flash Cannon into Regice + Haze | 1/192 | 0 | −0.586 |

Haze clears Regice's +2 Special Attack through Protect and spends the last Tailwind turn without damage. It is a legitimate safety line in the sampled situation. The real Heatran fainted. The absolute faint counts vary because exact opposing SP, items, critical hits and HP rounding are unknown.

## Coverage and export

The reducer separates explicit effect evidence, execution-based inference, failure and duration. The scoped rules cover weather, terrain, screens, Tailwind, rooms, hazards, single and compound stat changes, Protect, Substitute, and action restrictions represented by the pinned simulator. The reducer reports unresolved deterministic changes rather than treating every use as a hit. An effect which has no readable label or safe causal inference may still be absent. This is a coverage audit of the pinned move metadata and current observation surfaces, not a guarantee of every competitive interaction.

All 42 public replay positions in the prior audit completed on resampling the revised simulator, including the four previous Encore failures. Execution agreement was 22/73 labels for the actor, 35/73 for search-only and 32/73 combined. The previous comparison used 66 labels because four positions failed. These games have been reviewed across two iterations and remain useful as regression fixtures. Agreement tests a move interpretation, and the nine preview archetype fixtures test the new response to visible threats. Neither measures elite match win rate.

One recommendation remains visible. The export includes the three strongest available recommendations, score components and examples of rejection for actions outside the shortlist, actions illegal across plausible states, or lower-valued pairs. A new analysis with 18 seconds or less on the observed clock uses a shorter search. The exhaustive command is intended for postgame use because it takes longer. Cases for snow, rain, sun, Psychic Terrain, Trick Room, screens, Commander, setup and defensive teams run independently of the two recordings.

Reproduce the two exhaustive reviews from the repo root with the local recordings installed.

```powershell
$env:PYTHONPATH = 'src/python'
python tools/replay_md_revisions.py rain --deep
python tools/replay_md_revisions.py snow --deep
node tools/compare_md_replies.cjs out/md-revisions
```
