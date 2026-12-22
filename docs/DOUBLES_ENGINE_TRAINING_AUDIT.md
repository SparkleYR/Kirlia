# Doubles engine implementation audit and refit

December 3, 2026 · Pokémon Champions M-D, patch 1.3.0 · offline engine 0.2.0

On 48 later public Showdown games, the refitted linear model placed the observed move in its top three on 65.2% of identifiable executions. The archived 0.1.1 model reached 54.9% on exactly the same executions. A separately fitted outcome model also passed its development gate. Team strength, submitted command quality and win rate remain unmeasured. [Held-out scorecard](../out/engine/md/audit-v2/validated/held-out-scorecard.json) · [Model manifest](../out/engine/md/audit-v2/validated/models/manifest.json) · [Coverage ledger](../out/engine/md/audit-v2/validated/models/coverage-ledger.json.gz)

## What the implementation audit changed

| Finding | Change and consequence |
|---|---|
| The original source-visibility count included only the last partition. | Count all source records before filtering. The original pilot contained 103 uploads with unknown sheet visibility and nine marked open. The audit contains 292 and 12 respectively. |
| Preview recommendations applied training frequencies even when the learned prior had failed to earn promotion. | The runtime now checks the development decision. The scorecard still evaluates both alternatives. The type-and-role heuristic remains active. |
| The 0.1.1 report highlighted the outcome challenger's 0.196 Brier score. Its archived bundle selected the 50% baseline. | Corrected the historical report and compared the actual selected predictors. The refit gives each game equal weight in outcome selection and calibration, consistent with its held-out Brier metric. |
| Opening turn, low HP and opponent count each added the same offset to every candidate in the original linear softmax. | Tested interactions that can change move rankings. The challenger also estimates its training frequency offsets from other games in five deterministic folds. A numerical regression checks the vectorized gradient against the reference implementation. |
| A missing request could emit a verified wait. Opponent modeling could generate attacks during a replacement or pivot request. | Missing requests expose an exclusion, explicit waits retain their command, and the opponent's unobserved response stays unresolved outside the turn phase. |
| Set matching depended on submitted move order, incomplete event sheets could interrupt processing, and a hypothesis cap could retain weaker joint scenarios. | Match equipped moves as sets, handle incomplete sheets, and rank feasible joint hypotheses before truncation. Residual probability remains an engineering allowance. |

## Held-out comparison

The time windows were set before collecting 192 additional uploads. The 112 historical pilot uploads were eligible only for training. The accepted partitions contained 151 training, 47 development, 46 calibration and 48 test games. The later test window ran from 14:00 to 16:00 UTC on December 3. Twelve explicitly open-sheet games were excluded. Nine players and six complete team compositions occurred in both training and test. Groups and bootstrap intervals are by game. The sample has no independent custodian or adjudicated tournament series. [Experiment configuration](../tests/fixtures/engine/audit-config.json) · [Split manifest](../out/engine/md/audit-v2/validated/corpus/manifest.json)

| Endpoint | Archived selected model | Refit selected model | Evidence |
|---|---:|---:|---|
| Executed-move log loss, lower is better | 2.6785 | 2.2936 | Paired improvement 0.3849 nats, game-cluster 95% interval 0.2793–0.4996. The refit also beat its newly trained species-count comparator by 0.1080 nats, interval 0.0810–0.1366. |
| Executed-move top three | 54.9% | 65.2% | 904 identifiable executions across 1,207 occupied-slot opportunities. |
| Executed-move top one | 28.1% | 27.7% | First-choice agreement declined by 0.4 percentage points. |
| Damaging / status move top three | 54.2% / 56.7% | 68.3% / 57.1% | 650 damaging and 254 status moves. Most of the gain came from damaging moves. |
| Observed-outcome Brier, lower is better | 0.2500 | 0.1922 | 632 perspective-turns, 48 equally weighted games. Paired improvement 0.0578, interval 0.0216–0.0888. Early-turn Brier was 0.2461. |

The comparison combines additional training games, refitting and recalibration. It estimates the improvement of the delivered model as a whole. It cannot assign the gain to one change.

## Selection, saturation and evidence gaps

- **The contextual execution challenger stayed experimental.** It improved development log loss from 2.2601 to 2.2402, paired interval 0.0095–0.0305 nats. Overall top-three accuracy rose from 64.48% to 65.36%, while status-move top-three fell from 66.31% to 64.16%. The 2.15-point decline crossed the two-point guard. Hierarchical counts also failed their promotion test.
- **The preview prior stayed disabled.** Development lead top-three gained 1.33 points with an interval of −2.70 to +5.63. On 74 held-out previews, lead top-three agreement was 25.7% for the retained heuristic and 24.3% for the prior. These are player-choice agreement metrics.
- **No capability reached the saturation criterion.** At 38, 76 and 151 training games, the selected linear architecture's development log loss was 2.4592, 2.3022 and 2.2601. The failed challenger and the remaining learning-curve improvement support different conclusions.
- **Command and catalog validation remains bounded.** The [original E0–E9 ticket record](DOUBLES_ENGINE_OFFLINE.md) gives the registration, mechanics and fixture denominators. The corrected team, preview and turn commands load the refitted bundle. The item-reveal advice fixture enumerates 78 verified commands and returns qualified advice. There were 42 unparsed public messages across 22 of the 48 test games.
- **Strategic evidence is still missing.** The public test contains zero labeled submitted pairs, private targets or submitted sets. The advisor uses move-frequency evidence when weighting replies. The linear predictor's gain measures forecasting, and there is no paired expert or played-game measure of recommendation quality. Independent event blocks, consented request/choice traces and blinded expert comparisons would address distinct gaps.

## Reproduce from frozen inputs

For inference, extract the [portable engine](../out/engine/md/audit-v2/validated/kirlia-doubles-offline.zip). It includes the runtime, trained models, catalog, coverage ledger, scorecard and three example inputs. From the extracted directory, run:

```powershell
$env:PYTHONPATH = 'runtime'
python -m kirlia.engine advise --models models --position fixtures/turn-item.json
python -m kirlia.engine team --models models --field fixtures/field.json
python -m kirlia.engine preview --models models --position fixtures/preview.json
```

All three commands ran from a temporary extraction with network connections, DNS and site packages disabled. The portfolio returned five teams, preview returned a recommendation and alternatives, and turn advice returned a qualified recommendation.

Run from the repository root with Python and NumPy. Training uses vectorized CPU operations. The trained bundle supports standard-library inference. The following command reads the locally cached canonical inputs and writes a fresh audit directory.

```powershell
$env:OPENBLAS_NUM_THREADS = '2'
python tools/audit_engine_training.py --archive out/engine/md/release-0.1.1 --fresh out/engine/md/audit-v2/cache/replays.json --out out/engine/md/audit-v2/reproduction
$env:PYTHONPATH = 'src/python'
python -m kirlia.engine advise --models out/engine/md/audit-v2/reproduction/models --position tests/fixtures/engine/turn-item.json
python -m unittest discover -s tests/python -q
```

Two fits produced model ID `e00e55cd0209c76d26ad1ef267d872f018de4468ccc711c42a5fa9a2dcd11fc1`. The scorecard records the source and configuration hashes. The full Python suite ran 205 tests with one skip.
