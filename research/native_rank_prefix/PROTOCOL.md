# Exact ranked-prefix native menu performance test

No frozen strategy, meta prior, scenario sampling, candidate ordering,
terminal horizon, confidence gate or stable/UI path is changed. Isolated
native MD 1.3.0 simulation ONLY. Aim: remove exhaustive legal-joint
enumeration during hypothetical continuation when the same highest-ranked
command can be certified directly with native side legality.

Previous policy enumerates native legal joint moves on a discarded clone,
filters direct targets excluding fainted and Commander passenger slots,
and chooses first ranked admissible command (or existing rule fallback).
New experimental function recreates each native slot's generated option
set without Cartesian product, checks ranked commands in order, requires
exact generated strings, identical direct target rule, and native
Side.choose + isChoiceDone on a discarded isolated clone. If no such
command or nonordinary request, calls original exhaustive policy.
No approximation to native legality, no skipped candidate with higher
rank, no optimistic fakeout/Protect/forced-switch bypass. If any tested
selection, error status, RNG state or complete game transcript differs,
reject optimization rather than weaken gate.

Measure prospectively fixed fresh native synthetic positions from the
prior four fit-group mechanics fixtures and previous 4 diverse M-D
core fixtures (timing/mechanics only, not strategic reevaluation).
Eight independent local games, both seats, all three continuation styles
and all native phases. At every native request compare exact slow vs fast
choice or exact error, check no subsequent game/PRNG mutation, then
advance one fixed native policy. Independently select first move and
first T>=3 request for paired full terminal rollouts using fresh fixed
synthetic seed and same continuation styles. Compare full commands/phase,
public-transcript hash/terminal outcome/transition counts; track median
and p95 wall-time same single pinned CPU and alternating order. Include
directed mechanics controls for priority, Protect/Encore, Commander,
Mega timing and forced replacements/Revival native menu exceptions.
No benchmark against active external battles. A speed win is not a
competitive win-rate claim and cannot replace held policy validation.
