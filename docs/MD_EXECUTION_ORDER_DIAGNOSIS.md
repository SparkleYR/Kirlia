# Offline M-D execution-order diagnosis

The following are **conditional offline synthetic engine checks**, not reconstructed hidden opponent sets or instructions for an ongoing match. The input is the reported action order, field-duration ranges, and speeds; no private phone trace, weights, or unseen set is read. Independent public registration priors and the pinned M-D simulator (revision `362d3972f02ecc7a1cf69de7d4415e37754202df`) are used. The audit was executed against maintenance commit `e17bb31b6eb5ad8ebacbfa505ff0db45ca72a072`, after the timed benchmark ended. No production defaults or live controls change.

## T1: Helping Hand, then Dragon Energy before Mega Salamence

Helping Hand always has priority +5; Dragon Energy and the tested ordinary Salamence attack have priority 0. Helping Hand moving first does not establish that Farigiraf was faster. Starting field: no weather or Trick Room, Grassy Terrain [5,5], no asserted speed-changing status or weather ability. By the legal Champions stat formula (base + 20 + SP, 0–32 SP, nature modifier), Regidrago's unmodified legal envelope is **90–145**. Its reported sampled unmodified envelope 100–132 is narrower, not a verified actual stat. A normal-speed Regidrago cannot naturally outspeed Mega Salamence at 167. Choice Scarf, however, can: it multiplies Speed by 1.5, with the pinned engine rounding down a half. At raw 111 it reaches 166; raw 112 reaches 168. The observed order and KO are both reproduced in one full-health synthetic branch with raw 112, Choice Scarf, Mega Salamence Speed 167, and Helping Hand. This is an example of possible mechanics, not proof of the real KO damage roll or item.

Check the form attached to the reported 167. The current `live-model.cjs` speed table reads the reconstructed actor's current species `getStat('spe')`, not an as-yet-unexecuted Mega action's future speed. Base Timid Salamence with 32 Speed SP is 167; the Mega form of that same build is 189. Mega evolution updates Speed before the normal attack on that turn in the pinned engine. Targeted tests:

| Synthetic condition | Speed order / observed normal move |
|---|---|
| No Scarf, Drago 132 or legal max145, Mega167 | Salamence attacks first |
| Scarf raw106→159, base147 (no Mega) | Dragon Energy first |
| Scarf raw106→159, Mega167 | Salamence first |
| Scarf raw111→166, Mega167 | Salamence first |
| Scarf raw112→168, Mega167 | Dragon Energy first; synthetic Mega Salamence KO |
| Scarf raw120→180, base167→Mega189 | Salamence first |
| Scarf raw126→189, Mega189 | Speed tie (this seed Salamence first) |
| Scarf raw127→190, Mega189 | Dragon Energy first; synthetic Mega Salamence KO |
| Hypothesized Scarf but explicit `item_active=false`, raw132 | no item multiplier; Salamence first |

The six-species public preview has no exact matched roster in the packaged `md-field.json.gz` set (3226 submitted teams). Among 100 Regidrago sheets alongside Farigiraf, 28 are Scarf. The actual source-compatible model blends field registrations and supplemental public top sheets, weighting preview co-occurrence; `MDField._compatible` ranks the Timid Scarf set (Dragon Energy, Draco Meteor, Dragon Pulse, Earth Power) fourth for the reported six species, after Life Orb, Life Orb, Dragon Fang. Public support is real, but not a posterior probability or confirmation. Dragon Energy alone does not distinguish these sets. `LivePlanner.scenarios` normally uses three ranked worlds, subject to item uniqueness, known items, unknown slots, and other filters. This gives a concrete representation mechanism for the reported missing Scarf speed range. A Speed estimate from three worlds is not a legal upper bound, and the actual item remains unknown. Another legal possibility is activated Quick Claw (fractional priority, visible event), or an unobserved speed-state difference. Do not label any of these as observed.

## T5: Iron Head, Moonblast, Knock Off

