# VGC roadmap — 29 October 2026

The product priority is a **live Pokémon Champions Android match assistant**, from four-of-six preview through move selection. The decision-study UI has been removed. See [implementation status](IMPLEMENTATION_STATUS.md) for what was exercised on a real phone.

## Current architecture

Independent USB sampling → persistent batched OCR / icon recognition → roster-constrained identities and learnset-checked move ownership → observed effect ledger → correlated tournament sets / dated priors / replay baseline → Champions counterfactuals with confirmed bench switches → bounded two-turn comparisons → browser and desktop explanations.

The pinned Showdown Champions simulator supplies live partial-position calculations and research mechanics. Live observations do not reconstruct a complete synchronized battle. Game patch, regulation, source revision, observed facts and uncertain hypotheses remain distinct. See [model details and evaluation](LIVE_MODELS.md).

## Next priorities

1. Expand captured-screen regression coverage across preview, target selection, substitutions, forced replacements, Mega forms, result screens, different phones and nicknames. Record confidence and evaluate false-positive rates rather than relaxing recognizer thresholds blindly.
2. Complete chosen lineup/bench/order, committed choices, status icons, ability/item/charged-move histories and effect durations. The observed ledger, readable PP and major-status/boost/field parser are implemented; missed-event gaps and unsupported screens remain.
3. Evaluate the partial-position adapter against held-out complete states. Confirmed bench switches, correlated set hypotheses and bounded two-turn refinement are implemented. Complete forced-replacement expansion and belief-consistent future decisions, then compare a trained value with the current heuristic.
4. Expand event/series-linked current-format action data. The tournament set model now has a chronological event test with overlapping players/identical teams purged. Set recall improves, while the older-regulation action-transfer candidate is quarantined after a coverage regression. Public ladder uploads remain separate from verified tournament action training. See [sources, metrics and patch history](TOURNAMENT_RESEARCH.md).
5. Evaluate end-to-end recommendations on held-out positions and recorded matches before claiming competitive strength. A larger value/policy model needs reliable observations and measured improvements over documented baselines.

## Foundation already available

* Legacy source audit and immutable source acquisition/verification.
* Pinned simulator build; resolved catalog; format legality and Champions overrides.
* Full Doubles legal-action environment, mechanics tests, finite episodes and perspective boundaries.
* Experimental rollout/matrix and linear learning baselines with reproducibility and source-checked checkpoints.
* Real Android USB capture, local OCR, preview icon matching, live warnings, and the desktop suggestions window.
* Illegal move-ownership rejection, merged-nameplate splitting, two-frame icon confirmation, persistent own imports and a partial observed-effect ledger.
* Current-format measured priors, replay training/evaluation with a deployment gate, and simulator-based conditional damage/speed and paired-action analysis with support/Mega responses.

The old C++ backend can only become active after differential parity tests establish supported mechanics and profiling establishes a need. The old Singles implementation plan and neural modules are historical research references.
