# Matched Rust raw-command teacher adapter (prototype)

24 Dec 2026. **Offline synthetic teacher/verification only**. No current UI, stable engine, actor weights, previous pinned results or live device integration changed. A subsequent independent reference migration remains required. This adds a versioned adapter to research/simulator_throughput/teacher_adapter/ for the exact newer native 7aa073fb2e466ad984fa24619312f87e42543a46 and exact locally compiled Pikapro bd86e0728a719207e564e6a3e05baf08c35d5f27. The [matched simulator validation](MD_V2_MATCHED_RUST_PARITY.md) establishes useful scope, not full game-engine equivalence. We verify the installed local extension SHA256 3448609bc5aef6d09c92e7c13a2b3f17f0e09a38abd2a54fd1490f5725990982, not the ambiguous package version 0.3.0; wheel build provenance in [survey](MD_V2_SIMULATOR_THROUGHPUT.md).

## Raw menu and public-information contract

- menu.py produces the exact raw command grammar from **one seat's own request only**, including native-valid empty-slot target strings, ally vs foe targets, Mega suffix, both slot commands, forced replacements and Revival Blessing. It does not use Rust's enumerated mask to choose actions or collapse empty targets.
- Declassification boundary (public_view.py) returns only the requested seat's normalized own request (known species/details, HP, move PP/status/target availability, own stats/items/abilities, phase), visible preview species and public spectator events, then raw menu. Top-level SeatView detached per policy invocation. No opponent request, true sheet, future random state, actual pending opponent choice, simulator handle or hidden-state vectors to policy. Both snapshots captured before either command; policy callback independently receives only its own view.
- Controller owns full synthetic construction/verification; this is evaluator privilege, not public inference. Authoritative selected raw string submitted verbatim; the exact approved synthetic team text fingerprints gate Rust use. Unknown complete builds start in matched native JS, not old production. Unsupported request grammar fails closed; native restoration must replay identical prefix and verify both own views/public state. Do not silently expand the whitelist or treat build/family similarity as qualification.

Across saved 96 full games and one successful revival control, **2,770/2,770** declassified normalized policy snapshots matched across native/Rust. All 2,770 archived exhaustive raw menus match from Rust own request alone (including all 6,412 raw strings previously absent from Rust indexed menu) and 97/97 final public prefixes agree. No direct hidden mask access. This is observed-scope coverage, not proof for unseen legal mechanics.

15/15 deterministic controls passed: changing opponent Tyranitar held item and stat allocation without public revelation leaves own preview and initial decision views/choices identical; independent future RNG fork leaves view/choice unchanged; two differing actual hidden pending opponent commands leave other seat unchanged; wrong-seat request/private protocol rejected; policy's detached request mutation cannot alter controller; invalid raw selection rejected before submission. Unapproved exact builds start matched native. Deliberate native prefix restoration reproduced same public own-view and complete terminal transcript.

## Shared policy workload (sealed v1)

Sealed 5083ffb on 24 cases (6 families × two seats × 2 new seeds). Same complete synthetic builds, same independent game seeds, frozen public Python rule coverage policy, both seats; no training or strategic test. Native adapter persistent JS worker vs direct Rust. Both consume own raw grammar and spectator events, not true opponent set; one clone probe per ordinary move phase to measure overhead. Both completed 24/24 first attempts and all **24 identical complete raw command trajectories, public battle events, turn count and winner**, zero fallback. This is not a comparison between capable competing players.

| Same workload | Matched JS worker | Rust direct |
|---|---:|---:|
| Valid raw submissions | 695 | 695 |
| Raw parser checks before actual submit (v1) | native submit validation | 695 |
| Clone probes | 278 | 278 |
| Decision/request phases | 389 | 389 |
| Game wall sum (s) | 5.271 | 0.674 |
| Phase p50 / p95 ms | 9.88 / 25.59 | 1.46 / 2.99 |
| Public policy scoring (s) | .314 | .264 |
| Public view/menu preparation (s) | .332 | .275 |
| Apply/API round trip (s) | 2.668 | .117 |
| Clone probe (s) | 1.171 | .005 |
| Native RPC calls incl start/stats | 693 | 2 (idle stats worker) |
| RPC bytes received | 3,063,392 | 194 |
| Python process peak RSS KiB | 14,336 | 37,260 |
| Native worker final RSS bytes | 268,185,600 | 46,501,888 (unused worker) |

