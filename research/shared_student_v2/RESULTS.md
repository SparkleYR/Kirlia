# Shared-slate public student: locked model rejected at calibration

**Result: keep the frozen actor.** Native paired outcomes now cover nearly the entire *inference shortlist*, and the public learner runs quickly, but it failed to identify the demonstrably useful alternatives in its calibration sample. The diagnostic can still be studied in complete independent matches. Neither better label coverage, more tests, nor faster decisions establishes stronger game play.

## Exact samples
The frozen [protocol](PROTOCOL.md) used the same public nomination code in teacher and learner. The 56 synthetic roster groups below are separate: one pair of registrations defines a group; turns are not independent rosters. 218 qualifying contexts were fixed before reading labels. Opponent identities/build variables, future commands and simulator outcomes do **not** enter the student's features. The generator can observe hidden worlds to supply targets only. The eight teacher diagnostic groups and the separate tournament campaign never enter this fit or calibration.

| | Training | Calibration |
|---|---:|---:|
| Roster pairs / public positions |44 / 172|12 / 46|
| All native legal joint actions |17,420|4,352|
| Public shortlist actions (anchor included) |1,029|276|
| Two-world terminal-paired actions |975 (94.8%)|270 (97.8%)|
| Measured nonanchor alternatives |812|225|
| Positions with matched outcomes |163|45|
| Strong positive / negative alternatives |55 / 101|10 / 16|
| Positions / rosters with a strong positive |39 / 27|7 / 6|

Nine training contexts and one calibration context had an encoded slate but no two-world matched evidence. These were not encoded as zero-valued alternatives. Different action/label thresholds are used for fitting and for declaring particularly clear alternatives (at least .125 robust paired gain and +2 paired net outcome points in *each* world in the student diagnostic; the teacher's own stronger confirmation protocol is separate). All measured nonanchor comparisons, including genuine ties or world-dependent values, contribute to the regularized risk-weighted target. This differs from the previous v1's sparse, categorical strong-only objective. The 94.8% is *shortlist* coverage, not all legal alternatives. It says nothing about actions the nominator never proposed.

## Gate results

| Conservative predicted gain margin | Overrides / 46 | Positives | Negatives | Unknown | Worst-world group gain, including retained actor |
|---|---:|---:|---:|---:|---:|
| .025 | 2 | 0 | 0 | 0 | −0.26 pp (screen lower −1.04 pp) |
| .050 | 0 | 0 | 0 | 0 | 0 |
| .075 | 0 | 0 | 0 | 0 | 0 |
| .100 | 0 | 0 | 0 | 0 | 0 |

The two changes at .025 were **measured**, unlike the unsupported changes in v1. Their results fell between the strong thresholds; that does not make them proven mistakes. Across the seven sensitive positions, the best-ranked demonstrably positive alternative was ranked second in three, fourth in two, fifth in one, and sixth in one. **All ten strongly positive comparisons received negative mean predictions (−10.89 to −1.60 estimated win points) even before the bootstrap uncertainty penalty.** Removing the margin or penalty is therefore not a sufficient fix on these examples. Across all 225 measured calibration alternatives, correlation of raw mean prediction with the teacher's robust difference was −.19 (training +.34); mean squared error .02284 against .02064 always predicting zero change. These are descriptive post-lock diagnostics, not independently held whole-game outcomes. Small counts and correlated alternatives preclude strong conclusions about any one input feature or archetype.

The frozen model is a 48-member, 79-descriptor group-bootstrap estimator, not a retraining of Kirlia's neural actor. Plausible next tests are richer **public** relational board representations and training on more outcome-sensitive independent positions, compared with transparent baselines and separately verified policies. Do not tune the shipping threshold on this calibration set or reuse the independent game panel to fit a replacement.

## Verification and practical meaning
Node independently reconstructed all 46 public calibration choices from the raw contexts. The .05 diagnostic produced zero changes there. Student-only on one Linux CPU core: 17.5 ms median / 53.9 ms p95, 201.0 ms maximum; this includes public feature encoding, nomination and scoring, **not** base actor inference or phone/capture latency. The independent game benchmark should report end-to-end latency, fallback events and genuine outcomes separately.

The default standalone launcher honors the failed gate and keeps the stock actor's recommendations. A user can choose `--diagnostic` explicitly for local research. Three no-input launchers support watching, deterministic command replay, and a verified postgame debrief. The debrief reconstructs *only* fully completed synthetic/local simulator matches. Its largest learned feature terms describe a public prediction, not a measured counterfactual victory. Opposing teams in the launcher are simulated published registrations, not human esports opponents. No stable or live code path changed.

Weights SHA-256: `7b3e7d871321648f80ab53e9fb1a5c19977168fd808902fe1da7903f091029c3`; manifest `4cf4ae441120e03437e470658f0137b8d024ba25b52012d89be0d53ae6a929ca`; sorted exact 218 declassified source JSON files with LF separators `e372afd029539779d96bc1597f60f23375e113a2961f0db2ea31cf8e1b4fff93`. Prepared public feature/label data `75b078515a1ad45709fe8b32ee59ee170257c9f275fd9abc3bfa1bda65b781a9`. CPU only, Node 24, NumPy 2.3.5. [Commands](README.md), [locked model](weights/student.json), [fit report](evidence/fit-report.json), [post-lock diagnostics](evidence/diagnosis.json), [independent score reproduction](evidence/verified-calibration-timing.json).
