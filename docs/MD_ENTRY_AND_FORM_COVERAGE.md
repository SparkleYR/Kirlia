# M-D first-entry response coverage and Mega form lineage (development)

Public pinned catalog and released field priors only. This is a separate
development branch; clock experiment inputs, recorded scores, and source
hashes are untouched. No private phone recording or hidden opponent sheet
was used in these tests.

## First Impression coverage

The public M-D Golisopod registration prior contains 126 registrations,
six with First Impression. In a synthetic recognized first-entry Mega
Golisopod position facing Rillaboom, with Golisopite known and no revealed
moves, 27 distinct compatible registration hypotheses remained; First
Impression occurred first at rank 9 (also ranks 12, 23, 27). All three
original world selections omitted it. This reproduces a coverage cause:
prevalence-ranked sets are truncated to three worlds, not a move legality bug.

The **experimental opt-in** makes the last existing world check for a legal, non-exhausted, unrevealed
Fake Out or First Impression that an evidenced first-entry opponent could
use but that the three compatible M-D registration choices otherwise omit.
When available, it substitutes the highest-ranked compatible registration
containing such a move. It does not create a fourth world, insert the move
into known observations, replace four revealed moves, or force the variant
on later/unknown entry turns. The simulator remains responsible for actual
execution legality, priority blocking, immunities, and damage.

The option is off by default; ordinary production forecasting preserves the
original prevalence-ranked top three for this synthetic Golisopod case.
The exact form-lineage corrections below remain on independently. For
offline practice/replay analysis, explicitly use a public-cutoff JSONL file:

```sh
PYTHONPATH=src/python:. python tools/bench_frozen_bundle.py \
  --database out/champions-md.db --models /path/to/frozen/models \
  --input out/public-positions.jsonl --scenarios-only \
  --experimental-first-entry-coverage
```

Omit the new flag for the original prevalence-only policy, and omit
`--scenarios-only` only for offline retrospective evaluation. Output
records identify whether the option was enabled. The constructor option is
`experimental_first_entry_coverage=True` on MDAdvisor/MDPlanner for
explicit experimental consumers; no default capture/advisor setting is changed.
Do not mix these results with a frozen experiment or promote this option
without independent outcome evidence.

## Exact Mega style identity

The baseSpecies field is a family label. The pinned catalog's activation_from
identifies the actual registered source of each Mega form. Mega Tatsugiri
Stretchy maps to Tatsugiri Stretchy, not generic Tatsugiri; the Droopy and
Curly variants have their own verified lineage. A synthetic public preview
with Stretchy now hydrates its observed Stretchy-Mega and rejects a
contradictory Droopy preview. Production scenario construction previously
risked treating the already-seen Stretchy style as an unseen reserve; the
regression now verifies no such duplicate is generated. Previously revealed
moves on the exact base style persist when creating its Mega observation,
without treating the base ability as known Mega ability.

## Validation boundary

Focused public catalog tests verify the selected set is from compatible
registration data, no observed facts change, later turns and fixed four
moves are unaffected, correct/incorrect style identities, reserve exclusion,
and prior move preservation. No simulator search or physical phone session
was run. This is a coverage and identity correction, not proof of calibrated
reply probabilities, stronger decisions, or hardware reliability. Validate a
new frozen benchmark on fresh development and held-out inputs before
changing adoption conclusions.
