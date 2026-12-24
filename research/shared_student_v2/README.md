# Kirlia v2 • offline shared-action student

An isolated M-D trainer experiment. Nothing here replaces the stable actor or the main simulator. The player sees its registration and resources, its legal move request and the spectator history, not the opponent's hidden items/sets or future actions. Unlike v1, it can propose **only** commands on the exact public shortlist the multi-world teacher was asked to evaluate.

**On Windows, double-click `Watch Kirlia v2 offline.cmd`.** It plays a complete local match without input: the practice six versus one seeded published tournament registration, controlled by simulated public actors. The learner may replace the trainer actor's move only when qualified by calibration, legal and on time. Read the printed mode; an unqualified student stays off by default. Double-click `Replay last Kirlia v2 offline.cmd` to replay the latest completed v2 match from its accepted commands. Double-click **Debrief last Kirlia v2 offline.cmd** to compare the saved actor choice with the standalone experimental student after verifying the complete game. The report names the board, moves, targets and up to three above-margin disagreements. It does not claim the alternative would have won. No phone, external battle, screen share, online opponent, model server or live advice.

From the repository root, after installing Kirlia's pinned M-D simulator:
```sh
node research/shared_student_v2/practice.cjs
node research/shared_student_v2/practice.cjs --replay-last
# Explicit research opt-in: allow experimental uncalibrated overrides if its qualification gate failed.
node research/shared_student_v2/practice.cjs --diagnostic --seed 33252
```
Alternatively pass `--verify <complete-v2-replay.json>`; a replay reproduces the public transcript on the pinned M-D simulator without consulting either actor. Matches are non-overwriting JSON files under `out/v2-offline-practice/`, with mode, accepted actions, actor fallbacks, revisions, deadline decisions and latencies. Practice opponents are simulated and their published sheets can have reconstructed fields. A practice win is not evidence of competitive improvement. The standard M-D install command is `python tools/setup_simulator.py --regulation M-D`. No new dependencies for practice; Python with NumPy is needed only for fitting.

## Rebuild and inspect

The [pre-label protocol](PROTOCOL.md) fixes model, gates, abstentions and diagnostic margin. Train/calibrate use separate generated roster groups; neither sealed tournament results nor private human logs are training inputs. [Shared teacher](../shared_slate_v2) owns the source manifest/corpus. Extract its byte-exact public JSON records into `out/shared-teacher-public`, then run from project root (fresh output names):
```sh
node research/shared_student_v2/prepare.cjs out/shared-teacher-public research/shared_slate_v2/manifest.json out/shared-prepared.json
python research/shared_student_v2/fit.py out/shared-prepared.json out/shared-student-fit
node research/shared_student_v2/verify_fit.cjs out/shared-student-fit/student.json out/shared-student-fit/fit-report.json out/shared-teacher-public
node --test research/shared_student_v2/controls.test.cjs
python -m unittest discover -s research/shared_student_v2 -p test_fit.py
```

The encoder reuses the 55 frozen public descriptors, then adds 24 relative features for tactical and resource consequences. They are public proxies, **not an exact damage calculator**. Examples: preserving a nearly fainted attacker, protecting as hostile Tailwind or screens end, the opportunity cost of Protect beside a fainted partner, and passive plays that let Leftovers recover. Poison and burn are coarse endgame indicators, not simulated residual tick counts. The actual teacher supervision comes from complete native simulations, not these proxy scores. The learner predicts change from the real frozen public actor's default, rather than an absolute board value. Unsupported alternatives are missing data, never losses. Whole-roster bootstrap fits discourage fragile overrides. No live deadlines or human rating are inferred from this software.
