# Preview risk audit: first-turn coordinated pressure (offline)

Scope: revision `e17bb31b6eb5ad8ebacbfa505ff0db45ca72a072`, public M-D catalog, archived public set signatures and checked-in `src/python/kirlia/resources/md-practice.json`. The six visible opposing registrations were Regidrago, Camerupt, Torkoal, Farigiraf, Excadrill, Tyranitar. The reported observed first turn was Helping Hand + Dragon Energy, Mega Salamence KO before action, Rillaboom later KO from its own Wood Hammer recoil. No raw private trace, hidden opposing set, or opponent item has been used. The public practice-sheet registration is an explicit assumption in this reproduction, not proof that the reported game used exactly those points.

## Reproduced stock preview

`PYTHONPATH=src/python python tools/diagnose_preview_drago.py` recomputes the frozen-policy preview from the six visible IDs only, then applies the **unchanged** stock `validate_preview` to every returned legal plan.

| Lead | Reserves | Frozen policy score | Risk | Adjusted |
|---|---|---:|---:|---:|
| Salamence + Rillaboom | Heatran + Primarina | 15.5516 | 0.0 | 15.5516 |
| Salamence + Rillaboom | Primarina + Sneasler | 14.5863 | 0.0 | 14.5863 |
| Salamence + Primarina | Rillaboom + Heatran | 14.2439 | 0.0 | 14.2439 |
| Rillaboom + Primarina | best stock-scored reserves | 13.04 | 0.0 | 13.04 |

All 692 public Regidrago sheets have Dragon Energy. The field includes Choice Scarf and Helping Hand signatures; real-game item/build remains unverified.

The bug class is a **coverage omission in heuristic risk**, not lack of type-chart knowledge. `attack_profile` initializes Dragon STAB at weight 1, so even Dragon Energy's 150 base power does not raise that weight above 1. Helping Hand is a status move excluded by the attack-profile screen. The single-foe Dragon-type danger is therefore 2 for Salamence and 1 for Rillaboom; Primarina in reserve contributes 0 (immunity). The risk gates require both leads to reach 1.9, a single lead to reach 3.8, or a lead danger >=1.9 **and** every reserve danger >=1.9. None fires on this attack. Speed, Choice Scarf, Helping Hand spread coordination, and the actual position of the immune Pokémon are absent from these thresholds. The full public preview returned risk exactly zero and no reasons on the top three Salamence/Rillaboom plans with Primarina reserve. This means **no heuristic flags**, not zero probability of losing a lead.

## Independent controlled native bounds

Run `node tools/diagnose_preview_drago_damage.cjs` with the pinned public Showdown backend. It loads actual registered own sheet stats, performs Mega evolution in the native simulator, uses explicit full-HP hypothetical Regidrago (32 SpA, 32 Spe, 2 HP, Timid or Modest, with/without Choice Scarf), legal Armor Tail Farigiraf with Helping Hand, static spread targeting, low/high noncritical damage rolls. Only one attack's bounds are evaluated per scenario; no Monte Carlo battle outcomes and no use of the reported game as evidence for the hidden build.

For Timid + Scarf, native speed 217 exceeds Mega Salamence 189, Rillaboom 110, Primarina 80, Heatran 110 and Incineroar 80. Without Scarf its speed is 145 and Mega Salamence is faster (nature and item still unresolved).

| Active target | HP | Dragon Energy no HH | With HH |
|---|---:|---:|---:|
| Mega Salamence | 172 | 260–308 | 392–464 |
| Rillaboom (Assault Vest) | 204 | 108–127 | 160–190 |
| Primarina | 187 | 0 | 0 |
| Heatran | 187 | 57–68 | 86–102 |
| Incineroar | 202 | 102–120 | 151–178 |

Damage is uncapped calculated HP loss before clipping to current HP. No critical roll, prior HP loss, opposing action, switch, Protect, or other information is imputed. A faster Scarf Dragon Energy witness is enough to disprove the inference “risk 0 means safe”; it is not evidence that the actual Regidrago held Scarf. An active Fairy can absorb the Dragon attack; an inactive Fairy cannot do so without spending the switch action. Rillaboom + Primarina and Heatran + Primarina reduce this **one** conditional threat; Other lead combinations/Trick Room/sun/other opposing leads and longer-term outcomes can produce different rankings. This neither identifies a forced best lead nor establishes a win-rate gain. The reported recoil KO cannot be reconstructed exactly without action/HP evidence.

## Experimental bounded challenger

`tools/preview_stress_trial.py --serve` is **offline only**. Common stock phase calls the actual frozen policy and unchanged stock risk validator; challenger adds the stock top nine and one highest-policy plan per legal lead (<=24). It does not receive the opponent's hidden moves, builds, held items, lead choice or results. The visible roster is expanded into 15 pairs with up to five public partner-conditioned set signatures each: top three, a supported Scarf representative, and a supported Helping Hand representative if present. The DEV source audit found the plain top-three approach omitted a publicly supported Scarf signature, so diversity was corrected before any sealed evaluation. Each attacking category gets a hypothetical legal max-speed/max-offense allocation independently; never a simultaneously triple-maxed actual registration. Explicit ability/type/item/priority/spread/Helping Hand approximations score damage before own speed-based responses, with on-field immunity. The stock reserve score still matters, but reserves cannot absorb an attack without switching. Penalty is fixed .85 worst pair + .35 mean pair maximum of upper-roll stress (not a calibrated chance), selecting highest stock minus conditional pressure, retaining stock order on ties. The proxy models one attacker with a partner support option, not exhaustive two-attacker joint damage, weather setups, redirection, Protect/switch counterplans, full variable-power logic or complete simulator mechanics. Unknown signatures do not invent unsupported sets. No simulator choices in stress selection; startup/stock/catalog/analytic timing and deadline fallback must still be measured by the separate outer five-second harness.

Small unit controls verify immunity, Helping Hand amplification, strict speed edge and supported-signature diversity. The separate factorial test must measure actual battle outcomes, report preview fallback/latency, keep matched rosters and seeds, and **never** treat a stronger heuristic score as a demonstrated competitive benefit. No strategy/UI/default changes, no retraining and no claim of improvement until paired held-out evidence.

### DEV-only interface timing and observed selection

After the clock campaign ended, a single persistent process was tested with the known public-only diagnostic roster above. Catalog/engine/weights startup to ready took 3,570 ms, not counted as a warm preview response; cold start plus the first response would exceed 5 s here. Recorded outer response times include JSON IPC/mapping to the response, not complete phone capture or display:

| Arm | Warm responses by 5s | External response ms | Candidate counts | Fallbacks |
|---|---:|---|---|---:|
| Stock | 2/2 | 2135, 509 | 1, 1 (selected stock output) | 0/2 |
| Stress | 2/2 | 1429, 1714 | 20, 20 | 0/2 |

All returned the **same** Salamence/Rillaboom, Heatran/Primarina ordered four. Thus this bounded generic challenger did **not** correct the known preview choice, even though its stress proxy represents the earlier missing mechanism. This small repeated development input tests feasibility and interface only; it cannot establish higher win rate or statistically compare latency. It would be inappropriate to adjust coefficients repeatedly to fit this retrospective case. The variant remains frozen for independent evaluation, with no deployment or classifier change.

A practical next step is to evaluate legal first-turn defensive lines (switch-to-immune, guard, speed control, and complementary coverage) against a *diverse* lead hypothesis panel without relying solely on raw score subtraction. Any such challenger must be tested under the same separately enforced preview clock and on a fresh unseen roster split.
