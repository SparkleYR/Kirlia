# Can Kirlia's stronger privileged teacher teach a public-only policy?

**Do not deploy the resulting student.** The earlier generous full-information oracle improved actual held simulated wins, but that teacher can see both complete selected fours and a larger compute budget. The goal here was to test whether its judgment survives transferring to the player's genuinely available information. This is a development-only experiment, separate from the frozen actor and the failed ordinary state-value/direct-Q changes. No live/phone path, actor weight or default choice changed.

## Sealed data and masking

Use only the synthetic teacher corpus described by the companion teacher-transfer report. Its fixed manifest SHA-256 is `ffbf864d15c5f25f424fb4c6a87f0e8dd7dd00bce11359791321aefd86965bb5`. It contains 48 group-disjoint registration pairs and 192 selected native ordinary move contexts; train 32 pairs/128 contexts, calibration 8/32, and teacher diagnostic evaluation 8/32. Every admitted alternate hidden world recreates the exact same own move menu, own registration and public spectator prefix by legal deterministic replay, up to the current decision. The teacher's world outcomes train targets only. Opposing full sets, private HP, seed, actual next actions and results are not feature inputs. No tournament panel cells or real user battles reused.

The public encoder accepts only a spectator prefix, own registration/selected four and exact own native request and legal joint commands. It records the native command string *and* semantic identity using actor slot/species, actual move ID in that slot's menu, target slot, switch species, pass and Mega modifier. No unsupported semantic alias silently maps to another action. The fixed 55-column shared ranker describes damage/KO and action execution proxies, priority, danger and speed uncertainty using public reveals, status/boosts/field control, joint targeting, guard/switch/preservation, PP, known own resources, and agreement with the public actor. Approximate damage/priority features aren't substitutes for native mechanics (e.g. some Mega transforms, ability interactions and status conditions have only coarse coverage). The encoder cannot read a Battle or hidden opposing Side. Deterministic tests mutate actual opposing item/build/bench/PP/RNG while the encoded public row remains byte-identical; shuffling the own move menu while changing its move index preserves actual move ID, target and feature identities.

The [locked protocol](../research/distillation_v2/CONTRACT.md) uses teacher-compatible completed evidence in both matched hidden worlds, requiring minimum eight samples plus a sign-consistent robust improvement/deterioration of at least ±.125 and net ±3 paired wins in EACH world. Only the anchor plus these strong comparative labels enter a slate's masked distribution; ties, disagreements, unsupported comparisons and untouched native legal rows are unknown, never trained as negative examples. Softmax temperature .10, confidence from matched sample count and conservative paired-net fraction; 55 learned coefficients with fixed ridge .08 and group balancing. All weights are standalone research, not a rewrite of the actor. Strong-data fit gate >=12 comparable training groups and >=5 positive groups; this was met. Use calibration-only margins .5/1/1.5/2 logits over the actual actor incumbent; require >=4 confirmed positive revisions across >=3 independent groups, >=75% positive among proposed overrides and <=1 unknown. If none qualifies, primary remains the actor and only the predetermined 1.0-margin offline diagnostic can be run.

## The main obstacle: incredibly sparse action support

| | Train | Calibration | Teacher diagnostic evaluation |
|---|---:|---:|---:|
| Independent roster pairs | 32 | 8 | 8 |
| All contexts encoded | 128 | 32 | 32 |
| Contexts with strong comparison mask | 43 | 16 | 18 |
| Independent masked groups | 28 | 7 | 6 |
| Contexts with strong positive alternative | 14 | 6 | 8 |
| Independent groups with strong positive alternative | 14 | 3 | 6 |
| Strong masked action rows, including anchors | 107 | 35 | 47 |
| All native legal joint rows | 12,369 | 3,454 | 3,681 |

No public encoder failure on all 192 corpus positions. Across training contexts with a mask, only 64 strongly comparable alternatives beyond the 43 anchors receive supervision. There were also 65 training contexts with no consistently positive paired evidence, 48 with a hidden-world disagreement/tie, and one without a verified alternate. These are not additional positive examples. Distinguish all teacher-evaluated common candidates from the narrower sign-consistent loss mask.

**Calibration gate failed at every locked threshold.** At .5/1/1.5/2 the student proposed 12/5/2/1 revisions across 32 calibration contexts. All proposed revisions were outside the strong teacher support; zero confirmed beneficial, zero confirmed harmful. At fixed 1.0 on 32 independent diagnostic teacher rows, eight proposed revisions were also unknown; masked teacher top match was only 11/18. Unknown does not mean wrong, but there is no evidence here to justify a public override. The 55-weight fit took .057s CPU; capacity and speed alone cannot fix missing action coverage.

## Actual full games on disjoint registrations

