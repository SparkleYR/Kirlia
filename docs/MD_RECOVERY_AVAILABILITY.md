# Offline stable-route availability acceptance study

## Prospective contract

Investigate turn-to-turn availability without changing policy weights, hidden-set scoring, action ordering, forecast, verifier, board projection, simulator, menus or the ordinary offline arena. The existing actor-first controller shares one watchdog lane between initial actor and optional verification; the experimental stable controller uses independent lanes and preserves healthy undispatched cold workers. See [lifecycle implementation and controlled verification](MD_RECOVERY_AVAILABILITY_ARCHITECTURE.md). The route study is independent of the broader actor/independent-search comparisons and not pooled with them.

Fixed 48 cells: six high-placing public M-D registrations from the sealed recovery panel (six distinct source events; final placing, not verified bracket seed), two fresh seeds 60317 and 61031, both actor roles, two arms. These source roster IDs were used in previous recovery studies, so this is a new seed/bring **matched availability study**, not unseen-roster generalization. The trainer role pilots the Kirlia practice six; the opponent role instead pilots the tournament registration and reverses the trainer-relative result. Neither pilot is the registered human player. Primary/alternate bring order is fixed by roster and seed, arm order counterbalanced by roster/seed/role parity. Both paired preview choices must match exactly. Hidden spreads remain imputed. Every simulator match runs through actual `offline_arena.run(parse(...))`, normal actor-first option, using the exact stock `recovery_actor.start` or exact experimental `recovery_availability_bot.start` via an injection wrapper that only retains the returned controller for post-close telemetry. A fresh OS process initializes each controller. No connected device/external game input or private traces enter either policy.

Both arms retain the same three-second per-move acceptance deadline and 480 native choices, including shared actor and verification cost. Each accepted first recommendation must map to the real native move menu before deadline; only a complete comparison can change the incumbent. The native arena validates every chosen command against both actual menus and executes them in the pinned simulator. Every completed game is then independently replayed from the saved local record in a fresh process, verifying the terminal report/transcript; the private replay is deleted. Compact evidence contains hashes, public roster IDs, native result, warm/setup/turn/phase/node telemetry, accepted first and final latency, fallback reasons, and lifecycle counters. No commands beyond public preview orders, own sheet, raw replay, model weights or private path are published. Both late returns and expired status are measured separately from first accepted latency; a late return retaining an earlier valid choice is not evidence of a late accepted choice. Complete verification acceptance is fenced by the same soft deadline in both controllers; no separate final-acceptance timestamp is exported. Any illegal, stale, cap-invalid or late first publication, unverified retirement/replay, or failed initialization prevents a successful gate. An explicit started/terminal/failed attempt ledger and one durable row per attempted cell include all first attempts; no retry or favorable subsample is scored.

Predeclared **necessary, not sufficient** deployment gate: improve computed-move service by at least 10 percentage points, **or** reduce the rate of zero-native-call generic misses per submitted move by at least half without lowering service. Counts and rates both reported. Additionally no decrease in observed win count and no integrity failure; any unmarked deadline return invalidates the gate. Roster/event paired intervals are descriptive, and actual sample-path role and roster outcomes are reported independently. Meeting a point-estimate gate does not alone promote a challenger; additional corroboration is required.

The stock journal exposes dispatch timing/cold indicators, not exact worker input-posted/retirement events. Do not infer exact stock preservation/retirement from missing fields. For the stable arm exact predispatch timeout/preserved cold/undispatched/running retirement and input-posted counts are available as separate diagnostics. Zero-call generic misses include public-state or worker phases where no native work occurred and are not automatically all one root cause. The actual per-request final controller clock is measured, not an independent physical screen/input latency. Warm-up/close and full game elapsed are separate from the decision clock. Linux process-tree CPU (includes reaped forecast subprocesses and worker threads) is separate from wall time. Reproducibility pinned by every `source_hashes` entry in the header, public panel hash, native pinned revision, model manifest identity and catalogue hash.

## Measured results: adoption gate did not pass

**48/48 actual arena matches completed** on their first attempt; all independently replayed, no failed/illegal or excess-cap cell, no late first acceptance or unmarked late return. All 24 stable closures verified; no stable initialization timeout observed at move returns. The stricter independent audit checked every expected roster/seed/role/arm, exact before-outcome bring, first-attempt start/end, source hashes, timing and route ledger. Both methods won **17/24** (70.83%) with all 24 pair outcomes identical and all 24 preview orders exactly matched. Two first move-command hashes changed and 21 entire transcript hashes were identical. Later revisions can follow different states, so do not compare them as if they were identical decisions.

