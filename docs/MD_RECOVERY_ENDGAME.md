# Offline endgame, Speed-envelope and item-reference validation

This separately reproducible M-D study runs entirely in the pinned local simulator, not on a connected phone, live game or human tournament. It leaves the existing offline defaults and neural weights untouched. Results concern assumed registered teams and fixed continuation policies, not wins against the players themselves.

## Endgame decisions under equal practical budgets

The previous terminal evaluator had no demonstrated strategic gain. The recovered experiment uses a prospectively fixed suite of ten constructed open-sheet cases: weather/terrain/speed expiry, Armor Tail/priority, recovery and PP, repeated Protect, reserve preservation, 1v1, 2v1, difficult 2v2 and a genuine native forced replacement with two legal reserves. It is a development control suite, not a population estimate. The independent trajectory replication uses all **18 sealed public M-D registrations** from [the recovery panel](../tests/fixtures/competitive/md-recovery-panel-v1.json) (six top-placing teams and 12 diverse core-stress teams). These are completed public registration fields with imputed legal points; not complete hidden builds, actual human actions, or official seeds. Several registrations share an event, so both roster- and event-cluster uncertainty are reported.

Each arm has the same 3,000 ms cooperative acceptance limit, 240 native transition cap, common up-to-five root choices and three reply columns, common RNG. Baseline repeatedly scores one-transition outcomes using the standard board evaluator; adaptive reserves the identical first complete screen, then compares three shallow finalists with 4-/6-request terminal-aware rollouts (reduce depth only to fit remaining work). Deep terminal outcomes carry more weight than truncated heuristic states. Both arms accept only a completed paired grid, retain the earlier valid choice on expiry, and count the legal heuristic fallback if no computed grid exists. Depth and terminal evaluation change together; this is not a terminal-only ablation. `Battle.choose` counts include actual submitted simulation choices but not internal `Side.choose` legal enumeration probes; wall time includes enumeration. Cooperative timing cannot interrupt a native call already in progress, so returned wall time can exceed the deadline without accepting late refinement.

Independent sensitivity probes vary up to six legal root candidates and four fixed counter-replies using disjoint seeds, stopping after a differing terminal outcome. No board is removed. Held continuations use six other seeds, varying heuristic/aggressive/defensive opponent styles. Both native seats are tested; identical selected commands share the identical continuation. Censor any sequence that fails to terminate by the fixed 48-request limit, rather than calling it a loss or draw.

### Constructed stress cases

| Case | Shallow wins / 12 | Adaptive wins / 12 |
|---|---:|---:|
| Last sun turn, Aqua Jet | 0 | 0 |
| Trick Room expiry + Armor Tail | 0 | 0 |
| Tailwind expiry, Encore | 8 | 12 |
| Rain expiry, recoil and reserve | 12 | 12 |
| Screen expiry and Recover | 10 | 12 |
| Toxic/Rest and constrained PP, 1v1 | 0 | 0 |
| Vulnerable 2v1 priority | 8 | 8 |
| Repeated guard and reserve | 4 | 6 |
| Priority denial and switch | 10 | 12 |
| Actual forced replacement, two reserves | 12 | 12 |
| **Total** | **64/120** | **74/120** |

All 20 board-seats reached; 292 independent diagnostic paths separated final outcomes on 16/20. Both arms returned a computed recommendation in all 20 selections, changed eight, had 12 better/2 worse/106 equal held outcomes, and 52→62 wins out of 96 held continuations from sensitive boards. No censoring or illegal continuation defaults. Equal synthetic case-cluster improvement +8.33 percentage points, descriptive bootstrap interval **+1.67 to +15.0**. The forced replacement case had two legal alternatives but no sampled terminal separation; do not claim a demonstrated better switch from that case.

| 20 synthetic selections per arm | Shallow | Adaptive |
|---|---:|---:|
| First computed median/p95, ms | 125/336 | 121/165 |
| Returned median/p95, ms | 1,655/2,868 | 1,140/1,474 |
| Clock expiry | 1 | 0 |
| Transitions | 4,797 | 4,652 |
| Native `Battle.choose` calls | 9,114 | 8,844 |

### Independent native public-roster trajectories

For each roster and seat, generate local native trajectories on fixed discovery seeds and rotated opposing bring orders with heuristic/aggressive/defensive styles. Take the first move request on turn 3 or later with ≤2 living members per team, or a meaningful native forced-replacement request with ≤3 living members per side and at least two legal choices. No edited HP or future outcome selection enters discovery. Missing boards would be explicitly recorded after four attempts. All 36/36 reached after 47 discovery starts, including 13 genuine forced-replacement roots. Of 752 independent probe paths, 13/36 board-seats showed terminal separation; no paths were censored. These are simulation positions generated from public registrations, not actual late positions played by those people. Bringing a core does not prove it activated its mechanism.

