# Are terminal decisions actually recoverable?

**On the known development battles, widening the terminal shortlist was not the demonstrated answer.** The first native-menu tractable, completed racing fork for each roster/seat gave eight boards. The actual frozen actor won 8/32 checked native continuations. Replacing it with the best training-seed root from its existing three-entry slate also won 8/32. Looking at **every native legal root** (6–8 per board) before selecting on training seeds still gave 8/32. Even the unfair hindsight maximum on the four check cells per board reached just 10/32. Those two extra wins came from one mirrored position on turn 8; a command already in its three-entry slate scored 0/4 on selection cells, 1/4 on check cells. The other six boards offered no checked improvement. Full sweep: 416 complete native continuations; these observations have four rosters, not 416 independent samples.

This is a reopened, outcome-conditioned *development* archive, not the sealed league or an estimate of a perfect-policy ceiling. Our conditional upper bound is relative only to the fixed opponent and continuation policies, seed grid and menu on those positions. We specifically selected previously **completed** race grids with tractable menus; missed windows, earlier turns and larger menus may differ. Realistic next experiments are earlier possible forks, true replacement choices and exact reporting of which cases can be supported, rather than weakening the dominance threshold based on these results.

## Directed tests

Native worlds are artificial; all roots and continuations are actually played to terminal. Four ordinary-move tests start the race with a deliberately poor human-specified anchor, not the trained actor, and feed it the supplied scenarios directly. It changed that anchor on **all four**, and selected an alternative winning 8/8 in the independently seeded check cells where the planted anchor won 0/8:

| Board | Planted action | Racer alternative | Important qualification |
|---|---|---|---|
| Garchomp vs Levitate Rotom-W | Earthquake | Dragon Claw aimed at Rotom | Examples verify the native matchup, not a new Garchomp policy. |
| Last Trick Room turn | Torkoal Protect | Earth Power | Waiting expended the remaining slow-first turn. |
| Repeated Protect | Heatran Protect again | Flash Cannon | Anchor won 8/8 nomination cells yet 0/8 check cells; two seeds per split are *not* calibrated odds. |
| Commander endgame | Primarina Hyper Voice | Protect | Moonblast also won; a single timed Protect can work. We did not show that repeated Protect or any single move always works. |

Original forced replacement control did **not** test a meaningful winner decision: both active slots were vacant with two living reserves. Both permutations won 8/8. A first attempt to reach that state requested an already unavailable Fake Out, stopped before scoring, and was corrected to a legal preceding attack without changing the defined board or evaluating alternate replacements.

**Genuine lone-slot follow-up:** Heatran lives in the other slot, so Primarina or Salamence can enter but not both. On the pre-frozen test board the existing replacement rule selected Primarina in both hidden-item worlds: 0/8 wins on check cells. Sending Salamence instead won 8/8. Both results replicated the nomination cells. The racer's ordinary-move gate cannot change either forced switch. A Fairy's immunity is a real local advantage; it is not a substitute for simulating the complete two-opponent position and reserve order. This one manufactured case is a useful failing test for future replacement policies, **not** evidence that sending Salamence instead of Primarina was correct in a particular real match or that Kirlia's aggregate replacement win rate is poor.

416 native directed continuations. See exact enumerated work in [summary](summary.json); rerun with the included [frozen ordinals](PROTOCOL.md) and [archive criteria](ARCHIVED_FORKS.md). All cells (including outcome-insensitive ones), legal commands, fixed responses, seeds, and timed race call counts are in [compressed evidence](evidence.json.gz). No gameplay logs supplied by a user appear here.

From an integrated research tree that contains the frozen terminal_race prototype and pinned M-D runtime (Node; no network):
```sh
node research/terminal_drills/evaluate.cjs out/drills-local.json
node research/terminal_drills/archived.cjs research/terminal_race out/dev-forks-local.json
```
Set KIRLIA_DEV_RACE to the absolute path to the frozen race.cjs if testing across separate local checkouts. Build guards never enable this as the practice default.
