# Matched-rule Rust feasibility: 96 M-D games and complete empty-target branch audit

Research only, 24 Dec 2026. Follow-up to [the simulator survey](MD_V2_SIMULATOR_THROUGHPUT.md). **No migration of the current Kirlia native rules, trainer/UI, actor, learned policy or stable release.** This concerns verified offline generation/rollouts on a future explicitly versioned M-D teacher branch. Same matched reference: Showdown 7aa073fb2e466ad984fa24619312f87e42543a46 and locally built Pikapro bd86e0728a719207e564e6a3e05baf08c35d5f27 (isolated lockfile release build and digest in the prior report; package version string is shared by the different Dec3 wheel).

## Prospective 96-game mechanical parity sample

Sealed 3355efd24bb6b09f5db0eb3cba8dbb6b1c0e2eb4 before any outcomes. Twelve synthetic teams composed from previously audited public complete set tuples (not quoted real registrations, not a competitive held-out panel); all SP imputed as legal 66-point allocations and every six validated at the exact newer native format. Synthetic leading archetypes: Tailwind, Trick Room, rain, sun, snow, sand, Commander, screens, priority, redirection, Mega Garchomp Z, revival/pivot. Opponent pairing uses roster index +5 mod 12, four fixed seed vectors with corresponding bring permutations, both seats. The coverage policy explicitly favors archetype moves/Mega in first turn and chooses deterministic legal pairs subsequently; it is **not a tested strong policy**. No actor or previous private/historical game outcomes consumed. Every first attempt completed at <=220 phase cap, no error, retry, replacement or omitted result.

| Metric | Result |
|---|---:|
| Native complete games / Rust complete replays | 96/96 each |
| Recorded player commands accepted by both | 2,762/2,762 |
| Same terminal winner and turn count | 96/96 |
| Strict same normalized spectator post-start lines | 16,366/16,366 across all 96 |
| Raw normalized pre-start-to-terminal transcript exact | 0/96 (header starts differently; retain mismatch) |
| Matching waiting/pending side phases | 3,072/3,072 |
| Exact publicly visible choice-string menu sets (native exhaustive vs Rust indexed legal choices) | 2,182/2,762 |
| Team preview menu exact | 192/192 |
| Forced/replacement menus exact | 370/370; 327 switch-phase pairs used pass |
| Ordinary move menu exact | 1,620/2,200 |

Public transcript comparison removes only timestamps and empty/blank protocol lines. Report both raw header differences and exact battle stream after start; do not conceal initialization differences. No full RNG draw trace, complete hidden state or every private request field parity established. Command replays use original four-integer seeded reference mode and both simultaneous inputs; no re-choosing after a mismatch.

Native generation including legal enumeration ~30.18s on single CPU5; replay and menu comparison in Rust/Python 0.303s. **Not a policy throughput ratio**: one generates menus/probes and synthetic policy choices, the other receives frozen inputs; matched workload benchmark below.

Coverage includes 9 Mega Z transformations, 16 Commander activations, 40 Order Up attempts, 71 Fake Out, 61 Grassy Glide, 105 Tailwind, 59 Trick Room, 25 Encore, 628 Protect move lines, 51 Grassy and 14 Psychic terrain endings, 33 Trick Room endings, 59 Tailwind endings and all four weather types. Move lines measure attempts, not necessarily success. All 16 Revival Blessing attempts explicitly failed in the sampled games, leaving actual revival coverage absent.

To close that gap separately, scripted control d88a8a7 forces Mega Garchomp Z's Earth Power KO on Heatran, ordinary `pass, switch 3` replacement, then Pawmot's Revival Blessing. Native special request and Rust both list only `switch 3, pass` and restore Heatran to **84/168 HP**. All eight menus and every normalized post-start line identical. This is an additional predeclared directed control, not a replaced or repaired campaign battle.

## The apparent action-menu mismatch: do not silently narrow search

