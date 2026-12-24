# Offline M-D registered-set forecast engine

This is the mechanics engine behind the separate, read-only student practice
view. Its purpose is to explain uncertainties **before a locally simulated
turn resolves**. It is not a competitive action policy or a system for
observing an external match. No network, phone capture, OCR, live-game source,
simulator control commands or automated Pokémon selection are in this module.
It doesn't read a replay's later turns, the active simulator Battle, the
opponent request, opposing party, RNG or a training label. Tests and latency
driver are separate from the engine.

## Inputs and calculations

`analyze({publicLines,ownRegistration,ownRequest,seat,owner,prior})` takes the
native spectator-channel prefix, one side's registration/current request, an
unused pinned M-D simulator runtime and a static event-set catalog. The
controller owns the current battle separately. Split and request protocol
entries and an incorrectly identified request side are rejected. This is a
local integration contract, not an authenticator for arbitrary external data.

* A tournament registration is a linked *item, native ability, nature and
  moveset*, not four independent usage marginals. The engine filters rows
  against public moves, items and form evidence. One candidate registration
  can have distinct *defer Mega* and *evolve now* branches; those branches do
  not double its count. Stone possession does not confirm execution. A spent
  Mega slot blocks new transformations; a revealed form is no longer guessed.
* Native M-D Dex and simulator, commit
  `362d3972f02ecc7a1cf69de7d4415e37754202df`, build isolated positions.
  Native stat-point formula, item and ability hooks, field, boosts, status,
  form change and redirection determine conditional results. Native Speed
  means the effective stat *before* bracketing or reversing by Trick Room.
  Exact own-sheet Speed is compared to opponent bounds. Unknown Speed points
  are swept 0–32 with the registered nature; unknown nature uses the native
  positive/negative-Speed endpoints. Ordinary integer ties are retained; an
  eligible own Mega is compared independently. Both activation orders of two
  Megas are included in Speed contexts.
* For illustration, modest Garchomp with Garchompite Z has base-form Speed
  122–154 before evolving and 171–203 as Mega Z with unknown Speed points
  and no other modifiers. At 18 points Mega Z ties 189; at 19 it exceeds
  189. The **base stats** for regular Garchomp/ordinary Mega/Mega Z are
  102/92/151, not 122/112/171, which are neutral zero-point *battle* stats.
  Different registered natures change these endpoints. A registered Scarf
  is a mutually exclusive item hypothesis, not a multiplier on Mega Z.
* Native low/high noncritical damage rolls are calculated on independent
  clones of each synthetic state. Type/move hooks, absorption, Armor Tail,
  grounded Psychic Terrain, spread masks, redirection and availability matter.
  A swallowed Commander passenger has no independent target or action; the
  pinned engine's target list determines the native spread modifier.
* When opposing points are unpublished, ordinary direct damage tests legal
  endpoint configurations (66 total, up to 32 per stat), stressing relevant
  offense or HP/defense; natures are retained where recorded. On some
  nonstandard damage families only a labeled example or no projection is
  returned. These are **samples, not proven absolute mathematical bounds or
  KO probabilities**. A first-move example can become invalid after the HP
  of a Dragon Energy attacker changes. Bulks, accuracy, prior action, switch,
  continued Protect and coordinated replies matter.
* Where supported, describe conditional Helping Hand plus partner spread
  damage, Tailwind timing, Trick Room's bracket, Fake Out opportunity, repeated
  guard chance, and joint Protect. These examples do not multiply unrelated
  relative move weights into joint-action probabilities.

## Scope, eligibility, and abstention

All compatible catalog hypotheses are retained in the machine result. Speed
is evaluated per unique native Speed context (one compatible sourced partner
per focal set, not all possible pairs). The damage panel tests at most four
representative compatible two-slot worlds, prioritizing different forms, and
one additional own-Mega scenario. Pairing two legal event sets does **not**
establish that they appeared on the same tournament registration. If a
partner is not covered, a partial Speed entry names that omission and no
complete double-battle damage world is shown. Lack of a sourced set is
unknown, not proof of illegality. This prevents a missing meta entry from
being silently replaced with a generic set.

Unmodeled or incomplete: perfect opponent policy, opponent switch/target
probabilities, exact spreads absent from sheets, future moves before damage,
HP-bar rounding, damage cap/sash/substitute/disguise effects on actual lost
HP, all two-turn lines, multihit, most variable/retaliation moves, flinch,
crits, complete PP/chaining/rare volatile history, universal recognition of
indirect called moves/copy/transform and unusual form/ability interactions.
State-dependent or atypical order (e.g. Quick Claw/Stall) can override a
same-priority Speed comparison. The UI must label sample percentages, not call
them a KO forecast. Unknown/declined/unsupported should remain visible.

## Tests and timing

With the pinned M-D native simulator and linked static catalog installed:

    node --test tests/js/meta-engine.test.cjs
    node research/meta_engine/latency.cjs

To require the native runtime rather than skip when it is not installed, set
`KIRLIA_REQUIRE_MD=1`. Controls cover native Modest Z/base/regular Mega and
Scarf, double-Mega order comparison, exact point crossover, paralysis,
Tailwind and Trick Room, Helping Hand Dragon Energy vs Fairy, real ability
and held-item interactions, suppressed ground priority/Armor Tail, Fake Out
arrival, a 1/3 second Protect, Mega + Snow, Levitate, Commander, Unburden,
lack of sourced sets, replacements, completed states, and two different native
matches with identical public prefixes but different opponent item, spread
and RNG producing byte-identical forecasts (wall time excluded).

`latency.json` is CPU time-to-result by local wall clock, not device latency,
deadline reliability in arbitrary hardware, or a win-rate study. With process
CPU affinity restricted to one core, four complete local rule-policy
exhibitions against the first four prespecified recovery tournament rosters
(19 turn requests, neither driver's move chosen by this forecast engine)
all returned Speed and damage. Median **342 ms**, nearest-rank p95/max
**1,288 ms**. First process/native dependency load isn’t included; the first
forecast on each board is included. The raw record includes all phases, host
and native revision. No implication of competitive superiority follows.
