# Kirlia project and freshness audit

> Historical baseline captured before implementation work. For the subsequent
> runnable VGC milestone, see [current implementation status](IMPLEMENTATION_STATUS.md).

**Audit date:** 28 October 2026, Asia/Calcutta.<br>
**Repository:** private `SparkleYR/Kirlia`, branch `main`.<br>
**Starting commit:** `91770373576f824995aa22dce2c1f8c1f4507946`.<br>
**Product decision:** prioritize VGC Doubles, per the user during this audit.

## Assessment

Kirlia is an early research prototype, not a functioning competitive assistant.
Its repository was committed today, but its design and generic data baseline are
about four months old. The larger problem is incomplete and mismatched mechanics:
even an updated generic Pokédex would not make it a Champions VGC simulator.

The first update adds source provenance, reproducible reference acquisition,
integrity tests, attribution and a VGC-specific implementation roadmap. It does
not declare the engine compatible with current Champions or silently regenerate
its database from incompatible inputs.

## 1. Versions and chronology

| Layer | Observed state | Meaning |
|---|---|---|
| Git checkout | One initial commit, dated 28 Oct 2026; `git pull --ff-only` already current | Recent upload does not establish recent implementation |
| Package | `pyproject.toml`: `0.1.0`; no GitHub tags/releases returned | Prototype package version; no evidence of a released V1 |
| Design | Plan v1.0 dated 18 Jun; progress last updated 24 Jun | 132 and 126 calendar days old respectively |
| Repository description | V1 expected 27 Jun | Deadline is 123 days past; no release evidence supports it |
| Game version encoded in engine/data | None | Cannot honestly assign it a supported Champions patch |
| Verified current Switch patch | 1.2.2, released 7 Oct 2026 | Current target verified from Nintendo, not inferred from local code |
| Current ranked regulation | M-C, 9 Sep 02:00 UTC through 2 Dec 01:59 UTC | Baseline predates this regulation by 84 days |
| New upstream reference | Showdown `1242c1e2d9763ba5b85d33f13aecb89bae19ae3d`, 27 Oct | Immutable source reference checked during this audit |

The baseline date in the M-C row is 17 June. The regulation itself has been active
49 calendar days at the audit date. Game client version, regulation, monthly
ranked season and simulator revision are different identifiers and must be stored
separately. Mobile client version parity was not independently verified.

