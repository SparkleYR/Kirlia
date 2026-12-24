# Authority-first M-D rule and native migration audit

Offline research, checked December 24, 2026. This report distinguishes official game rules from two exact community simulator implementations:

* historical native JS: `362d3972f02ecc7a1cf69de7d4415e37754202df` (Dec 2);
* corrected candidate native JS: `7aa073fb2e466ad984fa24619312f87e42543a46` (Dec 4 source timestamp, Dec 5 UTC).

These are separately built checkouts and are not an official game executable, observed cartridge replay, or interchangeable historical benchmark result. The Commander-specific target/Order Up suite and migration are covered separately by the dedicated mechanics worker. No stable runtime pin or shared live bridge is changed in this package.

## Authoritative patch timeline

| Source | Confirmed scope |
|---|---|
| [Official M-D regulation, updated Dec 2](https://champions-news.pokemon-home.com/en/page/878.html) | M-D Dec 2 through Mar 3; one Mega Evolution per battle; no duplicate held items; Latias, Latios, Heatran and Tatsugiri Megas newly eligible. Battle Bond Greninja is eligible; its ability is not trainable into another. |
| [Official M-9 ranked season](https://champions-news.pokemon-home.com/en/page/884.html) | Ranked season M-9 Dec 2 through Jan 6, under M-D. The season endpoint and regulation endpoint are different. |
| [Dec 2 maintenance](https://champions-news.pokemon-home.com/en/page/882.html) | Maintenance finished 07:00 UTC. Added M-D species/items. Rock Slide accuracy 95%, flinch chance 20%; four listed other moves become fully accurate. New learnset additions, Flash Fire effect retention through Mega, and Stalwart ignores Substitute in addition to enemy redirection. These battle-balance changes apply across regulations. |
| [Dec 10 maintenance](https://champions-news.pokemon-home.com/en/page/905.html) | Maintenance finished 04:00 UTC. Corrected an intermittent ability-trigger interaction when Adrenaline Orb activates; no complete mechanical trigger specification or detailed list of other fixes. Both native source pins *precede* this announcement. |
| [Sept 9 M-C maintenance](https://champions-news.pokemon-home.com/en/page/817.html) | Earlier removals (Politoed Pound, Archaludon Mirror Coat/Metal Burst), Slash enabled, Wish and Strength Sap displayed PP reduced 12→8. Carryover tested in M-D, not mixing old M-C usage data. |
| [4Gamer interview with producer/development director Masaaki Hoshino](https://www.4gamer.net/games/886/G088682/20261216055/) | Published Dec 19; recorded Dec 9. Developer explains the M-D rollout and balance intent. Dondozo Fissure/Yawn removed; Commander no longer deliberately nullifies attacks aimed at the passenger's slot, and against only the host an otherwise spread attack uses ordinary power. Toxic Boost doubles eligible poisoned physical attack power. Choice Band, Choice Specs and Assault Vest arrived in M-D, unlike earlier Scarf. Mega Heatran Water Compaction and Mega Tatsugiri Special Order discussed. |

The interview confirms rules/design points but is **not** a comprehensive patch changelog. It does not specify a numeric Band/Specs/Vest multiplier, every Commander redirect/target branch, or every Dec10 trigger. The producer describes the Toxic Boost change as part of the balance discussion, with the stricter poisoned condition justifying a larger boost. We do not interpolate a precise unlisted implementation timestamp. Translator-dependent names are resolved via native canonical English names, not guessed from a generic ninth-generation dex.

## Official roster and held-item parity

The official linked [held-item list](https://web-view.app.pokemonchampions.jp/battle/pages/events/rs179440087330payxlf/en/item.html) contains 178 entries. The linked [eligible-Pokémon page](https://web-view.app.pokemonchampions.jp/battle/pages/events/rs179440087330payxlf/en/pokemon.html) contains a public literal array of 288 rows (254 Pokédex numbers) embedded in its page. We parse only these factual entries from public HTML; no scripts executed, images downloaded or names published from unrelated records. Exact source digests in the results. The pages may change later.

Both pins: **178/178 exact item-name IDs; zero missing/extra legal held items** by native item legality. All 288 official rows map to 288 legal native species/form identifiers (zero missing or rejected). Explicit number/form mappings handle the publisher's display names rather than blindly stripping regional or gender distinctions. For generic visual labels such as Vivillon, Maushold, Squawkabilly, the form-code representative is an inference; see the checked native equivalence.

Raw native species checks yield 422 names, not 422 starting registrations. There are 31 additional non-Mega/non-battle labels whose stats, types, abilities and native move-pool match one of the mapped same-number forms (e.g. blue and white Squawkabilly match the corresponding displayed ability group; do not collapse differing ability groups). The other 103 unmatched names are Mega or battle-only forms. Four additional Pokédex numbers appear only because the raw check accepts battle-only names; explicit full-set registration attempts for all eight such forms, using ordinary or their required items (11 attempts), reject them in both pins. Thus no uncovered legal starting species or illegal newly allowed held item was found by these checks; this is not an exhaustive proof of every acquisition/whole-team legal combination.

**Revalidation for migration:** all 1,824 complete accepted historical tournament sixes still pass native team legality in both pins. As originally audited, no hidden SP are imputed; use one HP point only as a legal-set witness, separate from source evidence. All **491** ranked-gap single-field witnesses remain native legal. All **99** selected ranked-marginal sidecar facts reproduce identical native property/hook digests and frozen speed/duration calculations across pins. None requires omission due solely to 7aa. This validates field mechanics/evidence compatibility, not ranked predictive strength.

## Native checks versus authoritative statements

Both pins produced the same results below:

| Check | Result | Interpretation |
|---|---|---|
| Rock Slide | accuracy 95, flinch 20 | Exact official values. The official change is already implemented in the old M-D pin; not newly fixed by 7aa. |
| Screech, Steel Wing, Metal Sound, Frost Breath | accuracy 100 each | Exact official values. |
| Dec2 new learnsets | 34/34 listed species+move controls legal | All Psych Up additions and the separately listed Slack Off, Roost, Tailwind, Wonder Room, Play Rough additions tested through native set validator. |
| Removals | 5/5 illegal; Slash available | Three earlier removals + Dondozo Fissure/Yawn described by developer. |
| Wish, Strength Sap | actual request PP/maxPP 8/8 each | Official 12→8 already matches native slots. Dex base PP 5 is not the actual Champions PP value. |
| Toxic Boost | 2× native boost for poisoned/badly poisoned physical; none for healthy or Special | Matches developer interview. |
| Stalwart | native tracking/bypass flag true; Flash Cannon into Substitute reduced target HP 202→62 with substitute HP 50 unchanged | Tests actual bypass and native redirect-tracking property, not every redirection/priority interaction. |
| Flash Fire through Mega Heatran | actual activation visible; boost survives transformation, current ability Water Compaction; qualifying Fire hook 1.5; water hit Defense stage +2 | Official persistence confirmed; developer discusses Water Compaction. Numeric boost evidence here is native. **Separate observation-to-snapshot gap was discovered and fixed in the next-only adapter below.** |
| Mega Tatsugiri Special Order | SpA stage 0→+1 on native Mega | Developer describes special-attack effect; precise +1 in this comparison is native evidence. |
| Choice Band/Specs/Scarf, Assault Vest | native 1.5 stat modifiers each; actual Specs lock on Shadow Ball blocks other move, Vest disables Protect | Eligible items and choice restriction supported by publisher/developer; exact ratios are simulator evidence, not a claimed numeric quote from the interview. Earlier independent calculator disagreements should not be treated as changed cartridge rules. |
| Adrenaline Orb + Unburden | in a specific controlled Intimidate entry: Orb consumed, Spe +1, Unburden triggered, stored 189 → effective 566 | Both pins pass this narrow interaction. **Cannot infer** parity with all real Dec10 cases or unspecified fixes. |

The native Mega mappings/abilities/base Speeds also agree between both pins for newly eligible Latias/Latios (Levitate, 110 each), Heatran (Water Compaction, 67), all three Mega Tatsugiri forms (Special Order, 92), and Garchomp's ordinary Mega and Z (92 vs 151). These are *species base stats*, not the level-50 field speed.

## Timer distinction

Official ranked M-D regulation: total match time 20 minutes, player time 7 minutes, a turn 45 seconds, preview 90 seconds. Both native Showdown VGC Timer rules expose starting 420 seconds, max-per-turn **55 seconds**, grace/first-turn 90 seconds, disconnection timer and timeout auto-selection. Native server timing is not the official game's complete timer. Standalone native practice can impose independently chosen budgets; previous 3s/18s harness comparisons are comparative deadlines, not faithful emulation of the 45-second clock nor proof of reliable recommendations in actual games (total or personal timer can constrain a turn further). No actual timing equivalence is claimed.

## Flash Fire projection defect and separate correction

A complete synthetic known-stat native test triggered Heatran's Flash Fire with an opposing Fire move, then Mega Evolved. Actual spectator log exposed the exact start token before the Mega. Native continued the boost after the ability became Water Compaction. Historical reducer stored a generic `abilityflashfire` key; shared snapshot hydration ignored it, and even an experimentally canonicalized `flashfire` key was rejected because the current ability was no longer Flash Fire. One noncritical high roll Flamethrower into the same Sylveon was **150 native vs 100 reconstructed**. This is a proven observer/bridge error despite both native versions implementing the mechanic correctly. The 25-event prior has 678 Heatran registrations, 128 declaratively pairing Flash Fire with Heatranite; that is context for relevance, not 128 actual observed activations.

The isolated **7aa-only** `flashfire_adapter.cjs` wraps the historical public reducer and original position builder. It tracks an exact public Fire Boost start in the same normalized entry, survives the verified same-base Mega, clears on switch/drag/replace/faint/end/identity change, removes unproven generic keys, and uses a privately verified marker to hydrate the native ongoing volatile irrespective of current Water Compaction. It validates actual loaded simulator module Git root (cached per module) as well as owner metadata; the wrong old/mixed pin is rejected. No raw/hidden ability alone initiates boost. In-memory marker identity is intentional: a claimed/cloned marker is not public proof. The next engine's shallow ledger copy preserves it; it must use wrapper `normalize,reduce,createPosition` rather than historical imports.

Actual native 7aa adapter tests: **6/6 passed**. Both seats, exact known-state noncritical low/high Flamethrower: base **102–121**, Mega **127–150**, corrected snapshot equals native. Actual switch out and reentry remove status (Mega high 100), fresh public hit renews proof, explicit end/forged key do not activate. Different actual hidden abilities with identical public prefix produce same ledger, and mixed native pin fails closed. The adapter is a new research file only; old stable code and reports are unchanged.

## Historical work and boundaries

Old Commander-target mechanics and associated labels/rollouts are known to need fresh corrected-pin validation; the separate migration audit quantifies the affected targets. Do not compare old and new results as if same native rules where Commander is involved. Other named patch facts above already match the old M-D native implementation, so they are not evidence that every historical native simulation is wrong. In particular a full native battle handles carried Flash Fire correctly; **snapshot-based** completed replay/forecast analyses after public activation + ability/form change could understate Fire damage before the adapter. No number of affected past recommendations/wins is established; rerun those specific positions. Older M-C Wish/Strength Sap logic must use actual move request PP, not base metadata. Trainer/scorer code may introduce independent reconstruction or policy mistakes even when native legality passes.

## Reproduction

Local source names audit (only public HTML, no downloads during battle):

```sh
python research/md_rule_audit/fetch_official.py out/official-MD.json
node research/md_rule_audit/audit.cjs out/official-MD.json OLD_COMPILED_ROOT CORRECTED_COMPILED_ROOT out/rebuilt-rules.json
node --test research/md_rule_audit/audit-results.test.cjs
```

Compare `out/rebuilt-rules.json` with committed `results.json` (the source hashes and pinned roots must match); do not silently accept an updated page or alternate pin as the same audit. Node dependencies must be available as in the existing built native simulator.

Projection control (old native) and corrected next-only tests:

```sh
node research/md_rule_audit/flashfire_projection.cjs out/rebuilt-projection.json
node --test research/md_rule_audit/flashfire_adapter.test.cjs
```

In the separate next research checkout the adapter test uses the dedicated loader `research/native_migration/runtime.cjs` and exact compiled `out/engine/md-next/upstream`. For a different checkout, supply `KIRLIA_NEXT_MIGRATION_RUNTIME` and `KIRLIA_NEXT_NATIVE_DIR` to those verified paths (and matching Node module resolution if required). This is a research-only test path. No website/game interaction occurs in the offline trainer itself.