| Held native continuations | Shallow | Adaptive |
|---|---:|---:|
| All 18 public rosters | **158/216** | **164/216** |
| Six top-placing registrations | 48/72 | 47/72 |
| Twelve core-stress registrations | 110/144 | 117/144 |
| Independently sensitive subset | 50/78 | 57/78 |
| Forced replacement roots | 67/78 | 70/78 |

Ten pairs improved, four worsened and 202 were unchanged; 15/36 selected commands changed. All held outcomes terminated, no illegal continuation defaults or generic fallback. Equal-roster paired improvement +2.78 points, descriptive 20,000-resample roster-cluster interval **−0.93 to +7.41**. Equal weighting of the seven actual event clusters gives +1.79 points, descriptive interval **−1.19 to +4.76**. Repeated seeds, seats and shared organizers are not independent tournament samples.

| 36 native trajectory selections per arm | Shallow | Adaptive |
|---|---:|---:|
| First computed median/p95, ms | 116/293 | 120/246 |
| Returned median/p95, ms | 1,522/3,008 | 1,514/2,303 |
| Clock expiry | 3 | 0 |
| No computed recommendation | 0 | 0 |
| Transitions | 8,564 | 8,449 |
| Native `Battle.choose` calls | 14,968 | 15,873 |

All 36 adaptive boards completed deep sweeps. Fewer transitions and somewhat lower p95 did not mean fewer native choices. The top stratum slightly regressed; both uncertainty intervals include zero. **Keep this continuation challenger experimental/unpromoted.** A positive result restricted to these open-sheet generated roots is not a stronger complete closed-sheet planner or a proved endgame solution. Timing is from the local single-affinity Linux run; other hardware and concurrent load can change clock-limited choices.

## Native hidden-Speed and action-order controls

28 controlled native cases (two seats and both uncertain Tailwind endpoints) distinguish actual known assumptions from hidden inference:

| Native assumption | Result |
|---|---|
| Timid max-Speed Regidrago vs Salamence | 145 vs base 167, Mega 189; Mega Salamence moves first |
| Same with active Choice Scarf | Regidrago 217, Dragon Energy first; Mega Salamence faints before moving |
| Scarf + paralysis, lost item, or Trick Room | Reversed order in these respective fixtures |
| Own Tailwind uncertain `[0,1]` vs Scarf | Regidrago first without Tailwind, Mega Salamence first with it |
| Pelipper switches in beside Basculegion | Swift Swim 130→260, now ahead of Garchomp 169 |
| Torkoal switches into rain | Basculegion 260→130, Garchomp first |
| Indeedee replaces terrain before attacks | 137-Speed Grassy Glide loses its prior execution order vs 145-Speed Regidrago |
| Confirmed Commander versus non-Commander Dondozo | Dondozo 87→174, reversing order against Heatran 99 |

These known-assumption controls explain why an item, speed band or base-form stat alone cannot establish order. They do not identify the historical Regidrago's item. Weather, terrain, priority, switches and Mega transformations can change order within the turn.

### Verified closed-public forecast coverage, all 18 registrations

72 local openings (both seats, two sealed brings per roster), only the spectator prefix, our own registration and visible opponent preview enter the forecast. Actual assumed native opposing fields and deterministic comparator commands are used after forecast output freezes, not leaked into it. Verified exact local model adapter produced three worlds on all 72 within the 3 s envelope; warmup 1,379 ms separate, warmed projection/forecast median 18 ms/p95 42 ms. This is forecast construction, **not the full search recommendation clock**.

| Coverage diagnostic | Cheap public world | First model world | Any of three worlds |
|---|---:|---:|---:|
| Strict current cross-slot effective-Speed signs / 280 | 250 | 216 | 278 |
| All strict signs in one same world / 72 | 50 | 16 | 54 |
| Interacting equal-priority non-transform attacks / 88 | 84 | 69 | 86 |
| Complete actual paired command mappable / 72 | 43 | 36 | 52 |
| Native order matched where both interacting moves actually executed / 30 | 15 | 11 | 15 |
| Exact assumed active foe Speed / 140 | 90 | 24 | 96 |
| Assumed Speed inside sampled min/max / 140 | 90 | 24 | 122 |
| Unrevealed active item represented / 138 | 98 | 100 | 114 |
| Unrevealed active ability represented / 108 | 98 | 98 | 104 |
| Explicitly revealed active ability represented / 32 | 30 | 32 | 32 |

No ties in this assumed-spread sample. Exclude swallowed Commander occupants from acting cross pairs. Interacting pair requires two damaging commands with same current native priority, no chosen transform in that pair, and at least one attacking the other. This is a proxy, not exhaustive tactical significance. In 42 other pairs an actor fainted without moving; do not impute its executed order or attribute the faint to the counterpart. Exact command mappability tests each forecast world's native legal menu under fixed comparator actions. Cheap/full model coverage of hypothetical order does not prove stronger actual decisions.

