# Kirlia v2: separate offline trainer (experimental)

This branch is a self-contained research checkout of Kirlia. It shares the pinned M-D simulator, but adds no connected-phone/live advisor or stable actor modifications. It is for offline practice only. The new learned model failed its predeclared calibration, so the normal practice launcher deliberately uses the frozen actor. The model is available only as an explicit diagnostic, not a qualified upgrade.

## Start here (Windows)

If you already have the stable GitHub checkout, run these commands **from that checkout** in PowerShell (use a new sibling folder, and leave your stable folder untouched):

```powershell
git fetch origin research/v2-shared-slate
git worktree add --detach ..\kirlia-v2 FETCH_HEAD
cd ..\kirlia-v2
python tools/setup_simulator.py --regulation M-D
```

The last command sets up the pinned M-D simulator in the separate folder; it requires Node/npm, Python and GitHub CLI access as in Kirlia's existing setup. It may take a few minutes on first install. Do not switch the stable main checkout or run live-battle capture. Once setup completes, double-click:

- **Watch Kirlia v2 offline.cmd**: play and save an autonomous local M-D match against a simulated published team.
- **Replay last Kirlia v2 offline.cmd**: reproduce the completed match independently from native commands.
- **Debrief last Kirlia v2 offline.cmd**: verify the completed match and show any experimental public decision disagreements with uncertainty. No claim that another move would have won.

The independent practice decks need **no simulator installation**. Open [the held diagnostic drill](research/shared_slate_v2/evidence/Open%20offline%20drills.html) or [eight development exercises](research/shared_slate_v2/evidence/Open%20training%20demos.html) as local files in your browser. Choose your action first. The exercises compare specific options across hidden-world hypotheses and independently simulated continuations, rather than declaring every untested move wrong. The eight development examples are not held-out evaluation.

## What the research established

| Stage | Evidence | Decision |
|---|---|---|
| Common public slate | 45,408 terminal rollouts, 1,419/1,485 nominated commands measured (95.6%); only 5.8% of exhaustive legal moves | Reusable offline teacher infrastructure, not all-action solution |
| Confirmation | 17/42 preferred positions reconfirmed in both worlds; 12 reversed sign in at least one world | Do not interpret teacher labels as guaranteed wins |
| Public student | 218 training/calibration positions, 56 groups; all 10 strongly favorable calibration alternatives had negative predicted mean gains | Reject model calibration, retain actor |
| Independent holdout | 192 matched games, 12 other events/organizers; both arms 73/96 wins, all 96 paired transcripts identical; 0/561 focal student revisions and no focal deadline misses/fallbacks | No strategic improvement demonstrated |
| Cost | Held diagnostic final p95 260.2 ms vs actor 233.0 ms; extra learner p95 31.2 ms | Cost without a changed action, not an upgrade |

The 76% raw simulated win rate is not a human esports rating. The reference independent policy fell back in 37/308 decisions per arm, published spreads can be imputed, and there were no Commander pairs or dual screens in this new panel. The paired zero difference is an observation on identical trajectories, not a guarantee of identical effects on future opponents.

## Full reproducible results

- [Teacher outcomes, costs, coverage and audit](research/shared_slate_v2/RESULTS.md)
- [Student calibration, model diagnosis and commands](research/shared_student_v2/RESULTS.md)
- [Independent 12-event study with per-archetype results](research/shared_slate_holdout/RESULTS.md)
- [Student/arena usage](research/shared_student_v2/README.md)

The key finding is now sharper than the earlier transfer pilot: matching the public inference shortlist to the teacher made almost all nominated actions measurable, but the learned representation still ranked the strongest calibrated alternatives poorly. A future research iteration should target the representation and outcome-conditioned policy, test on new development groups, and never lower a gate after seeing heldout outcomes. Stable Kirlia remains on its existing main branch.
