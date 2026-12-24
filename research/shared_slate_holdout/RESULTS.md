# Public student: independent M-D tournament registration test

**Result: do not promote.** Training-side calibration rejected the challenger, so the normal experimental trainer keeps the actor. We also honored the preregistered fixed-margin diagnostic and played 192 complete, independently command-replayed native games (96 matched pairs). Both arms went **73–23 (76.04%)**; every one of the 96 paired command trajectories and public transcripts was identical. The diagnostic changed **0 of 561** focal decisions. This is evidence of abstention on these matchups, not a strategic win-rate gain or proof of strength against humans.

The median predicted advantage used by the challenger to decide on a change was zero, the 95th percentile was 0.0191, and the largest was 0.0461, below the frozen 0.05 threshold. All 561 readouts completed and were supported; none failed or arrived late. The experiment did not lower the threshold in response to these scores.

| Focal policy | Actual W/L | First answer p50 / p95 | Final raw p50 / p95 | Fallbacks / timed-out focal decisions | Reported policy native calls | CPU sec/game |
|---|---:|---:|---:|---:|---:|---:|
| Frozen actor | 73/23 | 72.9 / 232.3 ms | 73.1 / 233.0 ms | 0 / 0 (of 561) | 1122 | 4.08 |
| Actor + rejected student (diagnostic) | 73/23 | 74.0 / 232.3 ms | 86.2 / 260.2 ms | 0 / 0 (of 561) | 1122 | 4.14 |

Independent verifiers replayed all 192 matches, checked all 3,346 submitted native commands and reproduced all 561 public student readouts from the original turn context.

Each decision including native menu preparation had the same 3s wall budget, one pinned CPU, 480 native policy-choice cap. Generic fallback choices count in wins. Extra diagnostic scoring took a median 9.9ms and p95 31.2ms, without a single changed command; medians and percentiles of different distributions are not additive. Both arms: 38/48 vs the public actor, 35/48 vs independent search; seats 1/2: 36/48 and 37/48; seed/bring orders: 38/48 and 35/48. Opposing independent search used generic legal fallback in 37/308 decisions per arm (12.0%); the reference actor had none in 253. This constrains the interpretation of the raw 76% rate.

**Uncertainty.** Actor-to-diagnostic net 0 points; 0 improved/0 worsened/96 equal first attempts. Both samples had the same action trace on every seed, not merely identical scores. Across 12 distinct event registrations and 12 distinct organizers, paired registration resampling 95% interval [0,0] percentage points, leave-one-out [0,0], exact two-sided sign-flip p=1. The bootstrap degenerates because all observed paired differences are zero; it is **not** a zero-width bound on behavior in future games. Each registration contributed eight combinations; the sampling unit is the registration, not 561 decisions. The small purposive panel, fixed player six and only two simulated policies cannot justify a general competitive claim.

### Per registration

