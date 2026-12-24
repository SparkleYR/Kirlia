# Reconstructing legal decisions in standalone M-D practice

An Encore locks in a *move*, not the target’s most recent animation. Once a
Sneasler Encored into Fake Out is past its entry turn, its only legal **move**
can be Struggle; a trainer with a reserve may still switch. In the baseline
offline reconstruction, its first Struggle replaced its remembered last move.
Restarting Encore on that new move failed, so the next simulated menu could
wrongly offer Close Combat or Protect. This is a legal-menu defect, not
evidence that the neural weights chose to ignore an immunity.

The standalone practice actor and its optional verifier now restore the
running Encore from the trainer’s own state or a witnessed activation in the
spectator prefix. The original move and the observed order of actions determine
the projected lock and duration; uncertain durations retain endpoints. If the
move or duration cannot be established in a world, it is not passed off as a
verified Encore. Struggle is not added to anyone’s registered moves. A native
test takes Sneasler through the failed second-turn Fake Out, both forced
Struggles, and the next legal menu. A second case covers a slower Encore user,
a normal switch that releases the lock, and a missing witness.

Other mechanical checks:

- A confirmed personal guard restores both the native repeat-success counter
  and the single residual tick left at the next menu. A failure or an
  interruption breaks the chain; a stale forecast cannot reintroduce it.
  Two *recommended* Protects do not prove that two Protects succeeded.
- A swallowed Commander partner must pass. M-D Species Clause prevents a
  different form of the same Tatsugiri from also being a reserve. Ambiguous
  species identities or an inconsistent forecast are rejected rather than
  silently merged or counted as another switch. This is not a ban on Protect
  for the Pokémon facing Dondozo.
- Screens use evidence about the item at the time of placement. Aurora Veil
  normally lasts five turns including the placement turn, or eight if an
  effective Light Clay extends it. A publicly revealed Mega Stone rules out
  Clay. An unknown opposing item stays uncertain until expiry or persistence
  resolves it. A public side-end clears the screen immediately.
- After an unblocked Close Combat activates White Herb, the pinned native
  simulator clears the negative Defense and Sp. Def stages. Item loss doubles
  effective Speed only for an applicable Unburden user. The existing native
  public reducer already handled these witnesses; this change adds fixtures,
  not a new White Herb rule for phone text.

**Entry and Encore under a conflicting forecast.** An ordinary move or a
flinch denial spends a first-action opportunity. Switching out and back
restores it; elapsed battle turns are not an action count (a swallowed
Commander partner passes). An ambiguous Illusion identity reveal is neither
a switch nor proof of a spent action. When such uncertainty affects a
first-action-only move, standalone practice does not verify that world.

In native doubles, an Encored attacker may choose either legal opposing
slot on a later turn. The M-D start hook can change an already queued move
if Encore goes first; it does not pin all later moves to the previous
target. Protect can also go before Prankster Encore and block it. Spectator
tests cover both orders. For auxiliary offline worlds, proven native
moves (including a previously revealed Fake Out or a current Encore lock)
take precedence over guessed filler moves. Copied moves and Struggle are not
registration evidence. A conflicting zero-PP lock is rejected rather than
inventing a precise PP value. These are reconstruction and legal-menu
results, **not** evidence that a particular flinch wins a game.

**Reproduce:** with the repository's pinned Champions M-D simulator installed,
run `node --test tests/js/practice-native-mechanics.test.cjs` from the root.
The deterministic tests use [Showdown revision
362d397](https://github.com/smogon/pokemon-showdown/tree/362d3972f02ecc7a1cf69de7d4415e37754202df).
The two viewer projections are checked against the full simulated battle, but
projection itself cannot read the opposing native Side. This is simulator
agreement, not independent device evidence or a benchmark of win rate. No OCR,
connected advisor, private recording, neural weights or tournament tool is
changed. Historical sealed benchmark arms must not be silently re-scored with
these mechanics in only one arm.