Primary sources: [Nintendo patch history](https://www.nintendo.com/de-de/Support/Kaufe-und-Mitgliedschaften/Spiele/Aktualisierung-von-Pokemon-Champions-3079895.html),
[official M-C announcement](https://champions-news.pokemon-home.com/en/page/816.html),
[official September maintenance changes](https://champions-news.pokemon-home.com/en/page/817.html).

## 2. Exact source provenance and age

All six bundled TypeScript files, after CRLF normalization, have the same Git blob
hashes as their paths at Showdown commit
[`665f507b482364296086b8558b1454522d8341e8`](https://github.com/smogon/pokemon-showdown/commit/665f507b482364296086b8558b1454522d8341e8),
dated 17 June 2026. That establishes a coherent matching snapshot **133 days old**.
It does not prove the original download date or that this was the exact checkout
used by the original author. That information was never recorded.

| Bundled file | Matching historical file change | Current file's latest change at audited HEAD | Same content now? |
|---|---|---|---|
| `abilities.ts` | 17 Jun 2026 | 18 Oct 2026 | No |
| `items.ts` | 15 Apr 2026 | 18 Oct 2026 | No |
| `learnsets.ts` | 24 May 2026 | 1 Sep 2026 | No |
| `moves.ts` | 17 Jun 2026 | 23 Oct 2026 | No |
| `pokedex.ts` | 17 Jun 2026 | 17 Oct 2026 | No |
| `typechart.ts` | 26 Feb 2025 | 26 Feb 2025 | Yes |

Older file-change dates alone do not mean stale content: the type chart is an
example of an old file that still matches upstream. Conversely, a new download of
the generic files would still omit the game-specific layer.

The repository contains no Champions overrides. Upstream has eight files under
`data/mods/champions/`: abilities, conditions, formats-data, items, learnsets,
moves, rulesets and scripts. They supply changed move values and availability,
ability behavior, legal content, stat calculation and PP rules. Callback functions
are part of the simulator's mechanics; stripping them to JSON cannot reproduce
their effects.

Machine-readable evidence: [source comparison](source-audit-2026-10-28.json) and
[legacy manifest](../data/source_manifest.json). Reproduce the coherent snapshot
check with:

```shell
python data/manage_sources.py compare --ref 665f507b482364296086b8558b1454522d8341e8
```

The new acquisition command stages generic files together with all Champions
overrides, `config/formats.ts` and the upstream license. The snapshot staged during
this audit contains 16 hash-verified files at the audited October revision under
`out/showdown/1242c1e2d9763ba5b85d33f13aecb89bae19ae3d/`.

## 3. Database findings

| Table | Rows |
|---|---:|
| Pokémon | 1,289 |
| Mega evolutions | 91 |
| Moves | 864 |
| Learnset pairs | 85,544 |
| Items | 497 |
| Abilities | 310 |
| Type matchups | 324 |
| Natures | 25 |
| Seasons / legal Pokémon / legal items / banned moves | 0 in each table |

`PRAGMA integrity_check` returned `ok`; `foreign_key_check` returned no violations.
An independent rebuild into `out/audit/rebuilt.db` reproduced all eight populated
table counts. Bidirectional SQL `EXCEPT` comparisons also matched every row across
all twelve tables. Those are generic data-consistency results, not Champions legality
or mechanic correctness. National-Dex-scale counts must not be advertised as a
legal Champions roster. Some newly legal Mega forms already exist in the database;
their presence does not establish their eligibility or correct implementation.

Concrete mismatches with the September patch:

* The DB still gives Politoed **Pound** and Archaludon **Metal Burst**. The official
  patch removed these. Mirror Coat is also listed in the official removal notice;
  it was not present for Archaludon in this DB query.
* **Wish** and **Strength Sap** have generic `pp=10` in the DB. The official current
  battle PP is 8, after a reduction from 12. Upstream's Champions move overrides
  and `scripts.calculatePP` must be applied together; substituting a generic
  mainline PP multiplier is insufficient.
* Learnset import discards learning-method/generation information and includes
  every move key it can match. This cannot establish current Champions learnsets.

The database has no source-revision or game-version metadata. IDs are generated
from iteration order. C++ hardcodes Struggle as **736**, which happens to match
this database, and Adaptability as **1**, which also matches this database. A
refresh can change these identities and silently break mechanics. Resolve stable
upstream IDs or names before any data refresh is made active.

The parser strips JavaScript/TypeScript functions. It stores some declarative
effects but not the behavior of executable callbacks. Its output is a partial
mechanics projection, not an exported Showdown simulation engine. Rebuilding is
also destructive to the chosen output path and is not an atomic replacement.

SQLite `-wal` and `-shm` files were tracked. They are transient runtime state,
not suitable source artifacts; this update removes the sidecars and ignores them.
The main tracked database is unchanged.

## 4. Architecture and implementation reality

| Component | Source evidence | Practical assessment |
|---|---|---|
| Static data | Schema, parser, generic DB | Works as a legacy import; no verified game legality |
| Battle core | C++ damage/turn/switch/hazard code | Partial Singles simulator; no demonstrated Champions parity |
| Python bridge | pybind11 bindings | Incomplete construction/safety interface |
| Gymnasium environment | Real 190-feature encoding and reward methods | Not usable for valid training with current reset |
| Actor/critic | PyTorch transformer and policy/value heads | Forward architecture only, no trained artifact |
| RL pipeline | Two PPO iterations, fixed move-0 opponent | Smoke scaffold; no self-play/checkpoint pool or evaluation |
| ISMCTS | Three comment-only C++ files | Not implemented |
| Belief tracker, Nash solver, drafter | No implementation files | Not implemented |
| Meta scraper, service and UI | No implementation files | Not implemented |

### VGC is an architectural change

`SideState` contains exactly three Pokémon and one `active_index`. `Action`
contains one move/switch index and no acting slot or target. Turn resolution runs
exactly one action per side. This models a Singles battle skeleton, not a VGC turn.
VGC needs selection of four from a preview roster, two active slots, an action for
each active Pokémon, target legality, spread moves, ally interactions, redirection,
simultaneous replacements, and team-sheet information rules. Simply increasing
the array size would produce an invalid simulator.

At the pinned upstream revision, the corresponding format is
`[Gen 9 Champions] VGC 2026 Reg M-C` (ID `gen9championsvgc2026regmc`), with a separate
Bo3 format. Its configuration uses `champions`, Doubles, Flat Rules, VGC Timer and
Open Team Sheets. These tournament information rules differ from an unspecified
closed-sheet ladder. The exact event's rules must accompany every dataset and
evaluation. See the upstream [format definitions](https://github.com/smogon/pokemon-showdown/blob/1242c1e2d9763ba5b85d33f13aecb89bae19ae3d/config/formats.ts).

### Engine correctness gaps

* Mega Evolution changes flags only. It does not change species, stats, types or
  ability, nor validate a compatible stone.
* Move effects use a small set of substring matches against JSON. Protect exists
  in data but has no execution behavior. Drain, ordinary recoil, healing,
  secondary effects and many move/ability/item interactions are absent.
* Sleep, freeze and full-paralysis action prevention are absent from move execution.
  Accuracy ignores accuracy/evasion stages; critical chance ignores move-specific
  critical ratios.
* Screens can be set but are not applied to damage or decremented. Sticky Web is
  represented without a complete effect path. These fields do not imply support.
* Weather has Hail rather than a verified Champions snow implementation. Weather
  duration is decremented before residual checks, creating a final-turn concern
  that needs differential tests against a reference simulator.
* Replacements are automatically selected as the first alive bench Pokémon rather
  than chosen by the player. This changes strategic decisions even in Singles.
* Damage uses a simplified floating-point modifier sequence. Choice item attack
  boosts are applied late to damage rather than to the attacking stat; exact
  rounding, abilities and Doubles spread/screen modifiers require reference tests.
* No validation protects all direct C++ indexes or zero defense values. Python
  array setters copy a fixed count from input vectors without length checks.
* Both teams fainting awards side 1 under `get_winner`; there is no explicit draw
  policy. A shared RNG singleton is not a per-battle deterministic RNG stream.

Some old plan bug entries are themselves stale: PP fields, Struggle, stat-stage
arrays, hazard application, real observations and rewards have been added. The
critical-hit stage filtering also occurs in `compute_damage` despite an unfinished
comment in `apply_stat_stage`. Audit the executable code rather than counting old
TODO rows or relying on percentages such as “engine 90% complete.”

### Learning and information model

`reset()` creates an empty `BattleState`; it does not build populated teams or
calculate stats/PP. Such a state is terminal immediately. Missing native bindings
are silently tolerated in construction, but `step()` still accesses `kirlia_py`.
There is no proper initialization, invalid-action rejection, game-length truncation
or C++ RNG seeding through Gymnasium's seed.

The 190-feature length is internally correct: six Pokémon × 29 fields + twelve
side fields + four battle fields. However, the encoding omits active indices and
Mega availability while exposing complete opponent Pokémon data. A masked action
vector does not repair the missing information-state definition. A no-action
mask is replaced by all ones, marking impossible actions legal.

The transformer receives a single token containing the entire flattened state.
Its self-attention cannot learn interactions between separate Pokémon/entity
tokens because those tokens do not exist. Integer IDs are treated as continuous
magnitudes. `rllib_model.py` retains a 154-feature fallback and does not reliably
handle every raw Dict observation-space form. Neither network scaling nor more
PPO iterations will fix the state, rules or information issues.

There are no trained weights, evaluation results or exploitability measurements.
Claims that PPO/FSP/ISMCTS yield an optimal mixed strategy or converge to a Nash
equilibrium are design ambitions, not established properties of this implementation.

## 5. Dependency and tooling age

There is no lockfile or recorded installed environment. Lower bounds are not pins:
`torch>=2.0` does not establish that Torch 2.0 was used. The reproducibility problem
is that a fresh install can resolve to a very different, untested API set.

| Dependency | Declared | Current release checked on 28 Oct | Assessment |
|---|---|---|---|
| [PyTorch](https://pypi.org/project/torch/) | `>=2.0` | 2.14.1 | Floor admits an old 2023 API baseline and all later versions |
| [Ray/RLlib](https://pypi.org/project/ray/) | `>=2.6` | 2.59.0 | Code uses APIs newer than its floor and explicitly opts into the old stack |
| [pybind11](https://pypi.org/project/pybind11/) | `>=2.11` | 3.1.0 | Major-version span, no tested Python/compiler matrix |
| [NumPy](https://pypi.org/project/numpy/) | `>=1.24` | 2.5.4 | Crosses the 1.x/2.x boundary without a tested native build |
| [SciPy](https://pypi.org/project/scipy/) | `>=1.10` | 1.18.1 | Solver not implemented; dependency not exercised |
| [FastAPI](https://pypi.org/project/fastapi/) | `>=0.100` | 0.162.0 | Service not implemented |
| [Gymnasium](https://pypi.org/project/gymnasium/) | Unbounded | 1.4.0 | Must match the selected RLlib environment contract |
| [Redis Python client](https://pypi.org/project/redis/) | Unbounded | 8.1.0 | Client version is separate from Redis server version |
| [Beautiful Soup](https://pypi.org/project/beautifulsoup4/) | Unbounded | 4.15.0 | Scraper not implemented |
| [Requests](https://pypi.org/project/requests/) | Unbounded | 2.34.2 | No dataset transport/provenance pipeline originally present |
| [Uvicorn](https://pypi.org/project/uvicorn/) | Unbounded | 0.54.0 | Service not implemented |
| [websockets](https://pypi.org/project/websockets/) | Unbounded | 17.3 | No exercised protocol integration |

These are observed registry releases, not a tested upgrade recommendation. This
update does not blindly raise all minimum versions. Select a supported Python,
compiler and RLlib combination, validate it, then lock it. Ray documents the
[migration from ModelV2 to RLModule](https://docs.ray.io/en/latest/rllib/new-api-stack-migration-guide.html);
the present wrapper deliberately disables the new stack.

Build problems separate from version age:

* `pyproject.toml` references a README that was absent; this update adds it.
* Setuptools packaging has no native-extension build integration or DB resource
  packaging. The env's `data/kirlia.db` depends on current working directory.
* CMake enables testing but registers no `add_test`; `ctest` can run zero tests.
* C++ assertions disappear with `NDEBUG`. DB tests use `../data/kirlia.db`, making
  test execution dependent on working directory.
* There is no CI, dependency lock or automated Showdown parity suite.
* CMake silently skips bindings when pybind11 is missing, so a successful C++
  build does not establish a usable Python environment.
* Electron/React/Node versions in the old plan describe a future UI, not installed
  project dependencies. They should not be counted as an implemented stale UI.

## 6. Verification performed and limits

| Check | Result |
|---|---|
| Private clone via `gh`; `git pull --ff-only` | Success, current `main` |
| SQLite integrity and foreign keys | Pass |
| Existing data-layer suite | 53/53 pass |
| Legacy parser rebuild into a separate DB | Success, all twelve tables match row-for-row |
| New source-management regression suite | 11/11 pass |
| Offline legacy source verification | All six hashes match |
| Historical snapshot comparison | All six match 17 Jun revision |
| Current upstream comparison | Five changed, type chart same |
| New immutable Champions reference fetch | 16/16 hashes verified |
| Full existing Python test discovery | 53 data tests pass; env/model modules fail import because Gymnasium/Torch are absent locally |
| C++ build/tests | Not run: no CMake or supported C++ compiler found in the inspected environment/PATH |
| Training or VGC end-to-end simulation | Not validated; required implementation is absent |

The machine has Python 3.14.7, Node and GitHub CLI. No local Ray, Torch, Gymnasium
or pybind11 was detected. The local Python launcher also emitted a location
warning. New source tests use only the standard library; their temporary files
were redirected into the workspace because the sandbox's default temp location
denied writes. Current registry versions were checked through primary web sources
after direct Python/PyPI TLS requests timed out.

There are 20 actual `RUN_TEST` invocations in the C++ suite. Three files
(type chart, switching and hazards) are comment-only stubs. Neither the historical
“13/13” claim nor this source count establishes passing native tests today.

## 7. Work order

The highest-priority foundation is now in place: the legacy baseline is identified,
integrity is checkable, and current Champions reference sources can be acquired
reproducibly. The next implementation should be a tested VGC vertical slice with
resolved Champions data, proper teams/targets and parity fixtures. See
[the concrete roadmap](VGC_ROADMAP.md). Search, training and UI should follow
verified battle and information-state contracts.
