# Offline native request and replay repair

Standalone local M-D arena only. No connected adviser, simulator implementation, shared bridge, neural weights or competitive-strength claim is changed by this repair.

## Failure and narrowly scoped fix

Revival Blessing is legal on a native-validated Pawmot registration in the pinned M-D simulator. In a small control, resolve a bench Rillaboom faint, then execute actual Pawmot Revival Blessing with both opposing Pokémon and its partner choosing Protect. The native engine generates a switch-type request (`forceSwitch=[true,false]`, `slotCondition.revivalblessing` on Pawmot). Its correct command is `switch 3, pass`, selecting the fainted third member, not a live reserve. The ordinary bridge's living-bench-only enumerator cannot produce this native action.

`tools/recovery_menu.cjs` handles this rare request in the standalone arena only: the affected slot proposes fainted party members, the other slot retains ordinary switching or pass, and all candidates are validated on separate native clones. Native Revival Blessing selection clears the acting Pokémon's `switchFlag` before commit; reusing a clone even after `clearChoice` can incorrectly admit a subsequent all-pass command. The fixture requires the exact legal set, proves the live native battle is unchanged by enumeration, and submits the actual selected command, reviving Rillaboom to half maximum HP while Pawmot remains active. Normal requests delegate unchanged to the original bridge.

The menu should explicitly display `Revive` rather than `Switch to` and show the automatic mandatory non-pass action. A native move may target a currently fainted or empty slot and then retarget or fail: the display makes this uncertainty explicit, rather than incorrectly deleting the native-legal command. Tests cover two-slot forced replacements with one or two reserves, real Parting Shot pivots, mandatory Commander pass, same-target coordination, backing up the menu and unchanged state during enumeration.

## Replay and human acceptance

Corrupt phase, a valid preview-only prefix marked as a *completed* battle, and a truncated JSON file must be rejected without changing saved bytes. Existing full-match tests already check complete report/transcript fingerprints, illegal bring and deterministic saved replay. Policy timing metadata is not authenticated by native replay and corrupted input is not silently scored or replaced.

The positive integration fixture uses a real human-style menu sequence, a legal registered Pawmot and Metagross, native Explosion self-faint, explicit reserve replacement, actual Revival Blessing, the displayed automatic `Revive Metagross`, then quit and save. An injected deterministic *local test opponent* commits actual native Protect commands; it does not mutate game state or bypass the arena's joint legality checks. The saved prefix must contain both ordinary `pass, switch 3` and revival `switch 3, pass`, and replay the same quit report/public transcript without rewriting the file. This intentionally verifies a short deterministic match prefix, not competitive strength or external device behavior.

## Integration and reproducibility

The arena integrator imports `{arenaLegal,hasRevivalRequest,describeSwitch,describeTarget}` from `./recovery_menu.cjs` and uses `arenaLegal(owner,b,i)` for actual play and replay. `desc` uses `describeSwitch(s,slot,n)` and `describeTarget(pub,loc,ally)`. The human header for a verified revive request begins `Revival Blessing selection`; automatic non-pass choices are shown without extra input prompts. The saved `replacements` field counts native switch-type requests including revival selections; preserve its schema for older replay compatibility. The test integration uses the local `run(parse(...),{ask,print,startModel})` test seam and existing offline actor option, with a deterministic opposing bring.

With native M-D runtime installed, run `node --test tests/js/recovery-menu.test.cjs tests/js/recovery-menu-integration.test.cjs`, followed by complete existing CI. The first test file independently checks the helper and controls; **7/7 passed on the reconstructed ac260b1 Linux checkout** (zero failures/skips). The second also passed separately through the canonical call site, including native Explosion, forced replacement, Revival Blessing, save and replay. This audit is scoped to the pinned local native protocol, not Windows retail capture or human-player quality.