| Public registration | Entrants | Finish | Both arms (wins/8 each) |
|---|---:|---:|---:|
| [[$80] Donuts Grand Championship Qualifier #1](https://play.limitlesstcg.com/tournament/6b020ccde0b5cca158bbacdc/player/mariosr/teamlist) | 152 | 6 | 8/8 |
| [Alpensee Tour (Reg M-D) #88](https://play.limitlesstcg.com/tournament/6afff3f6e0b5cca158bb96d1/player/deluludondozo/teamlist) | 128 | 6 | 4/8 |
| [GLORY OF CHAMPIONS #4 - REGULATION M-D](https://play.limitlesstcg.com/tournament/6b240ad7d3a8bbad6366be01/player/darthglacies/teamlist) | 97 | 2 | 4/8 |
| [[Shiny Rillaboom to 1st] The Grim Challenge #15](https://play.limitlesstcg.com/tournament/6b16c9a913afd1a674545fdf/player/quanxi/teamlist) | 76 | 8 | 4/8 |
| [Sheep Cup#16[Reg M-D](TWD600 to 1st)](https://play.limitlesstcg.com/tournament/6b0698daada8eea1c94d233d/player/edward0516/teamlist) | 74 | 5 | 8/8 |
| [London Corviknights VGC Weekly Tour 25! (Reg M-D)](https://play.limitlesstcg.com/tournament/6aeb39360c463890f304b1c9/player/erinus/teamlist) | 64 | 3 | 4/8 |
| [VGC Indigo League #9 (Prize: Shiny Heatran)](https://play.limitlesstcg.com/tournament/6b0ae445ada8eea1c94d4ca6/player/taccat/teamlist) | 60 | 4 | 6/8 |
| [VGC Trainer School; champions M/D #1](https://play.limitlesstcg.com/tournament/6b0cca30ada8eea1c94d5c1d/player/nullith/teamlist) | 57 | 7 | 6/8 |
| [Wolfey Patreon Tournament - Pokémon Champions #6](https://play.limitlesstcg.com/tournament/6b171d6613afd1a6745463e2/player/squib/teamlist) | 56 | 3 | 7/8 |
| [HeroicTitan’s VGC Battle Arena](https://play.limitlesstcg.com/tournament/6b17385210f9412be58b825a/player/profskarmoryyt/teamlist) | 54 | 4 | 6/8 |
| [RookideeVGC Qualifier\| Prize Shiny Dondozo](https://play.limitlesstcg.com/tournament/6ac16df185920e4d25363417/player/serper/teamlist) | 53 | 6 | 8/8 |
| [Mons at Noon - #1 - $10 Prize!](https://play.limitlesstcg.com/tournament/6b0ce453ada8eea1c94d5d7f/player/magic_rana/teamlist) | 51 | 3 | 8/8 |

### Per archetype and mechanic

Each is the win score in **both** arms. Tags overlap and describe a registration of six, not necessarily the four brought or the moves used. Legacy exact/core tags: defense 4/8, priority 36/48, redirection 6/8, sand 4/8, setup 12/16, snow 12/16, trickroom 41/48. Broader registered options: Aurora Veil registered 8/16, Rain setter registered 12/16, Snow setter or Mega Froslass registered 12/16, Sun setter or Mega-Y registered 12/16, Tailwind registered 37/48, Trick Room registered 45/56. No Commander pair, dual screens or exact Whimsicott+Regidrago/Pelipper+Archaludon core qualified. No results for absent archetypes.

### What the study holds constant

12 public top-eight registrations, 51–152 competitors, across 12 separate M-D events. Source frame: 248 completed-index rows, 161 dated/size-qualified entries, 28 new source events retained for inspection, 12 disjoint registrations meeting legality and published-sheet criteria. Species, moves, items, nature and ability are public; stat spreads are deterministic imputations. All 180 possible opposing base-species fours are distinct both within the panel and from all 1,920 possible fours in the new synthetic teaching corpus. Public actor inputs contain only own sheet/menu, visible game state and exact public battle prefix; no future RNG, private simultaneous choice or hidden opponent sheet was provided. Separate clone for every policy/menu. Preview and replacements are deliberately controlled rather than learned. This is higher-level team composition provenance, not play by those human registrants.

### What to change next

This trial cannot tell us whether a genuinely chosen student override was beneficial; there were none. The model was not blocked by timing, missing input or a missing simulation call. Test the next hypothesis on **new development data**: collect independently paired complete outcomes for the actor and the specific alternative that a public model finds promising, stratified by tactical reason and adverse opponent reply. Check why gains are shrunk below threshold on groups where the teacher confidently disagrees. Compare an interaction-aware, confidence-calibrated policy to the present model on **new calibration groups** first. Do not tune on these 12 now-used events, loosen the margin to manufacture changes, or deploy the hidden-information teacher.

[Prospective protocol](PROTOCOL.md) · [Source and replay instructions](README.md) · [Model and source seals](seal.json) · [Full outcome and latency tables](summary.json) · [First-fork audit](first_forks.json) · [Independent native verification](independent_verification.json) · [Complete first-attempt commands and telemetry](first-attempt-games.json.gz).
