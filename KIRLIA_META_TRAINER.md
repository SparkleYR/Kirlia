# Kirlia v2 — meta-first offline practice engine

**A simple HTML page, a native M-D forecast engine, and real registration data.** The existing stable Kirlia remains unchanged. This branch starts and analyzes its own local simulation only. It does not consume an active external game's screen, phone, logs or battle state. There are no UI buttons, remote requests or external assets; a verified completed public log is saved automatically. The attached/generated HTML example is a completed simulation playback, not a standalone battle engine.

## Start (Windows)

In PowerShell from the existing stable Kirlia repository, create a **new sibling** folder (leave main checked out in the original folder):

```powershell
git fetch origin research/v2-meta-trainer
git worktree add --detach ..\kirlia-meta FETCH_HEAD
cd ..\kirlia-meta
npm.cmd ci --ignore-scripts
python tools/setup_simulator.py --regulation M-D
```

After first-time setup:

- **Watch meta practice.cmd** — complete a no-input local native simulation and automatically open its HTML.
- **Play meta practice.cmd** — choose your own actions in the local terminal; keep the automatic HTML visible beside it. Type `quit` to stop.
- **[Garchomp-Z practice example.html](research/meta_ui/evidence/Garchomp-Z%20practice%20example.html)** — download and open locally to watch a verified five-turn recorded simulator example. This file alone requires no engine setup.

The player/opponent in Watch mode use the existing, frozen public actor. The new engine provides state-specific calculations, not moves selected by a new proven competitive policy. Every new phase clears the prior forecast; it labels missing or unmodeled possibilities unknown. Local full matches save `battle-public.json` only after verification. A closed or forcibly stopped process leaves its latest snapshot on disk, not a running viewer.

## Meta sources: what is actually observed

| Population | Garchompite Z | Other notes |
|---|---:|---|
| 25 Limitless M-D events, 1,824 accepted six-Pokémon sheets | 118/321 Garchomp (36.8%) | Most common individual item; 98 Life Orb, 72 Scarf, 1 regular stone |
| Victory Road December Challenges #1 / #2 | 21/43 and 24/45 | Separate source-specific item checks, substantial exact-team overlap with Limitless; not pooled |
| Dec 23 official-game M-9 Doubles menu transcription via Champions Battle Data | 27.8% of Garchomp item shares | Life Orb 28.2%, Scarf 19.2%, regular 2.6%; numeric denominator not published |
| MunchStats/Pokéginer | Corroborating views from the same ranked population/feed | Not independent samples or joint item/move/nature/spread datasets |

A Garchompite Z holder can defer Mega Evolution. Native base Speed is 102 / 92 / 151 for Garchomp / ordinary Mega / Mega Z, respectively. A Modest Mega Z with unknown Speed investment is 171–203 effective Speed before modifiers: at 18 points it ties 189-Speed Mega Salamence, at 19 it exceeds it, assuming equal-priority actions and no other modifiers. The mixed observed natures span 171–223; Scarf belongs to an alternative base-form hypothesis. Absence from the sample does not mean mechanically impossible.

See [tournament evidence](research/meta_only/README.md), [Champion Battle Data and Pokéginer](docs/MD_V2_RANKED_SOURCE_AUDIT.md), [MunchStats](docs/MD_V2_MUNCHSTATS.md), and [public trajectory source limitations](research/meta_trajectories/README.md). Only public registrations supply exact joint source sets; unreported SP are not reconstructed as facts. In-game menu marginals are not multiplied together into fake joint teams.

## Verified forecast improvement (not win-rate evidence)

128 first-attempt complete native games, 254 pre-turn forecasts. The validation compares the earlier one-allocation examples with revised legal-SP conditional endpoints using **the same** time-forward and species-six-purged 1,099-registration training prior. The 16 test sheets came from two Victory Road events; eight top-four discovery, eight places 5–8 locked before revised scoring. Some replication teams recur in discovery, so the study also reports the distinct subset. All 128 games independently replayed to their exact transcript and outcome.

| Measure | Discovery (earlier → revised) | Replication (earlier → revised) |
|---|---:|---:|
| Ordinary damage rolls within the union of shown conditional ranges | 43/110 → **94/110** | 34/124 → **109/124** |
| Median matching hull width (% max HP) | 17.2 → 35.4 | 9.5 → 22.1 |
| Observed opposing moves represented | 179/179 | 185/185 |
| Actual effective Speed covered | 179/179 | 181/185 |
| Observed Mega form represented | 54/54 | 25/29 |
| Revised p50 / p95 | 471 / 842 ms | 480 / 801 ms |

Four misses in Mega/Speed coverage on the replication panel were all one regular Mega Garchomp in four windows: the historical purged prior contained zero such stones. No absence is labeled a universal impossibility. Broader ranges are honest but can be too broad for a knockout guarantee (replication p95 hull 100.9 damage percentage points). Current examples are not calibrated human forecasts; the planner is not yet a better competitive player. See [full independent study](research/meta_validation/README.md) for exact counts and roster-level uncertainty, [engine assumptions](research/meta_engine/README.md), and [fair policy benchmark requirements](research/meta_validation/POLICY_GATE.md).

## Continue toward competitive strength

This is the verified observation/forecast layer. The next experiments are persistent public beliefs constrained by reveals and safe order evidence, and actor-first paired terminal outcome search against varied opponent policies. The [prospective experiment protocol](docs/MD_V2_PUBLIC_BELIEF_EXPERIMENT.md) describes independent holdouts, fixed budgets, abstention and actual full-game win-rate gates. VGC-Bench and Oblivion results have different scopes; neither the forecast coverage nor the old 89.1% privileged teacher establishes superiority to them. The experimental policy must earn promotion in fair offline tests.
