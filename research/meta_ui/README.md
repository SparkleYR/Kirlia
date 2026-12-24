# Kirlia · M-D practice viewer

A passive local HTML page follows **a new native M-D doubles simulation**. No dashboard, setup form or extra buttons. Registration evidence supplies plausible opponent sets; a revealed fact beats the prior, and a set missing from the sample is **not** legally impossible. This branch does not know the opponent’s hidden team, and does not claim to beat other VGC engines.

**On Windows with the pinned M-D simulator already installed:**

- Double-click **Watch meta practice.cmd** for a hands-free battle. The registrations in the practice fixture are public and reused here, not independent measures of strength.
- Double-click **Play meta practice.cmd** to control the Student seat. Keep the HTML and terminal open side by side: select the bring/order, actions, targets and replacements in the terminal. Type `quit` instead of a choice to stop.
- If the page doesn’t open automatically, open the printed `battle.html` path in your browser. A file manager/editor preview may not honor automatic refresh. No web server or Internet connection is used during practice.

In a **fresh checkout** with Node 22.18+ (Node 24 recommended), Python and Git, install the project dependencies and pinned simulator first:

```powershell
npm.cmd ci --ignore-scripts
python tools/setup_simulator.py --regulation M-D
```

The public actor bundle is part of the repo, not a user-provided weight file. The arena uses the existing stock public actor to play moves (stock preview and deterministic replacement logic); the new meta engine explains possibilities. An explanation is **not** a stronger replacement action policy.

### Reproduce and verify

From the repository root:

```sh
# Default: two simulated seats. Every run has its own output directory.
node research/meta_ui/arena.cjs --open

# Fixed demonstration: the opposing event-05 registration leads Garchomp + Whimsicott.
node research/meta_ui/arena.cjs --seed 121 --garchomp-example --pace-ms 0

# Export a standalone no-network playback from a newly run verified complete example.
node research/meta_ui/completed-example.cjs

# UI and native/DOM controls; requires the pinned M-D simulator and both meta data files.
node --test research/meta_ui/controls.test.cjs
```

The fixed demo lead order is a teaching exercise, not an estimated tournament opening frequency. The two branches in the T1 analysis (evolve now or stay base) do not depend on which stone the actual simulator assigned. Verification replays the actual choices in a fresh native battle and requires the same public transcript. This is deterministic replay verification using the same simulator, **not** independent validation of the simulator’s mechanics. The timed demo bots can make different decisions under CPU contention; matching a particular archived transcript is not a product requirement.

A separately optional local browser QA check (not needed to use Kirlia) is `python research/meta_ui/browser_check.py` with Playwright and a Chromium browser; use `CHROMIUM_BINARY` for a specific local executable. It exercises real file-URL refresh on a 390px viewport, checks monotonic revisions and completion, and rejects HTTP(S)/WS requests made by the page. It is not evidence of verification on a user's Windows machine.

### What crosses the boundary

Only the spectator-filtered public native protocol, the student's own registration and that seat's required decision menu reach the analysis engine, with a **separate** native runtime for counterfactuals. The UI is written in place atomically. Every new request clears the old forecast before computation; a failed phase displays uncertainty, an observed replacement/wait never inherits the previous move forecast. The footer records when the snapshot was written. If the process or PC is forcibly killed, the last file can remain on disk; it is no longer live.

The simulator writes `out/meta-practice/battle-*/battle-public.json` only after completion and successful command replay. The export contains public spectator lines, format provenance, the public transcript hash and outcome; no teamsheets, private requests, seed or submitted choices. The optional HTML example replays already rendered public-state explanations of one complete training match, not a new simulator in the browser. With scripts disabled or reduced motion requested, its phases appear in reading order. The default running page contains no scripts.

There is **no** phone, OCR, socket, clipboard, arbitrary local file/URL, match upload or simulator-state endpoint. It cannot watch a separate game, and is not for active ranked or tournament assistance. A public metagame sample and correct turn-order explanations are not evidence of a win-rate improvement.
