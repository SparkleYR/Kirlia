# Manual doubles with the trained M-D policies

Checked 20 December 2026 IST. Open [Kirlia](http://127.0.0.1:8765/) and compare **Loaded in Kirlia** with the actual six. Use **Load Salamence + Sneasler sets** only for the exact practice build. Use **Correct readings / supply your team** for a different Showdown paste. Connect the phone and start a doubles practice battle from Champions. Keep autoplay off.

## What to look for

- **Self-play preview** ranks 90 combinations of four Pokémon and two leads. It uses your validated six sets and the six opposing species. The top row lists two leads and two reserves. Four or five opposing readings can show **Preview fallback** while the remaining icons resolve. A mismatched or incomplete team can also prevent a learned preview.
- **Self-play moves + simulation** ranks joint actions including targets, Mega Evolution and voluntary switches. Both active movesets, readable HP and a sufficiently identified board are needed. Open **Score breakdown** to see the search value and learned contribution. A target menu may show the earlier pair as a reference. A new turn or board invalidates it. The actor does not choose forced replacements.
- **Model assumptions & coverage** shows the checkpoint used and the assumed information. The local [readiness endpoint](http://127.0.0.1:8765/api/live/model) lists both hashes under `manual_policies`. The separate replay and tournament flags describe older models. A loaded checkpoint alone does not establish that a given decision used it.

## How decisions are made

The offline runner and manual planner share the preview encoder, action generator and actor code in `src/python/kirlia/simulator`. The preview still records the hash of its original training actor. The manual planner verifies the original actor, frozen preview and refined move actor against [the tested pairing](../src/python/kirlia/resources/md-manual-pair.json). Inference runs locally on the CPU. It neither trains nor controls the phone. The ranked controller retains its existing strategy.

The preview uses the offline policy's raw ranking. During battle, the actor scores legal joint commands across eight reproducible variations of its training shortlist for each hypothesized opponent set. Kirlia averages their weights and retains only commands legal across all sampled scenarios. Up to eight learned proposals enter a twelve-command search alongside independent simulator choices. The M-D execution model weights opposing replies. The planner filters ineffective actions, picks three finalists and normally refines them with two-turn simulation.

The learned bonus is 1.5 times the square root of the command's mean weight divided by the highest mean weight, with the ratio inside the square root. This bounded tuning choice applies during shortlist selection and once to the final simulator score. The hybrid has no measured ladder win rate. Relative weights describe only the displayed options. The model can miss stronger lines.

Observed selections and appearances establish switch candidates. Recommended brings never establish who was actually selected. Hidden sets, missed screen messages, unreadable items, unobserved reserves and special battle rules can change the right decision. Use M-D doubles for this test. Singles are excluded.

## Staying oriented during the turn

Checked 21 December 2026 IST. The manual reader tracks each doubles slot separately. A nickname can be linked by portrait, a unique ability or a move compatible with only one preview species. An unconfirmed slot can be sampled across possible identities. It is labelled until resolved. Same-decision HP and the last joint plan can carry through a partially covered menu. A resolving action, different position, fresh decision clock or new match invalidates that reference.

A missed preview selection remains unresolved; do not infer the fourth selected Pokémon from a prior ranking. Review the incomplete observation manually after the practice session. A successful Rest sleep-and-heal banner establishes sleep for its unambiguous named Pokémon; the status persists across switches until an observed cure. A mere Rest attempt or failed action does not establish sleep.

On the party screen a voluntary switch can retain the paired plan. After a pivot or faint, a separate fast rule ranks available reserves using HP, types and observed attacks. The frozen actor does not select the forced replacement. Confirm the screen if the party order is unclear.

When a confused attacker or a unique fourfold type answer to a known reserve is at risk, the shortlist can include four extra switch lines within the twelve-command budget. The score considers clearing confusion, preserving coverage, resisting a threatening hit and removing a threat with the other action. With a confirmed four and modeled opposing reserves, the planner can continue first-sample branches with the frozen actor for up to twelve further turns. Unfinished continuations add zero. This is a search adjustment. Neither policy checkpoint changed.

See the [completed rain battle](MD_RAIN_REVIEW.md) for a counterexample and a reproducible win with the earlier actor.

## Manual move refinement on 21 December

The RTX 3050 ran 12 rounds of clipped policy-gradient updates over public M-D self-play. The simulator ran on CPU. Of 9,216 scheduled games, 9,213 contributed 99,917 decisions. The last eight rounds used the installed preview on both sides and alternated ordinary and defensive teams. The completed phone games were regression cases only. [Training and held-out comparisons](md-manual-refinement.json) record the seeds, rejected games and paired uncertainty intervals.

With the same frozen preview for both players, the final move actor scored 1,545/3,072 against the prior actor on ordinary teams and 1,529/3,070 on defensive teams. One pair was discarded for an unfinished game. Both paired intervals include 50%. The manual dashboard uses this newer actor for move proposals and continuations. The results do not establish greater playing strength.

The first turn under review showed a Tailwind start on the player’s side, but the earlier reader expected different wording. The reader now times the effect, and both search and actor exclude a repeated Tailwind when useful alternatives exist. The second game exposed a misaligned HP bar, White Herb restoration missing from the ledger, a false clock reset and move help mistaken for a battle event. The display keeps a same-turn reference across matching menus. A change in combat state, item, depleted move, player, turn or confirmed match still requires revalidation. A covered phone or stale connection pauses guidance.

Reproduce from the project root with the pinned runtime and public event cache.

```powershell
python tools/train_md_actor.py --work out/engine/md/full-games/actor-1221 --rounds 4 --games 768 --workers 5 --seed 481220 --warm-start src/python/kirlia/resources/md-actor.json
python tools/train_md_actor.py --work out/engine/md/full-games/actor-live-1221 --rounds 8 --games 768 --workers 5 --seed 491220 --warm-start out/engine/md/full-games/actor-1221/round-03/actor.json --preview src/python/kirlia/resources/md-preview.json
```

## Local verification

Run `npm run test:bridge`, Python unittest discovery under `tests/python` with `PYTHONPATH=src/python`, and `node tests/manual-browser.mjs` against a running local dashboard. Browser tests use synthetic OCR and actual model responses, with no phone inputs. The remaining test is one live battle from preview through the result screen.