The two full-world misses are the mirrored seats of `recovery-top-1` bring 3456: actual public Scarf Basculegion with an imputed fast 214-Speed spread versus our Sneasler. Cheap projected 195 (still ahead of Sneasler), but the verified sampled Scarf world 160 and other worlds 130/98. The item appeared in all profiles, yet none sampled the exact true assumed Speed. A support-rich set hypothesis can still omit a fast stat envelope. The cheap view constructed two worlds with impossible Drought for Alolan Ninetales (`recovery-top-5`, both seats bring 3456), despite its explicit public Snow Warning setter event. Native snapshot construction accepts an existing ability ID, not necessarily a species-legal ability. The full model worlds had no species-illegal ability in this panel. Eighteen of 32 active ability disclosures were explicit public setter events absent from the cheap ledger. These are distinct reconstruction and hidden-envelope problems. Retain the original three worlds; additional fast-item hypotheses require their own matched outcome and end-to-end timing study before any adoption.

## Independent restricted damage calculation expansion

Extend the earlier one-pair neutral non-STAB reference check to four different assumed attacker/defender combinations, two moves each, eight controlled held-item conditions, including isolated Specs/Vest, both, Magic Room, attacker item lost, defender item lost, and both lost. The arithmetic uses specified level-50 Champions base +20+points, nature floor, appropriate 1.5 stat multiplier with halves down, ordinary neutral noncritical single-target base damage and 85–100 roll. It reads no native damage callback; powers and base stats are explicit. The released `@smogon/calc@0.12.0` generation 0 is compared where its species/move exist, not overridden with native stats to manufacture independent coverage.

**64/64 native envelopes agree with independent arithmetic.** Released calculator coverage is 48/64, agreement 36/48. Heatran is absent in released Champions Gen0; its 16 rows are independently calculated arithmetic + pinned native only, calculator explicitly unavailable. All 12 available-reference discrepancies are precisely neutral **special** attacks under one active modifier (Specs-only, Vest-only, or the opposite item lost). Physical attacks and no-item, both-item, Magic Room and both-lost controls agree. Agreeing both-item ranges can reflect cancellation, not implemented individual effects.

| Example special move | Native none | Specs | Vest | Released calc for isolated Specs/Vest |
|---|---:|---:|---:|---:|
| Gengar Psychic vs Arcanine | 47–56 | 70–83 | 32–38 | 47–56 |
| Raichu Focus Blast vs Arcanine | 45–53 | 66–78 | 30–36 | 45–53 |
| Salamence Flamethrower vs Gengar | 40–48 | 60–71 | 27–32 | 40–48 |

This independently supports the pinned native stat callbacks for these restricted cases and the released-calculator omission diagnosed in [the earlier item audit](MD_ITEM_REFERENCE_AUDIT.md). It does not establish exact retail cartridge behavior or every M-D ability/item/move interaction, nor does it clear the existing reference-gap TODOs. No dependency or production mechanics changed. Controlled real-device observations would still be needed to establish cartridge agreement.

## Reproduce

The archived evidence below contains public/imputed/synthetic summaries and completed local outcomes; no private model, battle journal, or raw source player export. Native and arithmetic tests use the pinned simulator and locked calculator. For verified forecast-only audit, supply the exact previously verified local M-D model folder and current M-D database.

```powershell
node tools/recovery_strategy_endgame.cjs | Set-Content -Encoding ascii out/new-endgame-synthetic.jsonl
node tools/recovery_strategy_endgame.cjs tests/fixtures/competitive/md-recovery-panel-v1.json.gz | Set-Content -Encoding ascii out/new-endgame-panel.jsonl
python tools/recovery_strategy_endgame_report.py out/new-endgame-panel.jsonl
node tools/recovery_strategy_endgame_speed.cjs | Set-Content -Encoding ascii out/new-speed.json
node tools/recovery_strategy_endgame_items.cjs | Set-Content -Encoding ascii out/new-items.json
node tools/recovery_strategy_endgame_forecast.cjs out/engine/md/audit-v2/validated/models out/champions-md.db tests/fixtures/competitive/md-recovery-panel-v1.json.gz | Set-Content -Encoding ascii out/new-forecast.jsonl
python tools/recovery_strategy_endgame_forecast_report.py out/new-forecast.jsonl
node --test tests/js/recovery-strategy-endgame.test.cjs
```

Portable [constructed endgame](evidence/recovery-strategy-endgame-synthetic.jsonl), [public-roster endgame](evidence/recovery-strategy-endgame-panel.jsonl), [native Speed controls](evidence/recovery-strategy-endgame-speed.json), [damage-reference rows](evidence/recovery-strategy-endgame-items.json), [forecast-only order audit](evidence/recovery-strategy-endgame-forecast.jsonl). Report scripts reject mismatched source/panel hashes, missing/duplicate cells and incomplete discovery/held seed sets. No connected-game behavior or default policy is modified by these experiments.
