# Native terminal action-racing challenger (isolated research)

This experiment follows the non-promotion of a previous learned public
student. It keeps the same frozen actor as a fast incumbent, then optionally
compares actual terminal outcomes of the same legal joint slate across two
source-consistent public-information worlds. It deliberately does not score
unresolved positions using arbitrary short-horizon utility. It has no
external battle integration and is not a replacement for the released
read-only practice forecast.

## Reproduction

Place the separately reviewed catalogue and whole registration evidence from
the meta-data research branch (`01a72e1`) into `research/meta_only/`, and the
public belief core from `a6017c6` into `research/meta_belief/`. The latter core
has SHA256 c29ceaac77af8d86231227ea9fae76f3925fed66a9ab9dea1eb38b8a08787748.
The exact catalogue, registry and frozen code hashes are in
`dev-lock.sha256`. The native runtime must be the pinned MD 1.3.0 revision
`362d3972f02ecc7a1cf69de7d4415e37754202df`.

Linux host, with each process pinned to a separate core:

    sha256sum -c research/terminal_race/dev-lock.sha256
    node --test research/terminal_race/controls.test.cjs
    node research/terminal_race/match.cjs grid
    taskset -c 3 node research/terminal_race/match.cjs shard 0 4 NEW_DIR
    taskset -c 0 node research/terminal_race/match.cjs shard 1 4 NEW_DIR
    taskset -c 1 node research/terminal_race/match.cjs shard 2 4 NEW_DIR
    taskset -c 2 node research/terminal_race/match.cjs shard 3 4 NEW_DIR
    python research/terminal_race/report.py NEW_DIR

Commands above show the actual separate-core allocation. First-attempt
markers are exclusive files; the runner refuses to replace an attempted
game. Deterministic native replay checks each completed game. The stock
public actor and bounded independent comparator share the same board
reconstruction and 3s per-decision clock from before native menu extraction.
Opposing choices are not submitted until both policies return. Opposite
arms alternate order across cells and can execute on different pinned
logical CPUs of the same host. This is a practical development pilot, not
proof of hardware-invariant latency or a statistically powered study.

### Method details and limitations

* Training: 1,112 registrations in events ending by Dec 10. Calibration:
  312 registrations on Dec 11–13. Event-macro unknown support estimates:
  whole registration 0.781, member 0.298. These describe missing exact
  registration support, not the chance of any specific turn response.
  The dev event dates and exact registrations are recorded in panel.json.
* The four-turn terminal budget and fully known bring-four gate intentionally
  restrict eligibility to the first feasible native terminal experiment.
  This excludes most early/midgame positions. Reconstructed speed points
  are stress endpoints; other stats are legal stress allocations, not
  estimates of true opponent SP. Synthetic continuation policies can see
  their own complete sampled world. They are three heuristic styles, not
  trained esports action models or a calibrated behavioral mixture.
* Native snapshot limitations and uncertainty remain: unknown opposing PP,
  protection counters/booleans, sleep and other hidden volatile history,
  unusual ability/item/type changes, uncertain reserve Revival Blessing
  availability, reconstruction limits and hidden builds outside supported
  registries. Therefore even a passing matched grid would only justify a
  new prospectively sealed game-outcome test, not competitive guarantees.
* Actual synthetic turn execution uses full native mechanics and seeded
  paired draws unrelated to the real simulated match's future. Incomplete
  or late grids never supersede the accepted actor.

The native controls include a deliberately decision-sensitive two-world
1v1: 5%-HP Rillaboom on grassy terrain wins with priority Grassy Glide
against faster weakened Froslass, whereas Wood Hammer loses before it
executes. Across all six paired cells, the outcomes are actual +1 vs -1.
A native choose cap too small to finish the complete grid emits no update.
A public-prefix metamorphic control reconstructs a real development match
at the eligible late request and modifies the hidden opposing native stats,
sets' SP and future PRNG; both belief worlds and public own context remain
identical. No private actual sets feed candidate selection.