The 1.0-margin diagnostic was sealed in advance on another 12 pairs of generated legal synthetic registrations, excluding every possible four-species selection from all 48 teacher pairs and the three older value/Q studies (8,864 distinct previous possible fours excluded; 360 new four combinations). One fixed fresh seed per group and focus seat, actor baseline vs actor+student, both facing the same frozen public actor and using identical public preview and legal replacement rules. No reconstruction of actual opponent hidden builds or teacher inference occurs in either public controller. Same 3s total decision budget, actor incumbent first and no stale/late student override. All 48 first attempts completed and independently replayed with matching public transcripts.

| Full simulated games | Actor | Actor + diagnostic student |
|---|---:|---:|
| Wins / 24 | 15 (62.50%) | 16 (66.67%) |
| Focus move decisions | 167 | 131 |
| Focus generic actor fallbacks | 3 | 4 |
| Focus decisions > 3s | 0 | 0 |
| Whole focus decision median / p95 | 68.8 / 248.6 ms | 88.1 / 264.7 ms |
| Student attempted / actual revisions | — | 127 / 18 |

Student scoring median/p95 8.0/23.9 ms, no unsupported inputs, no tardy override. Only 12/24 student games had at least one selected revision. Opponent public actor generic fallbacks 3 baseline / 2 student. Game trajectories diverge after changed actions, so different decision counts and latency distributions are descriptive, not a per-state time comparison.

Paired change: two games improved, one worsened and 21 unchanged. **+4.17 percentage points**, equal whole-roster-pair bootstrap 95% descriptive interval **[−8.33,+16.67]** across 12 pairs. This is not convincing evidence of a stronger student, especially because the primary calibration gate already failed. A slight diagnostic win difference cannot retroactively authorize a choice policy. The actual 48 complete games (298 total turns) and replay took roughly 58.4 s wall with three CPU cores, plus the separate teacher-label-generation cost. The ranker cannot solve team preview on this evidence because preview was intentionally held fixed; these are synthetic opponents, not claimed esports wins.


## Reproducibility / next gate

Pinned M-D native simulator revision 362d3972f02ecc7a1cf69de7d4415e37754202df and base project main 4988660a70ea60b416a34816a17a4d69d385ec79; Node v24.24.0, NumPy 2.3.5. Model training and inference use CPU only. Not a performance measurement on the user's RTX3050 or a live-game/phone interface. The public corpus artifact is sufficient for the student reproduction; no teacher hidden-world sheets/trajectory data needed by the encoder. The exact declassified labels, prefix coverage records, and three canonical JSONL splits are archived in [public-corpus.zip](../research/teacher-transfer-v1/public-corpus.zip). Extract to a fresh directory (e.g. `python -m zipfile -e research/teacher-transfer-v1/public-corpus.zip out/teacher-public-corpus`). The accompanying [manifest](../research/teacher-transfer-v1/manifest.json) fixes the synthetic roster groups. The separately archived [held-replay-ledger.zip](../research/distillation_v2/evidence/held-replay-ledger.zip) lets a reader independently reproduce all original decisions and outcomes from accepted commands with the shipped research student weights and `verify.cjs`. No privileged world field is an encoder input. A fresh run checks all 192 explicitly selected public records before fitting and writes a separately generated sealed synthetic holdout:

    python research/distillation_v2/run.py --labels-dir out/teacher-public-corpus --teacher-manifest research/teacher-transfer-v1/manifest.json --output out/v2-public-distill --workers 3
    node --test research/distillation_v2/test.cjs
    python -m unittest discover -s research/distillation_v2 -p test_fit.py

The independent tape audit verified 843 native legal selections and reproduced all 127 attempted student readouts (including all 18 revisions) from the reconstructed public inputs and frozen coefficients, in addition to reproducing the 48 final game transcripts. Four JS controls and one fit control, included through the existing CI discovery wrappers, verify full legal semantics, hidden mutation invariance, exact action masking, deadline/tie/gate retention and specifically that even arbitrarily large feature values on an unlabelled row cannot change fitted weights. Full exploratory data/timing/artifact provenance is archived separately; Git only needs source, small model/report/held manifest and no private traces.

The sensible next step is **active teacher supervision on a shared, PUBLIC candidate slate**, not automatically distilling full-menu winners from the small set of privileged proposals. Preselect the actual public actor anchor plus public defensive/priority/target-switch alternatives and student disagreement queries independent of teacher hidden worlds; evaluate exactly this same slate across multiple consistent world hypotheses and independent continuation seeds. Increase genuinely relevant positive and negative comparison support before adjusting any public policy. More compute or a deeper neural ranker cannot turn untested actions into correct labels. Keep the offline-only training boundary and evaluate actual independent complete-game outcomes at matched decision deadlines before any adoption.
