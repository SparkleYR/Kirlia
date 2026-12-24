# M-D next offline practice: exact 7aa mechanics + experimental actor

**Request boundary correction:** this branch chooses solely from the current own visible native request. A legitimately unavailable selected choice can refresh that same actor’s menu once, without resubmitting or exposing the other seat’s pending choice. Earlier oracle-probed next-run evidence has a public-information limitation; see [the request-boundary audit and tests](request-boundary/README.md).

This is a separate next-version research trainer, not a replacement for the previous released meta trainer or an active-game advisor. It opens a passive local HTML file, updates from a newly owned native simulator, and exports the spectator-only public log **after a finished game and successful independent command replay**. No site/server, no UI controls, no phone/screen/OCR/clipboard, no match imports, and no external battle connection.

## Windows

From a checkout of this branch with Node 22.18+ (24 recommended), Python, Git and GitHub CLI:

```powershell
npm.cmd ci --ignore-scripts
python research/meta_ui_next/setup_native.py
```

This explicitly builds Pokémon Showdown at `7aa073fb2e466ad984fa24619312f87e42543a46` under `out/engine/md-next/upstream`. It never replaces the old M-D `362d397...` or M-C installations. Wrong-version or dirty simulator source is rejected.

Double-click:

- **Watch next actor practice.cmd**: self-play with the experimental frozen move actor, no typing.
- **Play next actor practice.cmd**: the student chooses actual native actions in the terminal while a distinct local HTML file explains the evolving board; the opponent uses the experimental frozen move actor.
- **Watch next meta practice.cmd** / **Play next meta practice.cmd**: intentionally simple scripted sparring opponents, useful for mechanical tutorials.

The previous **Watch meta practice.cmd** and **Play meta practice.cmd** are unchanged and still require their original native install. Their results must be interpreted with that old native revision.

Optional fixed exercises from PowerShell:

```powershell
node research/meta_ui_next/arena.cjs --open --experimental-actor --garchomp-example --seed 121
node research/meta_ui_next/arena.cjs --open --commander-example --seed 121
node research/meta_ui_next/arena.cjs --open --experimental-actor --imprison-example
```

No path, URL, arbitrary native state, external record or opponent request is accepted. The only student input is the internally simulated own native offered-choice menu. In the page, the new marginal context section shows at most three separately attributed selected ranked categories; dates and source scope are printed. These item/nature/move/ability marginals never become joint builds or an estimate of this particular opponent’s item probability. The reserve panel lists all mechanically feasible unseen identities based on the complete observed bring-four preview and appearances; no predicted bring odds. Ambiguous identity abstains. The displayed Commander passenger is inside Dondozo, not separately acting or separately hit. Native accepted raw target aliases are preserved by the actor; no general alias normalization.

The corrected runtime uses full single-target spread power when Dondozo is the sole eligible target; actual other eligible targets (even a protected target, where the native rules count it) still give the native spread modifier. A same-entry publicly witnessed Fire Boost is restored through Mega Heatran, including the changed current ability, and cleared on departure/end; speculative hidden Flash Fire is not a boost. Historical native and observer records remain tied to their old pin.

## Experimental frozen actor, not a new competitive model

The optional actor route uses the exact prior frozen stock move weights and corrected runtime only. Preview and replacements are scripted; actor failure/expiry falls back to a scripted raw choice from the own visible menu. A dedicated 7aa-only worker receives a public-derived synthetic sample, the student's controlling side's registration/state and public spectator lines. It has no true opposing private roster, original native RNG or real Battle object. The main process maps its returned semantic slate to the exact own-request offered **raw** command, preserving native target aliases. A monotonically increasing decision ticket and acceptance deadline reject stale or late results; the scripted fallback exists before worker launch, and timeout delivery does not await worker teardown. Cold setup in the local worker controls took up to 1.96s. There is no universal latency guarantee on other computers (especially synchronous public preparation or OS scheduling). The experimental actor is never silently substituted into the old trainer.

The direct research adapter and archived first-attempt evidence are in `../meta_actor_next/`. This is an optionally qualified development port of a frozen model; no new training, claimed esports superiority, or promotion from a larger search architecture. In the historical oracle-menu-constrained 7aa Fire Boost experiment the actor completed 144/144 sampled decisions and 16/24 wins, matching the earlier gate-limited actor versus 11/24 for simple scripted control. Those results cannot establish clean public-information availability after the newly corrected raw-request boundary. The rosters are reused development fixtures, opponents simulated, spreads partly imputed. The new strictly own-request product smoke then completed 24/24 exact replayed games including four native restrictive Imprison updates, 85/85 actor selections and zero fallbacks; see the request-boundary evidence for timings and limitations. This is principally an availability/mechanics result.

## Reproduction gates

```sh
node --test --test-concurrency=1 research/meta_ui_next/controls.test.cjs research/meta_ui_next/fireboost.test.cjs research/meta_actor_next/worker-controller.test.cjs research/meta_ui_next/request-boundary/controls.test.cjs research/meta_ui_next/request-boundary/directed-ui.test.cjs
node research/meta_ui_next/campaign.cjs
node research/meta_ui_next/completed-example.cjs
# A real locally installed Chromium browser and Playwright driver are required for this QA check:
python research/meta_ui_next/browser_check.py
```

The preserved earlier native migration, proof-hydration, reserve-support and marginal tests are in the corresponding research directories and included in the new CI steps. Windows CI also executes the actual four new launchers; Linux uses their equivalent native commands. Browser check verifies actual refresh and monotonic snapshots at 390px, no horizontal overflow, remote requests or controls, for Garchomp-Z and Commander. Local browser unavailable in this development container; the hosted cross-platform/browser matrix is a separate required verification gate, not passed by inference from the Node tests.
