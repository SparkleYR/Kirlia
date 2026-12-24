# Version 1: ranked marginal uncertainty, not fabricated ranked sets

This is a separately versioned **offline** experimental companion to the registered-set forecast engine. It does not change that engine, its policy, prior, UI, damage worlds, or deployed observer. It does not read an actual match, phone, opponent request, private state or future outcome.

## Selection and contract

The [dated 44-species gap audit](../meta_ranked/README.md) identifies item, ability, nature and move marginals missing from accepted exact-species tournament sheets. The allowed input is the local, versioned derived gap list (Dec23 M9 Doubles M-D), with linked source and native legality witness; Battle data provided by [Pokémon Champions Battle Data](https://championsbattledata.com/), unofficial.

The catalog builder admits only:

1. A missing label with a retained **strictly positive** displayed individual percentage. No inferred support from a displayed 0.0%, absent rows, omitted lower percentages or outside-species data. Timing rows separately retained in the prior audit can also qualify.
2. A native-legal single-field witness against a registered set, already audited. No witness set is published as an observed team, nor reused as a synthetic joint sample in the forecast.
3. A relevant mechanic: duration, intrinsic Speed item/nature, fractional action-order item, conditional defensive/contact item, ability with supported native hook, priority/speed-control/field/setup/pivot moves or high-percentage conventional moves. Numerical direct damage is deliberately not added.
4. A deterministic cap: first keep the top qualifying candidate in each category, then fill to **five per species**, at most three in a category. Ranking is by mechanic tier, displayed marginal as a secondary within selection, source rank and name tie-break. This is a coverage-slate choice, **not** predicted probability or policy.

Of 103 material positive labels with a native witness, **99** enter the cap across **40** of the 44 source species. Counts by type: 29 nature/intrinsic-Speed, 19 item interaction, 17 direct Speed item, 16 move property, 9 fractional order, 6 ability condition, 3 duration. All are independent fact records.

`analyzeMarginal({publicLines,ownRegistration,ownRequest,seat,owner})` returns a distinct `marginalFacts` array, at most five per identifiable active opponent (ten total). Each has current species/slot, one category and label, its source URL/date/rank/displayed percent, `evidence: "listed marginal; joint unknown"`, public visibility and a narrowly conditional native property. It **cannot** create or return an opponent moveset, registration count, new damage world, joint probability or ruled-out action. The original `analyze` result stays unmodified; any experiment displaying both must visually preserve their separate evidence classes.

* Duration: pinned native duration callback gives 5 vs 8 at **creation time** when the relevant extender item is active on the actual setter. This never overwrites observed remaining duration. If the item is later lost, the historical duration is not retroactively changed. Existing baseline already protects 5–8 uncertainty.
* Choice Scarf/Iron Ball and Speed nature facts: pinned native level-50 stat calculation across 0–32 legal Speed points, compatible nature extremes where unknown, active item factor if relevant. These are **intrinsic unmodified ranges**, not current turn order or a newly composed item+nature+move set. Tests against actual isolated native Speed substantiate the factors. If public field/status/boost/suppression changes the context, the sidecar annotates the omission instead of comparing against actual opponents.
* Quick Claw: native fractional-priority hook verified; potential within-bracket order changes, not a Speed increase or guaranteed proc. Reported percent is selection marginal, not proc chance. No probability is computed.
* Move property: native base target/priority/type/category and recognized effect (e.g. Scary Face's -2 Speed stages if applied, U-turn switch effect). A base priority does not certify effective priority, eligibility, target, action execution or damage.
* Item/ability condition: narrowly described qualifying interaction with native effect hook, not a numeric damage or survival prediction. E.g. Focus Sash at full HP and qualifying lethal hit, Heatproof against Fire, Reckless on eligible recoil/crash attack. Representative hook checks included; not a complete event-interaction verification across all moves.

The public reducer is the same frozen practice-only reducer. Known incompatible current item, consumed item, revealed Mega form and incompatible/suppressed/replaced current abilities withhold the corresponding notes. Revealed item is labeled *current*, not inferred original after transfer. Some native abilities are replaced/suppressed, making original registration unknown; no substitute ability is invented. After a Mega reveal, exact registered base form is recovered only if the public joint catalog maps the Mega to exactly one source species. Outside the supported state, replacement/preview/completed phases, Commander passenger, ambiguous identity or unsupported volatile modification, no action notes are emitted. A current lock can withhold move availability; public action history is not silently upgraded into proof of the original exact four. No note ever asserts impossibility by marginal omission.

## Controlled evidence (NOT new competitive win rates)

Baseline is the unchanged registered-set engine from commit `c4fefd37946bd0afcf6ff7d76b2e41ef1afa95e2`, source SHA256 `2c085bcbca07f33cfd2f8e1a3b5b9f5af325fce2afefac8d9b72b7ec1415205d`, pinned native revision `362d3972f02ecc7a1cf69de7d4415e37754202df`.

Nineteen prespecified, legal native opening fixtures, single field at a time. For each rare label, choose the first existing complete registration whose single-field alteration passes full native team legality; put it in lead slot. Use controlled SP (2 HP/32 Attack/32 Speed) for this synthetic check only. The focal rare label is absent from the full frozen prior and the resulting full joint tuple is therefore synthetic and **not a historical observation**. Matched source controls use existing registered fields. Own registered team and public spectator prefix are identical across baseline and sidecar, one seat. No future battle state or true enemy item is provided to the analyzers. Only the harness reads native truth for scoring. This is a designed mechanism-coverage panel, not disjoint human roster validation, policy quality, random rare builds or actual multi-turn match outcomes.

| Field coverage (one target field per fixture) | Frozen baseline | Baseline plus separate marginal notes |
|---|---:|---:|
| 12 deliberately constructed rare fields | 0/12 | 12/12 |
| 7 matched existing registered fields | 7/7 | 7/7 |

The seven known fields are not duplicated as marginal-gap notes. Mean number of distinct focal-field labels for the rare fixtures rises from 5.17 to 6.67; controls 5.43 to 6.71. Maximum whole-field notes observed: eight (cap ten). This is a breadth tradeoff, not calibration. The baseline correctly abstains on uncovered sets; neither omission nor absence of a particular Speed range is scored as false impossibility. The sidecar added **zero** categorical rulings of impossibility.

* Staraptor with rare Scarf: actual native Speed 250; baseline current-form envelope 120–167; conditional intrinsic extension 162–250.
* Tyranitar with rare Scarf: actual 186; baseline 72–124; conditional extension 108–186.
* Staraptor with Brave: native 136 already inside baseline envelope, extension separately identifies nature support and 108–136 intrinsic range.
* Known Garchomp and Regidrago Scarf controls already covered; sidecar does not duplicate them. Iron Ball factor additional native test passed. Native exactly-eight turn Grassy/Psychic Terrain startup with rare Extender is explained by source-backed duration notes. Baseline already returns 5–8 uncertainty for both; neither numerical range nor timer is narrowed. Assault Vest Rillaboom native ordinary 5 is still covered.
* The source White Herb control actually consumed its item at startup; registration coverage was checked against declared item, not incorrectly equated with current held item. Revealed Mega rejects alternative current-item marginals; item loss, Magic Room, wrong-seat/request/split, swap, Commander and unknown-species controls check abstention.

Warm single-core CPU2, paired 19 local opening forecasts, no startup dependency load: baseline median/p95 **755/1,230 ms**; separate sidecar **0.82/8.27 ms**; serial combined **760/1,238 ms**. The first sidecar invocation on each campaign board remains included. These are measured wall times on one host, not on a phone or evidence that a complete game planner meets a deadline. With n=19, nearest-rank p95 is the maximum. No new damage simulations in sidecar; cold native load is not included.

## Reproduction

Requires pinned compiled native M-D runtime and prior data artifacts from the preceding research commits:

```sh
node research/meta_marginal/build_catalog.cjs out/check-catalog.json
node --test research/meta_marginal/extension.test.cjs
node research/meta_marginal/campaign.cjs out/new-campaign.json
```

Compare rebuilt catalog bytes with committed `catalog.json`. The campaign uses the frozen registered-set engine at `research/meta_engine/engine.cjs` if integrated into the research checkout. From a separated checkout set `KIRLIA_META_ENGINE` to the exact frozen module path, and check the emitted source hash. Preserve the native/runtime versions and CPU affinity for timing comparison. Fixture field identities and coverage are deterministic; wall times vary.

The rare-label controls are deliberately favorable to the scope defined by the gap slate (all selected, positive, mechanically witnessed). They do not measure how often unlisted items, unsupported ability transformations, action combinations, true joint sets, SP distributions or rare outcomes occur in real games. Independent held-out actual completed game decisions, wider coverage, and prospective validation remain necessary. The current released observer is unchanged.