580 ordinary move requests lacked 6,412 native-accepted raw command strings in the Rust mask; no Rust-only entries. **Every** omitted raw command explicitly aimed one of its component moves at an already empty slot. This is intentional representation/API difference in [Pikapro legal.rs](https://github.com/spedr/pikapro-engine/blob/bd86e0728a719207e564e6a3e05baf08c35d5f27/crates/pikapro/src/legal.rs) (extra_targets stores additional native-accepted valid target locations; legal_choices returns indexed choices). No evidence of a defect in the candidate's raw parser: all 6,412/6,412 raw strings accepted on separate Rust forks; **150 omitted raw strings were actually selected by the synthetic coverage policy**.

Held original root, original opponent command and same seeded chance stream fixed; post-hoc audit sealed cce05d0 before computing omitted-command transitions. Every one of 6,412 native-only raw strings replayed on independent native and Rust clones: **6,412/6,412 exact public transition suffix digest, next pending flags, turn and terminal result**, no error. Original complete logs were independently checked unchanged by all native clone probes. Native branch generation 54.09s; Rust replay plus alias comparison 4.55s; workloads differ, do not ratio.

Potential aliases are *not* harmless. For each omitted raw command, try to identify the mask choice that changes only explicit empty-target locations, keeping move/gimmick and other intact slots fixed. 6,082 had multiple plausible mask replacements. Only 330 had one candidate; 289 produced **different observed events or state**, 41 happened to match this one opponent reply and chance stream. Even those 41 do not establish equivalence for different opponent switches, redirection, retarget RNG or future public worlds. Changing target syntax can change what actually happens; do not collapse these alternatives, even with only one occupied foe. See [branch diagnostic](../research/simulator_throughput/omitted-report.json).

**Versioned action compatibility contract for potential future adapter:** native accepted raw Showdown command strings remain the teacher research action IDs. Pass them verbatim to Rust submit; never translate through mask index unless exact membership and semantics are verified. Preserve negative ally and positive foe target positions, Mega suffix, forced replacement ordering and pass. Parse candidates from exact public projection own request plus explicit compatible target-location grammar; require set equality against native exhaustive enumeration on every supported phase in validation. If any raw target or choice cannot be reconstructed/validated, abstain or use pinned native branch; measure fallback, do not renormalize away missing moves. Native and Rust prefix logs are observer/verification inputs; never provide Rust whole-state arrays or true hidden sheet to a public policy. Canonicalization by merely replacing an empty target with an occupied one is rejected. Future alias compression requires proof over all relevant legal chance and simultaneous reply cases, not these isolated observations. No shipping adapter implemented.

## Like-for-like fork and rollout measurement

Separate 8038f91 benchmark frozen before running. Both engines start from identical first-turn board obtained by applying exactly the recorded team-preview choices to the first eight-game matched fixture, exact same reference RNG and log collection on. Verify complete cloned remainder against the saved native transcript (post-start for Rust), root state and requests unchanged after all branch copies. Three warm repeated runs, one reserved CPU5, no policy / enumeration / inference / public belief / IPC cost.

| Workload per run | Native JS median (range ms) | Rust/Python median (range ms) | Raw median ratio |
|---|---:|---:|---:|
| 1,000 independent clones | 2,440.29 (1,569.75–3,193.16) | 2.369 (2.311–2.383) | 1,030× |
| 500 clones + same next joint turn | 3,304.00 (2,848.73–3,669.11) | 17.95 (17.13–60.82) | 184× |
| 100 clones + same complete scripted remaining game | 5,383.26 (5,370.54–5,408.40) | 123.64 (32.76–158.81) | 43.5× |

Ranges demonstrate host timing variability; counts and state/log verification are stronger evidence than extreme ratios. These measure actual current native JSON alias-safe clone path versus Rust fork, same logging and native input trajectory, but not policy generation or planner wall times. Rust receives the same commands; no cap, target pruning or rules difference buys the speedup. On another CPU or Windows repeat matched paired timing; no GPU implication.

## Decision and remaining gate

**Support an isolated matched-new-rules teacher-only adapter prototype**, not replacing or accelerating the current production engine today. The covered mechanics, directed revival, complete seeded trajectories, raw omitted commands and matched fork evidence qualify a worthwhile larger research investigation. Important gate remains: explicit approval and independent qualification of a new authoritative rule pin (Commander fix independently corroborated; other changed rules separately audited), legal raw menu production parity without falling back to known-truncated mask, private player-view/request tests, RNG draw/event/hidden-state comparison under a broader independent stress corpus and chance-stream fork controls. No automatic strategic improvement or esports claim.

Pikapro Battle.fork(seed=...) and complete-team creation support local counterfactuals from native-compatible commands. Its whole state can be used by the explicitly privileged synthetic teacher/auditor only; its per-side request and spectator/player logs must be the only policy reader interfaces in a public-only benchmark. Python binding does not expose Kirlia's arbitrary hydrated native position reconstruction as a direct compatible input; do not promise arbitrary replay-prefix/hidden-world search transfer. First target **whole simulated practice battles and terminal teacher rollouts from reconstructed complete-team legal histories**, compare native authoritative label for each rollout until an independent large parity gate passes. Preserve current pinned native outputs and experiments, and report policy latency including conversions, projection, worker/inference and map validation. No live connection.

## Artifacts and reproduction

All contents in research/simulator_throughput/ are synthetic local data, no vendor binaries. [Manifest](../research/simulator_throughput/campaign-manifest.json) includes archive hashes including compressed/decompressed digests. Panel with explicit invented points, coverage policy, exact native commands, every native legal menu, all public transcripts, branch suffix digests, benchmark per-run times, menu classification and successful revival script/results retained. Reproduction requires isolated compiled exact Rust wheel (previous report), new exact native (7aa) on scoped existing Node dependency path, one uncontented core; paths chosen for the local environment. To independently replay preserved inputs:

    PYTHONPATH=<isolated-current-wheel-target> taskset -c 5 python -B research/simulator_throughput/campaign.py research/simulator_throughput/campaign-native.jsonl.gz
    PYTHONPATH=<isolated-current-wheel-target> taskset -c 5 python -B research/simulator_throughput/branch_rust.py research/simulator_throughput/campaign-native.jsonl.gz research/simulator_throughput/omitted-native.jsonl.gz
    PYTHONPATH=<isolated-current-wheel-target> taskset -c 5 python -B research/simulator_throughput/classify_menu.py research/simulator_throughput/campaign-native.jsonl.gz
    PYTHONPATH=<isolated-current-wheel-target> taskset -c 5 python -B research/simulator_throughput/revival.py research/simulator_throughput/revival-native.json

To regenerate native traces, use campaign.cjs with exact newer checkout and panel.json, then gzip -n; branch_index.py writes omission JSONL, branch_native.cjs produces native per-command suffix hashes for same trace+index. Use fork_bench.cjs with same exact reference and native-current.json.gz; fork_bench.py with same archive. Hashes for source code held by listed commits. Host timing not expected to reproduce exactly. No network during battles, no device access and no source or binary redistribution.
