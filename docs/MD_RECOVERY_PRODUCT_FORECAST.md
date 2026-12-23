# Recovery offline public-projection attribution control (M-D)

This is a **forecast-only** repeat of the 72-opening sealed control in
[MD_RECOVERY_ENDGAME.md](MD_RECOVERY_ENDGAME.md), replacing its older
`buildView/effective` projection with the actual recovery product's
`recovery_projection.buildSample` and `correctForecast`. It is not a fresh
independent roster sample, does not run the complete actor/search/controller,
and measures neither win rates nor device latency.

Identical 18 public-registration rosters, both seats, two fixed opposing
brings, own bring 3614 and seed 47801 were used; the 72 deterministic native
truth rows exactly match the earlier audit. Assumed reconstructed spreads,
native local commands, and private opposing state are simulator ground truth
only, read AFTER forecast and correction. A known public event is distinguished
from an item or ability inferred by the forecast. The frozen M-D model identity
and manifest are checked using the existing pinned fixture.

## Results

All 72 forecasts and corrections arrived within 3 seconds; no unsupported
opening. Projection + forecast + correction median 24.7ms, p95 92.4ms on the
shared host; one separate warmup 1870.9ms. This is a standalone forecast-only
deadline, not the residual time after product actor preparation. Timing is
not a controlled paired efficiency comparison with the older trial.

| Measure (native simulated truth denominator) | Prior cheap | Product cheap | Prior 3 worlds | Product raw 3 | Product corrected 3 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Strict action-Speed pair sign covered /280 | 250 | 250 | 278 | 278 | 278 |
| All strict signs in one world /72 | 50 | 50 | 54 | 54 | 54 |
| Equal-priority interacting strict signs /88 | 84 | 84 | 86 | 86 | 86 |
| Both comparator moves actually executed, correct order /30 | 15 | 16 | 15 | 15 | 15 |
| Complete comparator command maps legally /72 | 43 | 43 | 52 | 52 | 52 |
| Revealed ability covered /32 | 30 | 32 | 32 | 32 | 32 |
| Impossible native-ability hypotheses (world count) | 2 | 0 | 0 | 0 | 0 |

Product first-world coverage is 216/280 strict signs, 16/72 simultaneous
strict signs, 69/88 interacting signs and 11/30 executed orders. This confirms
that a single central forecast is materially less representative than all
three hypotheses. But 278/280 raw Speed-sign coverage is NOT 278/280 actual
action-order accuracy: native priority, transformations, reactive actions,
legal command availability, target validity, and faint-before-action matter.

The older impossible Drought Alolan Ninetales in two mirrored openings is
absent in the product cheap projection; all 32 publicly revealed abilities
are ledger-attributed, versus 14/32 directly attributed before. All 216 raw
and corrected forecast worlds instantiate natively. Native comparison records
differ in 12/216 raw/corrected worlds: all three worlds in each of four
Commander openings. Raw adapter worlds leave Tatsugiri independently active;
correction preserves the public Commander interaction, so the actionable
opponent native state correctly contains only Dondozo. Its modeled Speed is
110/174/110 versus actual assumed 174; cheap projection 174. This does not
change aggregate pair coverage because comparator pairs were already defined
over true native actionable Pokémon only.

Remaining misses are exactly the same two mirrored `recovery-top-1` bring
3456 openings. True assumed Choice Scarf Basculegion Speed 214 outruns our
Sneasler. Product cheap assumes Scarf Speed 195 (correct relative direction);
three worlds model Scarf 160, Focus Sash 130, Choice Band 98, all too slow.
Scarf-item coverage is 2/2, but exact Scarf-speed coverage 0/2. This is a
hidden item **plus spread** representation limit, not a proof of any real
opponent's item and not a reason to claim all uncertainty is solved. This repeat
does not warrant adding a fourth world, changing the actor, or promoting a
new search evaluator without paired game evidence under the complete budget.

## Reproduce

From repo root, with existing pinned M-D simulator, catalog, Python
dependencies and verified private model archive already prepared:

```sh
node tools/recovery_strategy_product_forecast.cjs out/private-bundle/models out/champions-md.db tests/fixtures/competitive/md-recovery-panel-v1.json.gz > docs/evidence/recovery-strategy-product-forecast.jsonl
python tools/recovery_strategy_product_forecast_report.py docs/evidence/recovery-strategy-product-forecast.jsonl
```

The report verifies exact source, projection source and panel hashes,
completeness, unique cells and timeliness. Evidence contains sanitized public
assumed native state, model world comparisons and input digests only, not
weights or private device records. Archived evidence SHA-256:
`ac79f3523e3e4baa7c248a2200e1b98e318308f57c4635d1253dde623c60e688`.