~7.82× controller wall speed in this lightweight policy workload, not raw clone marketing and not full strong search latency. Same actual commands and same policy, synthetic CPU5 only; phase timing includes projection/menu, policy call, clone probe, raw submit/response. Whole-game sum includes per-battle construction but excludes initial interpreter/worker startup (measured RPC separately); process memory figures are separate metrics (Python peak vs Node final, not joint peak or calibrated allocator comparison). No strategic win gain inferred.

V1 fresh-seed paired fork tests: six fixed public ordinary prefixes × two independent roll vectors, **10/12 complete exact shared-policy continuations**, 322 paired view checks incl failed, 248 actual commands on completed paired branches, each matched winner/terminal turn/raw history/public prefix; parent unchanged. One deliberate matched-native restoration passed. Two failures explicitly preserved: group6 (both roll seeds), native declined Primarina Protect which the last-slot own request still listed as legal under opposing Imprison. This is not proven Rust rules divergence. Do not use v1 rejected branches as labels. Original first-attempt evidence sealed in 6744e36 and retained unchanged.

## Protocol v2: legitimate updated own request, not hidden-mask repair

Native [side.ts](https://github.com/smogon/pokemon-showdown/blob/7aa073fb2e466ad984fa24619312f87e42543a46/sim/side.ts#L520-L539) sends Unavailable choice with a new selected seat's request only if update is legitimate. The [Rust submit API](https://github.com/spedr/pikapro-engine/blob/bd86e0728a719207e564e6a3e05baf08c35d5f27/crates/pikapro-py/src/python.rs) similarly updates own request after unavailable choice. Some targetable choices are accepted by parser but become unavailable due hidden opponent Imprison or trap state. The policy must not inspect authoritative hidden masks to learn this prematurely.

retry.py and native_retry_worker.cjs implement a separately versioned actual-submit protocol. For each phase capture both public own views and freeze both chosen raw commands. On actual unavailable rejection, require normal actor-only updated request flag, same public prefix/turn, strictly smaller visible raw menu excluding attempted string, and changes only to own visible move disabled / trap flags (no disabledSource/error detail/private state to policy). Re-evaluate only that actor's detached updated own view at most once per seat; other original raw command remains fixed, including if already accepted. Actual failed attempts count. Invalid choice without legitimate visible restriction, repeated unavailable, unexpected request shape, unsupported grammar, deadline or exhausted call cap: poison/discard branch. No querying actual hidden masks, no silent root relabel.

The first directed Imprison fixture 2842ded attempted Protect on both slots and correctly rejected it before submit because one was already visibly disabled. Separate directed last-slot fixture 1f470f6 used first-slot allowed Tailwind and last-slot Protect. Initial deterministic test reached passing assertions but missing result-report import (519cbcd fixed reporter only; no setup, policy, seed or threshold changed). Its two cases (sealed opponent Protect unobserved vs previously revealed) both passed: legitimately hidden last-slot raw request starts 88 raw options, actual reject updates to 79, both engines same updated view SHA. Retry actor only with allowed Dragon Energy partner; other player keeps original Protect pair. Three actual submissions incl one reject. Separate 2-call cap test records first reject only (used1, reserves other unsubmitted seat and has no retry room), poisoned branch yields no terminal label and parent unchanged. Preserve first-control disposition in directed-diagnostic-status.json.

Two known failed v1 seeds then studied in separate post-lock **diagnostics** 308ba7d, not replacement outcomes. In both, seat1 raw move 4, pass generated actual unavailable response; actor's legitimately updated menu shrank 6→5. Same frozen policy called on updated own request only, no hidden mask; both complete exact histories, terminal turn/winner/public logs and same updated view hashes. Native charged 53 / 45 calls (incl prefix replay); second Rust 40; first forced matched-native fallback restored original prefix, independent roll seed, all rejected/retry attempt history then complete outcome (91 calls charged for mixed Rust and restore), parent unchanged. Do not report 12/12 new held-out success: **10/12 remains the v1 first-attempt result**, plus two diagnostic reproductions with v2.

## Bounded paired teacher contract

RetryController(worker, teams, seed, approved_keys, prefer_rust=False) owns complete synthetic builds. Use matched native first for new corrected worlds. A single SubmissionBudget(max_calls, seconds) belongs to an entire candidate block, started before world/actor/menu construction as required by overall research protocol. Use prepare_with_budget and apply_with_retry. fork(distinct_worker, independent four-word seed, budget) only on clean ordinary simultaneous root, non-nested, before any pending choices. Checks identical declassified views; does not mutate original. Native restores exact original commands then re-seeds at fork; charges every prefix replay attempt including previous legitimate rejection attempts. Rust forks same public root, independent seed, checks budget before and after setup. On clean matched-native fallback, charge restoration attempts and verify every visible view. Unavailable retry consumes one actual call and reserves all still-unsubmitted seats before another attempt. Caller must include additional external preparation/native operations in shared budgets; do not treat this policy budget as permission for unmetered actor/forecast work.

paired_block.terminal_block(root, distinct_workers, root_pairs, roll_seed, budget, policy, focus) accepts distinct own raw alternatives but requires identical opposing root command (fixed before alternatives). Same continuation seed. No relabel of an unavailable selected root: an updated root menu may inform a *new* decision, but the original paired alternative is discarded. Continuations may use legitimate bounded updated-request retry. If any branch is invalid, incomplete, exceeds cap/deadline, or otherwise discarded, return values:null for **whole** block; keep audit ledger without partial payoff. Poison only speculative branch; original root fingerprint unchanged.

Directed paired control 7249f7e: shared 3-call cap exhausted and returns values:null; no terminal payoff escaped. Fixed 480-call/3s block on exact same benchmark root/seed: native first branch completed but second passed deadline (~3009ms, 59 charged incl prefix restore); entire result values:null. Rust both completed values [0,0] (~72ms, 56 calls). No native complete paired value comparison, no win-strength claim. This particular coldish native restoration overhead differs from the earlier raw clone benchmark. Availability/cost measurement only.

## Promotion boundary and reproducibility

All files/evidence synthetic. CPU5 released when done. This prototype may support qualified offline teacher generation only after independent corrected-rules baseline and explicit per-world validation. For new teacher regeneration **start with matched JS 7aa**, exact corrected own public projection and actor; no assumption old actor/action mapping survives rule update. Qualify each new complete-world class and exact raw menu/declassified views/trajectory, verify native parity before unlocking Rust, preserve outside-scope fallback. Unknown/non-public protocol mechanics remain explicit abstention; no arbitrary projected-state hydration or future-RNG leakage. No new learning or release on this result alone.

[Adapter evidence](../research/simulator_throughput/teacher_adapter/adapter-evidence-manifest.json) has artifact hashes, raw first-attempt results, branch diagnostics, privacy controls and exact command histories. Source/protocol commits 5083ffb,6744e36 (v1 result),2842ded,1f470f6,519cbcd (directed controls),8a06435,7249f7e,308ba7d (v2 budget/diagnostics). Keep both sets in reports.

With locally compiled candidate and matched native reference from prior survey:

    export NODE_PATH=<existing-local-Showdown-build-dependencies>
    export PYTHONPATH=<isolated-current-Pikapro-wheel-target>
    A=research/simulator_throughput/teacher_adapter
    N=<exact-built-7aa-Showdown-checkout>
    D=research/simulator_throughput/campaign-native.jsonl.gz
    python -B "$A/audit_menu.py" "$D" research/simulator_throughput/revival-native.json
    python -B "$A/audit_view.py" "$N" "$D"
    python -B "$A/privacy.py" "$N" "$D"
    python -B "$A/benchmark.py" "$N" "$A/benchmark-manifest.json" native
    python -B "$A/benchmark.py" "$N" "$A/benchmark-manifest.json" rust
    python -B "$A/fork_policy_audit.py" "$N" "$D"
    python -B "$A/imprison_last_slot.py" "$N" "$D"
    python -B "$A/failed_fork_retry_diagnostic.py" "$N" "$D"
    python -B "$A/block_control.py" "$N" "$D"

Benchmark durations depend on host contention; pin a single idle core under the agreed test protocol. No network during battle simulations and no vendor source/binary in this commit.