| Metric | Stock shared watchdog | Experimental separate stable routes |
|---|---:|---:|
| Native terminal wins | 17/24 | 17/24 |
| Computed move service | 115/123 (93.50%) | 118/125 (94.40%) |
| Generic fallback | 8 | 7 |
| Zero-native generic misses | 0 | 0 |
| First computed p50/p95 | 131 / 469 ms | 139 / 403 ms |
| Final controller p50/p95 | 851 / 2,261 ms | 800 / 2,408 ms |
| Cold startup p50/p95 | 3.49 / 6.05 s | 5.34 / 10.37 s |
| Process-tree CPU p50/p95 | 9.75 / 14.53 s | 10.95 / 17.91 s |
| Complete game elapsed p50/p95 | 9.15 / 17.69 s | 10.97 / 17.87 s |
| Expired / late return | 1 / 1 | 0 / 0 |
| Native calls observed | 6,888 | 7,060 |
| Calls lower-bound decisions | 3 | 3 |
| Complete matched comparison | 109 | 113 |
| Revised from actor | 57 | 59 |

Absolute service gain **+0.90 pp**, below the +10 pp necessary gate. Both arms had zero zero-call misses, so a halving ratio cannot be established. All eight/seven actual fallback decisions had nonzero observed native work and report `actor unavailable`. There is no empirical win difference. Both roster and source-event paired win intervals collapse to zero because all paired outcomes tied; that does not establish equivalence on unseen rosters or other CPU loads. The paired *equal-weight per-game* service gain was +0.60 pp with roster and event resampling intervals 0 to +1.79 pp; this differs from the decision-weighted +0.90 pp gate statistic.

| Source registration | Wins stock → stable (of 4) | Computed stock → stable |
|---|---:|---:|
| Top 1 | 4 → 4 | 23/23 → 25/25 |
| Top 2 | 3 → 3 | 21/22 → 21/22 |
| Top 3 | 2 → 2 | 20/23 → 20/23 |
| Top 4 | 2 → 2 | 18/21 → 19/21 |
| Top 5 | 3 → 3 | 16/16 → 16/16 |
| Top 6 | 3 → 3 | 17/18 → 17/18 |

Trainer role 10/12 wins in both arms, computed 48/55→51/57. Opponent role 7/12 wins each, computed 67/68 unchanged. Stable actor dispatches all 125 move stages, with zero cold actor stages, compared with three stock actor-cold observations. Stable verifier observed 116 posted stages, one predispatch timeout preserving a cold generation, and three running retirements; separate actor route had no running retirement or initialization timeout sampled at move return. Stable close p50/p95 36/159 ms, all actor and verifier closures verified. Startup per-slot warm p50/p95: stock actor 1.36/2.48 s; stable actor 1.53/3.42 s and separate verifier 1.43/2.69 s. Stock has no separately warmed verifier or exact close telemetry; do not turn missing data into zeros. No hard process-group timeout occurred. CPU values include reaped children, not total system CPU; a hard timeout alone would not establish separately detached child retirement.

**Keep experimental stable routes off by default.** Controlled lifecycle tests establish that separating the lane can avoid starving an actor after optional verification retirement; that mechanism is technically useful, but this actual paired campaign did not reproduce zero-native actor starvation in either arm and does not support a general availability or strategic upgrade. Separate startup cost increased, and final p95 did not improve. Evidence is about these CPU conditions, known public registrations and two new seeds, not the original historical five-miss causal diagnosis, general ladder strength, or a physical phone.

## Reproduction

From a prepared offline Linux checkout with local verified model and M-D database:

```sh
taskset -c 4 node tools/recovery_availability_trial.cjs run /path/to/local/verified/models out/champions-md.db out/recovery-availability-new.jsonl
python tools/recovery_availability_report.py out/recovery-availability-new.jsonl
node --test tests/js/recovery-availability-trial.test.cjs
```

The campaign requires one reserved Linux logical CPU4 and refuses an existing output file. The model is the locally verified manifest pinned by the repository, never shipped in evidence. A new run can differ because deadline scheduling affects decisions. The source header records the exact contract before games. `--allow-incomplete` on the reporter prints only counts and hashed incidents; it never awards a score or promotion gate on a partial campaign.

Portable result and attempt ledger (SHA-256 of compressed bytes):

- `docs/evidence/recovery-availability-v1.jsonl.gz` (`6e533e51c5a879ae9a991e2a82941b34ff5b29534efaf71db975492be54b75bb`)
- `docs/evidence/recovery-availability-v1.attempts.jsonl.gz` (`5512b37d5a8495f19f5075a7506c3bfa427a9821b08c0789b11119da9585e4ea`)

```sh
python tools/recovery_availability_report.py docs/evidence/recovery-availability-v1.jsonl.gz
python tools/recovery_availability_audit.py docs/evidence/recovery-availability-v1.jsonl.gz docs/evidence/recovery-availability-v1.attempts.jsonl.gz --check-sources
```

The independent audit additionally requires zero observed stable initialization timeouts for any possible gate pass, checks source files against the frozen normalized LF text hashes, and records separate slot warm-up metrics. The exact stock initialization-timeout counter is unavailable. All three trial guard tests and seven independent lifecycle tests passed.

**Exact runtime reproduction:** read [the release snapshot instructions](MD_RECOVERY_RELEASE.md#reproduce-the-measured-programs-not-just-their-scores) before running fresh games or verifying current-source hashes. Reading the archived rows does not require replacing any source.
