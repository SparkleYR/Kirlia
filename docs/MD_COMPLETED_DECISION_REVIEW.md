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
