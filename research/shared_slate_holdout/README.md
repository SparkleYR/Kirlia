# Sealed M-D public-student benchmark (offline)

This optional experiment deliberately leaves the shipped Kirlia policy unchanged. Read [PROTOCOL](PROTOCOL.md) and the signed-by-digest [panel](panel.json). It fixes team preview and replacement policy. It tests tactical decisions, not coaching people, team construction, or best-of-three play.

## Run one local synthetic practice game and verify
From repo root with the pinned M-D simulator installed and frozen student checkpoint available:
```sh
node research/shared_slate_holdout/match.cjs demo --model research/shared_student_v2/weights/student.json --save my-v2-practice.json
node research/shared_slate_holdout/match.cjs verify my-v2-practice.json
```
The filename must not already exist. No recorded or active battle data is used, and the matchup is an explicitly synthetic fixture rather than a held tournament registration. Omit `--model` to run the frozen actor. If calibration rejects the student, the default student command keeps the actor's choice. `--diagnostic` is an explicit optional experiment in synthetic practice to run the predeclared rejected model, not an upgrade.

## Reproduce the sealed cells
The [panel](panel.json) is self-contained; no source web calls are necessary to run games. Python 3 and Node with the pinned M-D native simulator from Kirlia are required. Run from repo root. Below are POSIX examples; `taskset` is for the timing-controlled experiment rather than required for the practice demo. Use only cores assigned to your machine. All games are offline, no user traces or human opponents.

```sh
HERE=research/shared_slate_holdout
MODEL=research/shared_student_v2/weights/student.json
mkdir -p out/held-slate
node "$HERE/seal.cjs" "$MODEL" out/held-slate/seal.json
node "$HERE/invariance.cjs" "$MODEL"
taskset -c 6 node "$HERE/match.cjs" shard "$MODEL" out/held-slate/seal.json 0 3 out/held-slate/games &
taskset -c 7 node "$HERE/match.cjs" shard "$MODEL" out/held-slate/seal.json 1 3 out/held-slate/games &
taskset -c 8 node "$HERE/match.cjs" shard "$MODEL" out/held-slate/seal.json 2 3 out/held-slate/games &
wait
node "$HERE/audit.cjs" "$HERE/panel.json" "$MODEL" out/held-slate/seal.json out/held-slate/games
python "$HERE/report.py" out/held-slate/games "$HERE/panel.json" out/held-slate/seal.json out/held-slate/summary.json
```
An attempted cell cannot be overwritten: each request first creates an exclusive marker. Use a separate new directory for replications. Mark an incomplete campaign incomplete; do not replace failed first attempts. The independent no-menu verifier recreates each native battle from seed, registrations, and submitted public commands alone. The second audit also verifies legal menus and trained public scores. Expect timing variance across hosts. Replay the published verified ledger for exact release results.

## Tournament source provenance
Selection is independent of scores. Public complete registrations and rankings came directly from organizer standings; source URLs (including details and standings digests) accompany each registration. Unknown stat points use the documented simple imputation method and are not players' actual spreads. Older events sometimes have stale site M-C metadata; explicit event-specific M-D rules plus engine-legal complete registrations were required. Event ID, known past same-player/near-six checks, and every possible chosen four were filtered. Coverage does not imply that individual builds and tournament series are entirely novel. Registration pool construction is defined at the original base tree 6479e1f11a8572d0f7c10f81ee33adc4cf8eb2ea because later published reports may mention the formerly sealed tournaments. Archive your HTML and standings snapshots for regenerating the panel against the corresponding source digests; the completed index is time-dependent.

To regenerate candidate sampling using cached source snapshots: `python research/shared_slate_holdout/sources.py RAW index`, `node research/shared_slate_holdout/panel.cjs frame RAW > frame.json`, `python research/shared_slate_holdout/sources.py RAW details frame.json`, `node research/shared_slate_holdout/panel.cjs build RAW research/shared_slate_v2/manifest.json panel-new.json`. The study's released panel can be used directly when the index changes. The distribution is not a random sample of all competitive players, ladder games or tournament matches.
