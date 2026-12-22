# Implementation status — 29 October 2026

## Live Android assistant

The default app reads authorized Champions screens over USB, with a browser dashboard and always-on-top desktop suggestions window. Decision Study is removed. The game is never controlled by the assistant.

The 29 October accuracy overhaul replaces the original live type-only move ranker:

* Learnset checks at imports, menu ownership and final recommendations prevent the reported Primarina/X-Scissor/U-turn bug. Ambiguous actors are withheld.
* OCR lines joining both HUD slots are split by word position. Names are constrained to the preview roster; fuzzy matching is stricter. Opponent icons require two consistent preview frames.
* Explicit own imports accept Showdown text or JSON, are validated and persist locally. A different visible roster suppresses borrowed moves/stats. Enemy knowledge and temporary effects reset per match.
* A partial event ledger tracks observed major status/cures, boosts, switching resets, HP/faints, several volatiles, item consumption, weather/terrain, screens/Tailwind/Trick Room and explicit Mega forms. Repeated OCR lines do not stack boosts within a turn.
* September Champions M-C set priors cover 294 species/forms from a source reporting 1,631,943 Showdown battles. Set inclusion and hidden hypotheses remain separate from observed facts.
* A replay move-choice baseline was trained on 398 recent public uploads / 8,052 executed moves, with 100 separate test games / 2,121 moves. Top-1/top-3 accuracy: 29.94%/68.03%, versus 26.36%/63.55% for the set-frequency comparator. Log loss improved from 2.2367 to 2.0936; game-cluster bootstrap improvement interval 0.0925–0.1978 nats. It passed the release gate and ranks/weights responses for species with enough data. It is not a neural/expert policy or a verified tournament-trained model.
* The pinned Champions engine reconstructs counterfactual active positions and confirmed bench history. It provides conditional damage/speed calculations and paired simulations with bounded two-turn refinement, including support moves, known status/boosts/items/abilities, field effects, readable PP, modeled Choice lock and possible Mega responses.
* Up to three set hypotheses, 12 own joint choices, eight opposing responses and two samples per pair bound live analysis. Mean/adverse-response ranking uses a heuristic HP/status/boost/field evaluation. No analysis advances a phone game or research session.
* The dashboard exposes current effects, opposing options, assumptions, source dates and model evaluation. The desktop window shows concise reasons, plausible opposing moves and prioritized warnings.

## Verification

The subsequent tournament/capture pass adds independent sampling targeting 4 fps, persistent batched OCR, queue/drop/lag telemetry and 500 ms dashboard refresh. It trains a correlated set model on 20 M-C community events / 556 teams, with six later test events / 176 teams and player/identical-team overlap purged. Held-out four-move set recall improves from 67.99% to 75.44%. Confirmed bench members now enter switch comparisons; the best three initial plans receive bounded two-turn refinement (at most 288 extra continuation pairs). One complete-field benchmark took 2.51 seconds. The older M-B transfer candidate remains undeployed after top-three coverage regressed. See [the research report](TOURNAMENT_RESEARCH.md) for provenance, patch rules and evaluation limits.

Python regression suite: **163 passed, 1 optional Torch test skipped (164 discovered)**. Simulator bridge: **12 passed**. UI JavaScript syntax and diff whitespace checks passed.

Tests include recorded phone OCR and per-slot HP, the reported illegal ownership case, merged nameplates, partial menu retention, frame-focus isolation, status/boost deduplication and persistence, switch resets, consumed items, explicit Mega forms, two-frame preview confirmation, zero PP, Choice lock, real Champions damage/speed hooks, source boundaries, replay leakage/splitting/censorship and deployment gates.

The earlier phone session exercised actual four-of-six selection, all six opponent icons, battle HUDs, several Fight/target menus, messages and the native window. That session established USB/recognition behavior; it does not validate the new planner's competitive strength. New planning behavior is checked against simulator positions and recorded OCR. See the final task response for the current device/app connection state.

## Practical limits

Recognition and history are still partial. Fast messages, nicknames, some icons/forms, status icons, selected lineup/bench, committed partner actions and charged/multi-turn/ability histories can be missed. Turns can be inferred rather than read; remaining durations can be ranges. A single faint does not prove an unreadable slot is empty. Ambiguity suppresses full paired advice.

Own unknown stats/abilities/items and opposing hidden sets become explicit assumptions, not facts. Damage intervals cover only modeled spreads/sets and ordinary rolls, precede this turn's Mega changes and are per hit where labeled. They are not universal damage/KO bounds. The finite search includes confirmed bench switches and bounded two-turn refinement; unseen brought members and forced-replacement expansion remain unsupported. Unobserved Mega availability can affect legality. No calibrated win probability is provided.

Replay labels are executed moves, censored by sleep/flinch/KO. Public upload bias and player/team overlap remain. The model's held-out first guess was wrong about 70% of the time. Its measured advantage over a simple baseline does not establish tournament strength or end-to-end screen accuracy. Expired models are not used for live inference.

## Research foundation

The default builder now combines owned-species constraints with public M-C set/pair evidence and item acquisition sources. The current 22-species box yields Mega Scizor / Dragonite / Primarina / Gholdengo / Sylveon / Raichu with zero recruits and an estimated 3,700 VP item bill if needed. Manual additions/removals automatically recompute proposals; trial-only entries and unresolved forms are excluded. Search retains roster diversity, permits at most one Mega stone, rejects Choice Scarf/Protect combinations, and accounts for missing terrain/weather support. Proposals and exact-build confirmations remain separate from actual observations. Account scanning stays off; the unrestricted meta team is a reference mode. See [the current box build and incremental upgrades](CURRENT_BOX_TEAM.md). All three box proposals passed simulator validation; the Python suite passed 175 tests with one optional skip. Neither establishes a team win rate or expert match performance.

The connected-phone run exposed and fixed intermittent WinRT file-sharing failures by passing image bytes to an in-memory OCR stream. Raw screenshot transport moves PNG encoding to the PC. The measured CPH2767 rate is about 0.8 fps despite the 4 fps target; the latest 350-frame run had no recognition errors or queued-frame drops. This does not prove that every brief message was sampled. The foreground gate pauses when Champions is covered or left.

The full-team simulator CLI, legal Doubles environment, catalog/source tools, finite matrix solver and small REINFORCE baseline remain research utilities. The legacy June database is separate from the current resolved Champions catalog. Optional C++/Torch/RLlib prototypes remain inactive research code; this PC has no suitable native build toolchain and no Torch dependency. Remote CI has not been claimed as run.

See [live models and data](LIVE_MODELS.md), [README](../README.md), [roadmap](VGC_ROADMAP.md) and the dated initial audit.
