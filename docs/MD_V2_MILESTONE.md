# Kirlia v2 — first offline teacher milestone

**Research-only**: no production actor, default practice policy, connected
capture or tournament assistance changes. The full-information oracle is
privileged and must remain confined to constructed/local simulated battles.
M-D is the current format.

## Evidence, not just a new score

| Study | Verified evidence | Outcome |
| --- | --- | --- |
| [Oracle development](../research/oracle-v2/README.md) | 24 synthetic full games; independent controls | Feasible teacher, small and matchup-dependent sample |
| [Blind oracle campaign](../research/oracle_v2/RESULTS.md) | 256 first-attempt matches, twice replayed | Stock 42/64; empirical 52/64; robust 53/64; generous 57/64 |
| [Outcome model pilot](MD_V2_VALUE.md) | 720 synthetic replayed games | Tied the shipped evaluator on common later-turn prediction |
| [Expanded outcome model](MD_V2_VALUE_EXTENSION.md) | 2,304 synthetic replayed games; 1,080 preservation continuations | Public prediction improved, selected continuations 93/180 vs 97/180 native |
| [Direct action-valued model](MD_V2_COUNTERFACTUAL_Q.md) | 6,804 replayed interventions, held-out selected 444/arm | Paired Q 228/444 vs 240/444 native; no deployment |

The generous teacher passed its preregistered simulated gate: +23.4 percentage
points, eight-roster clustered interval +6.2 to +42.2; equal-event interval
+2.1 to +30.6. At matched 3-second clocks, robust gain +17.2 pp still had
intervals spanning harm. The teacher knows both builds and surviving fours
after preview; no future commands or actual game RNG passed into planning.
The comparison cannot separate extra information from extra compute. Most of
the gain came from the reserved Commander/snow group, not a representative
ladder. It is not evidence of a general esports-strength public player.

The learned value head's improved calibration does not imply a better
choice policy. Both outcome-based action selection and the direct Q attempt
failed their decision gates. Do not promote these heads or retrain the
actor from unverified labels. A useful next study is a **public-only student**
learning a confidence-weighted distribution from the outcome teacher,
with matched publicly indistinguishable hidden worlds and abstention when
their preferred choices conflict. Evaluate new team groups and complete
game outcomes before promotion. Any such candidate needs its own independent
fresh tournament validation and eventually consent-based human Bo3 tests.

The [public transfer pilot](MD_V2_PUBLIC_DISTILLATION.md) subsequently used
192 independently verified synthetic contexts and 65,641 terminal planning
rollouts. 28 cross-world preferences passed the primary confidence gate;
17 passed fresh-policy confirmation. The public student won 16/24 vs 15/24
actor on twelve other synthetic pairs (paired +4.17 pp, interval −8.33 to
+16.67). The calibration gate failed: the teacher had not scored the public
student's highest proposals. **No public policy promotion.** Better teacher
coverage of a shared public candidate slate is the next hypothesis.

The existing offline practice and replay entry points remain unchanged.
Use the linked documents for the exact pinned data, reproduction commands,
timings, uncertainty, and known failure modes.
