# Kirlia: public postgame opponent-reply coverage

## Evidence and scope

Source: four complete public Pokémon Showdown Regulation M-D replays, selected and hashed in `tests/fixtures/competitive/md-external-smoke-20261222.json` (index snapshot and strict upload cutoff, unique visible rosters against the shipped priors and synthetic panel; not proof of independence from all training data). Public index: <https://replay.pokemonshowdown.com/search.json?format=gen9championsvgc2026regmd>. No private phone recordings, true hidden opposing builds, player names or private training data were used in this report. This is a small offline postgame diagnostic, not a representative strength benchmark.

From the repository root, with the manifest-matching public logs available to the auditor:

```sh
node tools/audit_public_reply_cutoffs.cjs --scope both --max-later-per-game 1 >out/public-reply-cutoffs-both.json 2>out/public-reply-cutoffs-both.err
```

The run completed successfully, with empty stderr. Each prediction used only the public prefix preceding the actions being graded: earlier observations, public preview and an inferred opposing set. The stock reply screen was evaluated at depth 1, one inferred world, at most 8,192 simulator `Battle.choose` calls. Opposing execution labels were graded afterwards; the eventual winner and hidden set were not inputs. Exact action identity means acting Pokémon and observed move (or voluntary switch destination), not unobservable command or targeting intent.

## Measured coverage

| Metric | Result |
|---|---:|
| Public replays | 4 |
| Prefixes considered | 12 |
| Measured cutoffs | 7 (4 openings, 3 later) |
| Stock errors | 0 |
| Observed opposing initial-action labels | 13 |
| Represented/legal labels individually screened | 11/11 |
| Representation-limited labels | 2/13 |
| Complete represented/legal joint pairs screened | 3/5 |
| Opening joint pairs screened | 2/3 |
| Later joint pairs screened | 1/2 |
| Incomplete/censored joint pairs | 1 |
| Representation-limited joint pairs | 1 |

Two represented legal combinations were absent from the screen despite both individual moves being included: Scrafty Fake Out with Farigiraf Trick Room (opening), and Regieleki with Mega Froslass both using Protect (later). The missing individually observed Dondozo Body Press and Regidrago Protect were absent from the inferred set: these are representation limitations, **not** demonstrated pruning errors. Four candidate later prefixes were excluded because the public adapter could not reconstruct Commander interaction; one lacked sufficiently consistent explicit active HP. The later selection used the earliest eligible cutoff per game, not hindsight-selected errors.

| Observed reply class | Observed cutoffs | Legal class present in inference | Class present in screen |
|---|---:|---:|---:|
| Pivot | 1 | 1 | 1 |
| Guard | 3 | 2 | 2 |
| Coordinated guard | 3 | 2 | 2 |
| Double guard | 1 | 1 | 0 |
| Speed control | 1 | 1 | 1 |

Classes can overlap. Class coverage does not imply exact joint coverage, and neither implies a calibrated response probability. No voluntary switch occurred in these seven measured cutoffs; there is **no empirical switch-screen coverage denominator**.

## Why openings alone are insufficient

A separate postgame observation audit (`tools/audit_public_response_turns.cjs`, saved output `out/public-response-turns.json`) examined all 29 completed turns of the same four games. It counted 43 observed opposing initial actions of 56 occupied initial slots; 13 were unknown/censored (7 faint before a label, 6 unobserved/not requested). Of 27 turns with two opposing initial actors, 16 had two complete action labels. It found eight Protect actions over seven turns; five completed coordinated Protect+partner pairs, four after opening turn, of which one was double Protect and four were Protect+partner move. There was one observed voluntary switch on a later turn; seven after-faint replacements and one pivot follow-up were treated separately, not as voluntary switching. Opening-only observations contained zero voluntary switches and one coordinated Protect pair. These whole-game counts are observations, not stock-screen misses: no pre-action prediction exists for every turn.

## Interpretation and next step

This shows a concrete joint-response diversity gap: individual move coverage was complete in the represented observations, yet two jointly legal, executed combinations were not in the screen. It separately shows that inferred prior set coverage matters. It does not establish that either issue cost a battle, that broader joint screening improves win rate, or that the same numbers hold with a full multi-world phone forecast. The four games share a single public source, and censored or unrepresented commands cannot be treated as negative examples. Do not change default scores or claim calibrated probabilities on this evidence alone.

A useful next controlled experiment is to reserve a fixed reply budget for coordinated defensive or speed-control patterns, compare against stock with identical forecast worlds and compute budgets, and measure exact/class coverage and paired terminal outcomes on a newly frozen external replay panel. Include eligible later turns with confirmed voluntary switches and distinguish unknown destination, representation failure, and actual screen omission. Publish accuracy and latency alongside any measured outcome change.
