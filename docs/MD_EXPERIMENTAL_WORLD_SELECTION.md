# Optional risk-diverse registration world (offline development)

This is a separate forecast worker for the offline four-cell strategy trial.
The reference path is unchanged. It wraps the exact frozen bundle adapter,
keeps the public observation boundary, and performs a bounded post-construction
substitution before the unchanged shared simulator budget. It is not a
calibrated opponent distribution, live feature, or default planner policy.

```sh
PYTHONPATH=src/python:. python tools/bench_risk_worlds.py \
  --database out/champions-md.db --models /path/to/frozen/models \
  --input out/development-public-cutoffs.jsonl --scenarios-only
```

The persistent stdin protocol (`--input -`) is identical to the reference
adapter with one extra `risk_world_selection` field and timing subfield.
No full planner ranking or live-device integration is provided by this tool.

## Frozen selection rule

- Work only when exactly three forecast worlds contain the same opponent
  active identities. Otherwise keep the complete original request.
- Keep the first two worlds and the last world's own team, ledger, and reserves
  unchanged. Inspect at most 32 highest-ranked actual correlated compatible
  M-D registration signatures per active foe. A single alternative may
  substitute for one final-world active member; no fourth world.
- Honor known item, ability (registered vs Mega), moves, nature and points;
  explicit Mega identity requires its actual activation stone. Skip unknown
  consumed item identity. Exclude duplicates of other inferred or known
  opponent items, preserve PP and relative move weights, and use legal moves.
- An otherwise absent Scarf hypothesis requires a strict modelled speed-order
  flip against at least one own active species, compared both to the same
  candidate without Scarf and to all original sampled speeds. Reuse an
  existing speed sample rather than invent points. Apply observed speed
  boosts, paralysis and Tailwind; exclude dynamic speed abilities. Trick Room
  reverses speed order but does not remove a strict ordering difference.
- A coverage alternative must contain an omitted damaging priority-zero
  super-effective move of base power >=60, whose approximate ordinary
  damage scale reaches at least 65% of a known current target HP. Common
  ability immunities are excluded. This proxy ignores some effects and is a
  candidate-screening quantity only, not an actual damage range, calibrated
  risk, or selection based on future execution.
- Select the largest bounded qualifying proxy, then the higher registration
  rank, then active slot. Final simulator outcome and legal mapping, including
  held items, weather and Protect, remain the authoritative evaluation.
  Relative weights originally produced by the exact public model remain
  unchanged; a set hypothesis does not establish the move/item was observed.

Development tests use synthetic Gardevoir/Garchomp order changes and
Garchomp/Primarina coverage, no held-out games or trained model weights.
The frozen factorial contract (reference, worlds-only, preview-only, both)
must apply identical clocks, choose limit, seeds and fallback rules, count
missed deadlines, and compare actual complete-game outcomes. This targeted
prior plausibility and unit validation alone do not establish a win-rate
improvement or justify changing production defaults.
