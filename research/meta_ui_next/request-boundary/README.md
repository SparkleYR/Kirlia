# Corrected 7aa own-request choice boundary

**Historical limitation.** The earlier 7aa experimental actor and basic trainer used inherited arenaLegal(owner, authoritativeClone, i), which probes native Side.choose. Cloning prevents mutation of the actual game, but does not remove the hidden opponent set. An oracle-probed legal mask can reveal whether a move is unavailable before the controller or student would legitimately know it. This affects the interpretation of the earlier 7aa UI, actor-availability/parity and outcome studies as public-information tests. Their archived outcomes, native replays, pins and mechanical checks remain evidence of those historical **oracle-menu-constrained** runs, not proof of a clean offered-choice boundary. The old released trainer is unchanged.

**Decisive native witness.** Before choosing in an actual 7aa locally generated battle, two hidden Farigiraf builds share the exact same spectator prefix and acting-side normalized move request. Imprison is publicly activated, but one opposing build has unrevealed Protect and the other instead has legal Psychic. First-slot Whimsicott uses Helping Hand instead of another Protect to isolate the hidden second-slot Regidrago overlap. The honest raw menu contains 98 paired choices in both worlds; the old oracle-probed mask has 88 vs 98. The raw Protect command is offered in both. Only native submission against the actual overlapping set produces [Unavailable choice] and a restrictive fresh own request, after which 88 choices are visible. Both physical seats tested, both unknown overlap and previously revealed overlap, plus absent overlap/Imprison controls.

## New boundary

- raw-menu.cjs is a deterministic port of the separately qualified own-request geometry/bring/replace menu; exact raw command strings, no oracle calls. Target-slot aliases remain distinct, including empty slots and Commander aliases. A swallowed ally remains nonseparate as a target, but a native accepted raw alias must not be canonicalized because the transition/log/RNG may differ.
- ownRequest strips transport-only fields such as disabledSource, and records own visible stats, choices, PP, and current disabled/trapped flags. The passive explanation now also uses this whitelisted own request: a newly visible unavailable move cannot be numerically presented as an executable own attack. Actual opponent requests/hidden builds never enter its view.
- Before any authoritative submission, collect each pending seat's proposed raw command solely from its current exact visible request; then submit the chosen commands without pre-probing. The trusted phase coordinator recognises a real acting-seat native [Unavailable choice] message plus emitted updated own request. It verifies that only a restrictive own-offer change occurred, the public spectator transcript/turn were unchanged, and the other request/pending choice digest is unchanged. Never expose or read another seat's private unavailable reason into the student page or policy.
- Retry **only that actor, maximum one**, using the new visible raw menu. Keep the other exact originally chosen raw command, including a pending accepted command. If a second update, unchanged invalid choice, inconsistent snapshot, or other unexpected failure occurs, fail closed; never silently ask the hidden native legality oracle or retarget/canonicalize aliases as a workaround.
- The exact acknowledged own request is restored into the isolated policy clone. A native clone can reconstruct a different stale request after an unavailable response; never use that reconstructed offer. The clone receives only the normalized own snapshot plus Dex names for the terminal, and equality is checked.
- The actor uses the original shared per-acting-seat 3s absolute decision deadline (including time spent between proposals) and also cumulative charged time. No fresh 3s on retry. If the residual is insufficient, select the explicitly valid *updated raw-menu* scripted fallback, with a recorded reason. The dedicated worker checks exact current public lines, native pin, and raw offer, rejects stale/oracle masks, and maps exact raw output. Its only native legality enumeration is on public-derived hypothetical worlds; it does not inspect the authoritative opponent's choices.
- If the student's own request changed, the same turn's prior forecast is cleared and reassessed against the updated request. A private update for the simulated opponent is not presented as a new spectator event, move reveal, or explanation. Completed log still consists solely of spectator protocol plus non-command outcome/availability metadata; no unavailable request or hidden side-update/choice messages.

The complete native first-attempt sequence now includes actual accepted **and** rejected submissions for private independent replay verification (not exported). Every replay confirms the same visible-menu before/after digest on unavailable replies, exactly one accepted final raw command per pending seat, and matching terminal spectator transcript.

## Run

The existing next basic and experimental actor launchers use this boundary automatically. The optional contained --imprison-example is a fixed hands-free native teaching opening (not an imported game or arbitrary state), exercises the real native unavailable response, and retains the same exact public view. No buttons or input sources added. The new version's spectator log schema is kirlia-meta-next-public-2; actor label experimental-direct-frozen-actor-request-v2. Actual no-oracle product and mirrored directed demonstrations are independently replayed.

    node --test --test-concurrency=1 research/meta_ui_next/request-boundary/controls.test.cjs research/meta_ui_next/request-boundary/directed-ui.test.cjs research/meta_actor_next/worker-controller.test.cjs
    node research/meta_ui_next/campaign.cjs

The synchronous native research entrypoint is now research/meta_actor_next/actor-visible-request.cjs::rank, which rejects stale/non-native spectator prefix and an externally supplied oracle mask, obtains the full visible menu, freezes the acknowledged own request into an isolated exact-pin clone, and uses the corrected Fire Boost frozen actor there. Historical experiment files and source-lock evidence are retained unchanged.

Scope: actual owned practice only. This is an availability/information-boundary/mechanics correction, not proof of higher tournament win rate. Historical actor/preview outcome claims require new strictly visible-menu, native-retry studies.

## Fresh full product smoke (first attempt)

The new boundary was exercised in 24/24 completed native games with exact independent replay: 12 fixed registered-teams fixtures (new seeds 120–131), Garchomp, Commander, simulated manual student choices, three experimental actor examples including student mode, and six directed Imprison cases (mirrored hidden/revealed/absent overlap on both seats).

- 130 completed turns; 198 non-pending observer assessments, zero unavailable assessments.
- Observer assessment latency median 412.64 ms, p95 926.66 ms, max 1268.91 ms.
- Experimental actor 85/85 computed selections, zero generic fallbacks; selection latency median 61.46 ms, p95 1192.97 ms, max 1566.46 ms. Includes actual retry decisions. These are observed controller timings, not phone/capture latency.
- Four actual accepted restrictive native updates (two each physical seat), with zero updates in both absent-overlap controls. Verified both-seat mirrored behavior. Public export does not contain these private details.
- Native pin: `7aa073fb2e466ad984fa24619312f87e42543a46`. Source: `38559e2`. One pinned logical CPU (4), local Linux host; not a Windows speed claim. Nearest-rank p95.

The original first-attempt per-game and phase summary, including all cases and no omitted failures, is [evidence/no-oracle-smoke.json](evidence/no-oracle-smoke.json). The test is a reproducible product availability/information-boundary smoke, not a win-rate comparison or generalization panel.

Final combined local Node regression: **59/59 passed, zero failures/skips/TODOs** (87.84 seconds, pinned CPU4), including old viewer, native migration, reserve-support, marginal, Fire Boost and new own-request worker/terminal/actual directed UI controls. Independent worker/direct raw choice match 26/26, including ten publicly witnessed Fire Boost prefixes; every worker control remained below its 3s acceptance deadline (largest end-to-end 2.014s).

All four new launcher equivalents completed and independently replayed on Linux: basic Watch 6 turns; basic Play 4; experimental actor Watch 4 (8 computed); experimental actor Play 4 (4 computed). This does not claim actual Windows launcher or real Chromium coverage. The hosted CI gate checks these.
