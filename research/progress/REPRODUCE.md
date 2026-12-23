# Reproducing the first-attempt strategic-progress trial

For a quick audit of the released numbers (Python standard library), from the repository root:

```sh
python tools/progress_holdout_report.py research/progress/first-attempt-matches.json.gz
python research/progress/scheduling.py research/progress/first-attempt-matches.json.gz
```

The full bundle includes the frozen grid, real policy choices, per-decision latency, transcript digests, attempt ledger and source hashes. It is simulator-generated; it contains no player recordings or device information. To reconstruct every battle without starting the policies, install the project's **pinned** M-D native simulator/dependencies as described in the offline arena setup and run:

```sh
node research/progress/verify-campaign.cjs research/progress/first-attempt-matches.json.gz
```

This validates both sides' move choices against the actual request context, recreates deterministic replacement commands, checks the entire public transcript digest and terminal outcome, and counts whether the actual opponent had a swallowed Tatsugiri/snow during a decision. These are not counts inferred from team labels.

For exact measured executable bytes on a clean checkout, start with Git revision `92ef994adc284862e530932908b4ed2f3111ef71` (baseline tree `82e2596015757d6c5013db43f080cb2859edf800`) and apply the tracked `research/progress/measured-runtime.patch.gz` provided in the result release to that checkout, for example:

```sh
gunzip -c /path/to/release/research/progress/measured-runtime.patch.gz | git apply --binary -
# Copy tools/progress_holdout_report.py and research/progress/published-overlap.json
# from the result release for reporting in this separate checkout.
python tools/progress_holdout_report.py /path/to/release/research/progress/first-attempt-matches.json.gz --verify-runtime-sources
```

`--verify-runtime-sources` checks **all** decision code, simulator wrappers, Python source/resources, lockfile, trial harness and frozen tournament sets. Its sole allowed substitution is the named roster-generation script's exact release hash: the release replaces three private diagnostic roster strings with equivalent five-species filter signatures. The sanitizer reproduced byte-identical registered teams, complete metadata and reserve. This script is never imported by the game/worker during match decisions. A fresh run of the sanitized source records that exact hash; `--strict-sources` can then be used without substitution.

For a fresh comparable Linux run, recreate the measured M-D dependency snapshot, pin Node and use an otherwise idle machine with CPU IDs 0–3 available. The whole match and reference use the same CPU, native requests and no network. Select a **new** output folder under out; existing shard files cannot be overwritten. Don't restart individual failures or replace seeds. Throughput and timeouts depend on the machine and load.

```sh
mkdir -p out/progress-replica
for i in 0 1 2 3; do
  taskset -c "$i" python3 tools/progress_holdout_trial.py out/progress-replica "$i" > "out/progress-replica/$i.log" 2>&1 &
done
wait
python3 tools/progress_holdout_report.py out/progress-replica --strict-sources
```

No shell commands are needed for ordinary play; these are research-only checks. None of these tools accept in-progress phone battles. This experiment fixes bring orders and native replacement rules. It does not validate Kirlia team preview, human input/recognition or a device's end-to-end timing.

Measured environment: Linux x86_64, Node v24.24.0, pinned native revision `362d3972f02ecc7a1cf69de7d4415e37754202df`. SHA-256 of compressed patch: `295d94576254279fc38ee2e7ec8cfaab5ade1ab35eb5eae9f1fc75db8e38b54e`. The patch was successfully applied to a fresh worktree at the published baseline's identical tree; the restored checker reproduced byte-identical summary JSON from the published command bundle.