The reported pre-action ledger is Trick Room [2,2], sand [2,5], Grassy Terrain [1,1]. Primarina speed 80. Excadrill Sand Rush sampled effective speed 216–308; item and ability not observed. Mega Tyranitar's raw legal unmodified speed is **81–135**, so the observed Moonblast ahead of Knock Off is compatible with active Trick Room and normal Tyranitar speed. All three identified moves have priority 0. Grassy Terrain does not reorder these three moves; Grassy Glide gets its conditional priority on grassy terrain but was not one of the observed moves. `createPosition` hydrates active Trick Room durations separately from weather and terrain. Trick Room with 1 turn left still reverses normal order during the turn and expires in residual processing, which the actual pinned engine test logs.

The controlled synthetic board uses Primarina 80, Excadrill Sand Rush 280 in sand, Mega Tyranitar 91, plus an irrelevant fourth Pokémon selecting Protect. We compare only the three specified attacks; no claim about actual damage or targets is made.

| Conditions | Order of the three ordinary attacks |
|---|---|
| Active TR [2,2], sand | Moonblast → Knock Off → Iron Head |
| Active TR [1,1], sand | Moonblast → Knock Off → Iron Head; Trick Room ends afterward |
| TR absent, sand | Iron Head → Knock Off → Moonblast (does not match full observed order) |
| Active TR, no sand, Sand Rush | Moonblast → Knock Off → Iron Head |
| Active TR, sand, Mold Breaker or Sand Force, minimum speed97 | Moonblast → Knock Off → Iron Head |
| Active TR, sand, Sand Rush + Iron Ball, or paralysis, minimum speed97 | Moonblast → Knock Off → Iron Head |
| Active TR, Sand Rush + Quick Claw proc (speed280) | **Iron Head → Moonblast → Knock Off**, `item: Quick Claw` activation in log |
| Same Quick Claw set without activation, same field | Moonblast → Knock Off → Iron Head |
| Active TR, non-Sand Rush + Iron Ball (speed48), or non-Sand Rush with speed drop (64) | **Iron Head → Moonblast → Knock Off** |
| Active TR, Sand Rush and sufficient speed drops (example −4 stages, speed72) | **Iron Head → Moonblast → Knock Off** |
| TR absent, sand and Mega Tyranitar speed reduced to 60 | **Iron Head → Moonblast → Knock Off** |

The no-TR-only hypothesis fails: with no other modifiers, Mega Tyranitar's legal minimum81 must be faster than Primarina80 in ordinary speed order. An unmodified non-Sand Rush Excadrill has legal minimum97 and still cannot naturally move first under active Trick Room against Primarina80. Quick Claw is legal in the pinned Champions catalog and can give fractional priority +0.1 on a proc, independent of Trick Room within this move-order bracket. Iron Ball also legal; Room Service and Lagging Tail marked unavailable. These observations clarify possibilities, not their actual occurrence. In the public prior, Iron Head-compatible Excadrill registrations are overwhelmingly Sand Rush Focus Sash (top four ranked sets; 145/156 pooled registrations have Focus Sash). None of those compatible public rows carry Quick Claw or Iron Ball. Mold Breaker and Sand Force are represented (rank8 and rank9) but their ability change alone is insufficient. Mega Tyranitar-compatible public sets also exist with the observed High Horsepower and Knock Off. Neither prior coverage nor a plausible test branch establishes the hidden set.

The user-reported OCR contained no Trick Room expiry banner. That is not proof of an actual expiry nor its absence: field reconstruction, missed OCR/event, stage/status effects, acting form and any item activation remain unresolved. Do not silently reset the two-turn field state to zero or assert Quick Claw was revealed. Real evidence needed for discrimination is a confirmed event stream around the relevant turn, actor forms at selection and execution, any Speed-stage/status changes (including during the turn), item-activation text and at least one subsequent order relation. Priority-changing events not captured in the trace are possible; distinguish from a verified effect. The engine reproduces expected ordering for coherent inputs; the discrepancy alone is not evidence of a simulator rule bug.

## Reproduce offline

```sh
python tools/audit_execution_order_priors.py
node tools/audit_execution_order.cjs
node --test tests/js/execution-order.test.cjs
```

The JS test passed (1/1 consolidated regression, about 3.8 s), covering legal held-item flags, actual Mega transition, exact action order and Trick Room residual expiry, and matching controlled Quick Claw activation and nonactivation branches. The pinned M-D engine is required at `out/engine/md/upstream`. The Python script prints only public registration aggregate data and ranked hypothetical sets, not user-specific hidden information. No probability calibration or win-rate comparison is implied by these deliberately causal synthetic checks.
