# Reviewing a completed M-D recording

On Windows, drag one or more closed battle journal files (`.jsonl.gz`) onto **Review completed battles.cmd** in the project folder. Use the normal Kirlia Python environment and the M-D catalog. This launcher does not connect to a device, run a battle, require the neural weights, or alter the journal. Stack traces and partial matches are not substitutes for a completed result.

The launcher assumes you chose **real species names in the game**. This setting applies ONLY to this postgame review. For an old recording with nicknames, omit `--species-names` and use `--battle-review`:

```powershell
$env:PYTHONPATH = "src/python"
python -m tools.review_completed_game --database out/champions-md.db --battle-review "C:\path to\finished.jsonl.gz"
```

With real names, the reviewer reads the correct HUD side and slot and requires agreement across distinct captures. Duplicate crops do not count twice. A single slash in place of a lowercase L must be supported by **an exact spelling on a different capture plus an independently classified portrait**. Conflicting roster names, form evidence or slot assignments are left unresolved. A visible name is not proof that the Pokémon is targetable; a missing name is not proof of a faint.

## Interpreting the output

- `matching_result_screen` compares the recorded result screen to the journal footer. A match is evidence that recording reached the result, not proof of app uptime before or after it.
- `availability_counts` counts Fight-or-Switch turns with a direct recommendation, only a reference, or neither in that menu. A recorded search with no advice is not automatically a timeout, a missed OCR name, or a crash. `unreadable_slot_warning` reports only warnings actually recorded.
- `first_displayed_search` describes what the first direct result contained. A deadline legal shortlist can be available even though it has no completed rollout. A scored search arriving later does not retroactively upgrade that result. Missing telemetry stays unknown.
- In species-name mode, `opponent_move_reconciliation` compares corroborated earlier move executions with the active opponent's archived move list at the first decision menu. It reports the original list separately from the reconstructed public executions. Narrow damage to the side label or “used” separator is tolerated only when two distinct captures provide an exact actor and move, and together establish both the side and verb. A prediction is not an execution; a called move need not occupy a moveslot. Listed-reply counts cover the first displayed result only, not every possible reply or all internal simulator calls.
- `preservation_audit` identifies cases where the chosen line already modeled a potentially lethal incoming hit, but the search logged zero dedicated preservation candidates. It distinguishes lower-scored Protect pairs from defensive finalists; neither count proves a defensive line wins.
- `commander_spreads` names the exposed opponent and the unreachable partner when the archived Commander link, active slots, and move class agree. Hyper Voice can be legal while Tatsugiri is inside Dondozo; an automatic spread label is not evidence of two opponents taking damage. The pinned simulator's observed damage is not independent cartridge verification.
- `commander_stage_reconstruction` fixes a specific error where a second reading of the activation animation incremented multiple stats again. Corrections require before/after stage snapshots, multiple independent banner captures, an unchanged link and no unexplained stat transition. Confirmed subsequent Order Up is separate. The correction is limited to the next decision turn.
- `item_reconstructions` distinguishes the active victim of Knock Off from a same-species bench occupant on the opposite roster. It requires the observed move and corroborated item-loss text. It does not reveal the benched Pokémon's held item.
- The review describes recorded decisions and reconstructed state, **not revised recommendations or evidence of better win rates**. Changes are confined to postgame analysis. Do not use a phone/device advisor during ranked or tournament play where assistance is prohibited.

### Reproduce the synthetic controls

```powershell
$env:PYTHONPATH = "src/python"
python -m unittest discover -s tests/python -p "test_completed*.py"
node --test tests/js/completed-commander-spread.test.cjs
```

The published fixtures are synthetic. No personal recordings or model weights are required by these tests.

### Why did the recorded planner choose that?

The same launcher now includes `strategy_evidence` in its local JSON. It explains the **first displayed Fight-or-Switch recommendation**, not all revisions, player inputs, or an independently solved best move.

- A **tactical adjustment reversal** means that among the recorded finalists, another action wins *arithmetically* if just the logged tactical adjustments are removed. The reviewer checks that all component sums reproduce the logged scores, the displayed actions match the top row, and the ranks are consistent. It does not pretend this is a new search or a win-rate ablation.
- **Actor preference** compares recorded neural weights of those same finalists, when the actor was active. A search-selected Protect can have almost no actor support. Neither weight nor final score is a calibrated probability of winning.
- **Protect** separates the previous recorded use, previous confirmed success, and tracked chain. A repeated recommendation does not establish that a command was executed, succeeded or was irrational. Consider genuine progress such as a partner attacking, residual damage, or a field effect expiring.
- **Mega-turn overlay zeros** identify pre-transformation zero-damage cells for the relevant recorded action. They do not prove a transformed move would fail, hit, or KO. Opponents can switch before the move.
- **Commander identity conflicts** flag a positively linked and visibly active Tatsugiri also described as a reserve in the same analysis. This is a contradiction in the recorded assumptions, not proof that a specific extra Pokémon was simulated.

These checks run only in the closed-journal reviewer. They do not change move choice, search, phone capture, model weights or tournament defaults.

`state_contract_warnings` checks a few narrow inconsistencies without rewriting the battle:

- The same Toxic Debris activation first appears as “oxic spikes” and adds a new ordinary Spikes layer, then a distinct clean capture adds Toxic Spikes within two seconds. Both the ability banner and the before/after states are required.
- A known, unambiguous White Herb holder had lowered stats, spent the item, and showed a corroborated restoration message, but the same negative stages were still recorded *during the restoration animation*. This is not a blanket reset of all stages at the next turn.
- A confirmed Mega Stone holder set Aurora Veil. The journal nevertheless kept a possible duration longer than five turns. The item, form, setter, and effect start must agree. This check does not guess a garbled expiry message or assume every screen has a five-turn duration.
- When an existing postgame guard repair has a corroborated success, identify which next-turn record lacked it. A last move of Protect without a success banner is NOT evidence that the guard succeeded. For ambiguous text, only the recorded facts appear in `strategy_evidence`.

### Consecutive guards: offline state, not a blanket Protect penalty

The closed reviewer requires a preceding exact guard use and two separate
success captures naming the active species and side. It tolerates a partial
redraw of the same move and a narrowly split English “itself”; it does not
fuzzy-match Pokémon names or infer success from a recommendation or a failed
attempt. A gap or observed withdrawal invalidates continuity. The recorded
decision is preserved, separate from the reconstructed ledger.

In standalone simulated practice, the spectator protocol supplies exact
activation events instead of OCR. On regular Kirlia's pinned M-D simulator,
successful Wide Guard and Quick Guard also **build** the personal stall counter
but do not themselves roll against it. Called guards build the counter without
proving a permanent moveslot. Both seats' counterfactual roots retain the
native one-turn remaining duration. A failed roll, switching out, or a turn
without a successful guard clears the counter. Repeated Protect is still legal,
and can be the winning play when a partner or residual damage supplies progress.
These are mechanics fixes, not evidence of a higher win rate or a different
outcome in a recorded game.

Reproduce (with the regular pinned simulator installed):

```
python -m unittest discover -s tests/python -p test_completed_replay_state.py
node --test tests/js/offline-guard-history.test.cjs tests/js/practice-native-mechanics.test.cjs tests/js/practice-progress.test.cjs
```
