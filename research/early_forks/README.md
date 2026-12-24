# Prospective early-fork development instrument

Read PROTOCOL.md before interpreting RESULTS.md. All native mechanics,
source catalogue and current released analytic forecast code remain
unchanged. This is local offline practice research, never active game
assistance. The actual game engine and future native seeds are available
only to the evaluator.

Use the pinned native M-D runtime and the exact catalogue and registered-six
file specified in dev-lock.sha256. The parent source tree is 4199980 plus
the frozen meta engine c4fefd3; catalogue data comes from 01a72e1.

    sha256sum -c research/early_forks/dev-lock.sha256
    node --test research/early_forks/controls.test.cjs
    node research/early_forks/match.cjs grid
    taskset -c 3 node research/early_forks/match.cjs shard 0 4 NEW_DIR
    taskset -c 0 node research/early_forks/match.cjs shard 1 4 NEW_DIR
    taskset -c 1 node research/early_forks/match.cjs shard 2 4 NEW_DIR
    taskset -c 2 node research/early_forks/match.cjs shard 3 4 NEW_DIR
    python research/early_forks/report.py NEW_DIR

Actual first attempt for cell zero was executed with the same frozen
match.cjs play() using its demo 0 entry and reserved marker, then stored
as 000.json; shard zero continued cells 4,8,... using the unchanged exported
play() function. No repeat of cell zero. All other cells use exclusive
first-attempt markers in the shard CLI. No branch or roster replacement.

Raw full rows in dev-evidence.json.gz can be unpacked into individual
JSON records and each independently replayed through the pinned native
verifier (node research/early_forks/match.cjs verify CELL.json). This
full evidence contains only local synthetic builds/registered public
sets and native-generated transcripts/commands. Do not transfer its
evaluator-only actual variant labels into the public selection interface.
