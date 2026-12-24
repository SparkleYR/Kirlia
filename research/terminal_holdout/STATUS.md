# Held outcome unavailable: qualification gates fail closed

No game using this held-out panel has been started; there is **no external competitive result** from this study. A development trial on its own sampled cases is separate. The frozen inventory of 161 public December events (≥16 competitors) yielded only nine unexposed candidate events on or after Dec 14. One advertised an extra banlist. Even assuming all nine qualified, this cannot meet the preregistered 12 different organizers for stage one and 12 further registrations for stage two.

Actual roster audit: **5 qualifying public registrations/organizers**. Among candidates checked before each event's first qualifying choice, 22 had a familiar six, 11 had a familiar four, and 3 had a familiar provider account after passing the six check. These are serial rejection counts, not a survey of all top-eight finishers. No selection based on outcomes. Comparing only new source URLs would have been incorrect. Account exclusions cover matched public identifiers from documented sources, not reliably a person's identities across providers. Five qualifying registrations by themselves are not a sufficient, independent title benchmark.

Published witness: [source hashes and collision counts](source-lock.json), [release state](status.json), [frozen protocol](PROTOCOL.md). No opponent private sheets, device information, active battle input or human match footage. Source snapshots are public organizer standings; commands below require their byte-pinned local setup:
```sh
node research/terminal_holdout/frame.cjs frame INDEX_AND_SOURCE_CACHE
node research/terminal_holdout/frame.cjs prepare INDEX_AND_SOURCE_CACHE FROZEN_TERMINAL_DEVELOPMENT_PANEL.json
node --test research/terminal_holdout/gates.test.cjs
```
Use the signed historical repository version for the past-study exclusion list; do not silently replace changed past inputs with newer ones. The comparator/learning claims are held until fresh provenance-cleared source events and all development/board criteria are available. More RNG seeds on these five do not substitute for more independent rosters. The observer forecasts in the separate 128-game study do not lift the release gate.
