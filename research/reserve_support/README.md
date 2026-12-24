# Pure public reserve support (standalone offline observer prototype)

This utility is **not** a move policy, a build predictor, an online battle collector or a probability model. It consumes the already declassified **complete native M-D spectator prefix**, the pinned M-D Dex, and the learner's seat (0=p1, 1=p2). The learner's request, hidden opposing four, future actions, item evidence, model estimates, and native PRNG are not inputs. No network, storage or simulators are called by the function. The caller must be the offline observer or completed-replay viewer.

`reserveSupport({dex,publicLines,seat})` returns:

- `status: "possible" | "complete" | "unknown"`; `reason` explains an abstention.
- `preview` contains canonical **registered native species/form IDs** in public preview order; `confirmed` uses those same IDs. Mega, battle-only forms and Transform copies cannot become extra brought members. Commander does not hide biological identity from this count. A fainted member is still part of the original brought four.
- `missing` is the number of unobserved identities among four; `possible` exhaustively enumerates unordered missing-member tuples in deterministic preview order. `possibilities` is the number of tuples, not a probability. At preview 15 possible fours; after 1/2/3/4 distinct trusted appearances: 10/6/3/1 possible completing sets. A complete four has `possible:[[]]` and `missing:0`, not zero legal completions. Native team construction validates overall species/format legality elsewhere.
- `unknown` returns empty sets of outputs and null numeric aggregates; it never labels a plausible but unverified reserve as impossible. Public species detail fields, not inferred nickname text, are authoritative. Incomplete/duplicate preview, malformed slot/name ambiguity, contradictory family/original-form transition, uncorroborated battle-only first appearance, ambiguous Illusion, invalid roster size, private split/request/choice lines, or impossible >4 families fail closed. Ordinary valid nickname text does not override canonical species details.
- `compactText(result)` gives one short explanatory sentence. UI may display exact possible combinations but must not rank them by assumed human bring frequencies or imply a reserve can still act if it previously fainted.

Draws on the earlier independent held-synthetic backline finding: two built worlds contained the correct hidden identity combo on only 35/78 uncertain forks; legal full set contained all 78. This pure support check does not make unknown items/SP/abilities/builds, or rival choice probabilities, known. No planner behavior or released UI has changed.

## Offline validation

Six deterministic control groups run on both seats: all reveal counts, Commander, faint and double replacement, form transitions (including Garchomp-Mega-Z and Tatsugiri native original form), Transform, slot swap, genuine nickname details, duplicate/invalid/Illusion/missing evidence, private-channel rejection. Independent immutable native prefix audit over **104 complete previously simulated games** (72 backline study + 32 exhaustive replacement study), **982/982** public checkpoints valid and actual brought-four inside the indicated completion set; **178** mandatory own replacement checkpoints including **28** double vacancies and **74** simultaneous rival replacements; **104** terminal positions. There was no unknown ordinary-prefix case in that fixed simulated sample; adversarial controls require it. Observation coverage is a mechanics property on a fixed offline cohort, never human policy accuracy.

```sh
node --test research/reserve_support/support.test.cjs
node research/reserve_support/verify.cjs
```

The second command requires the earlier archived native experiments under `research/backline_audit` and `research/outer_replacement`. `evidence.json` has summary counts, no private user data. For future isolated UI integration copy/cherry-pick this prototype only after the offline observer's mechanics migration is confirmed separately.
