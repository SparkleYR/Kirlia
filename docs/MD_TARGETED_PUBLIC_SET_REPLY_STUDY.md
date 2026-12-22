# Targeted public-set and joint-reply development diagnostic

This is a deliberately reduced synthetic counterfactual, not a phone replay,
held-out result, opponent hidden sheet, full advisor, or recommendation for an
actual game. It uses pinned public M-D registration data and the public
repository practice team, with no phone records or frozen model weights.

## Public registration support

Using the illustrative visible six Regidrago/Farigiraf/Tyranitar/Excadrill/
Torkoal/Camerupt, the measured field corpus contains 692 Regidrago registrations
(all Dragon Energy), 103 Choice Scarf (14.9%). Among 100 registrations with
Farigiraf, 28 use Choice Scarf (28%). Correlated set ranking selects Timid Life
Orb, Modest Life Orb, Modest Dragon Fang; Timid Scarf is rank 4. Farigiraf's
first three signatures include Helping Hand, Trick Room, Protect, and Psychic.
These are registration counts, not calibrated conditional execution rates.
Neither marginal move weight nor move availability establishes joint coverage.

Tyranitar has 180 registrations, 11 with High Horsepower (6.1%), 150 with
Tyranitarite, including five registrations with both the stone and High
Horsepower (3.3% of stone registrations). Before item/Mega activation is
known, with Sand Stream observed, the first High Horsepower signature is
rank 8 with Assault Vest. That is a prospective alternative, not a compatible
explanation of an actually confirmed Mega. The first stone+High Horsepower
signature is rank 12. With the stone and Mega observed there are 17 compatible
signatures, High Horsepower ranks 7,10,13,15. Once High Horsepower and Knock Off
are also observed, all four matching signatures retain both moves and stone.
Later information is never fed backwards into the opening forecast.

## Controlled numerical study

The opening synthetic board uses Rillaboom/Salamence vs Regidrago/Farigiraf;
the second uses Heatran/Primarina vs Tyranitar/Farigiraf with sand and Trick
Room. The opponent's two targets, selected four, actual spreads, and exact
prior phone observations are unknown; we intentionally omit reserves, use
existing public practice sets, and compare three explicit prevalence worlds
against three worlds with only the last active opponent set replaced. The
alternative remains an observed correlated public registration, not a hidden
fact, and does not add a fourth world. This is search-only depth 1 (no exact
execution-model or actor weighting), equal 8192 choose-call caps, four common
fixed RNG seeds for named one-ply continuations, no clock experiment or
full-game inference. Both initial stock queries return under the choose cap.

| Position | Variant | Choose calls | Matching target action or pair legal | Same in stock screen |
|---|---|---:|---|---|
| Opening | Original | 1164 | 1 in each of 3 worlds | 1/8 each |
| Opening | Rank-4 Scarf in last world | 1164 | 1 in each of 3 worlds | 1/8 each |
| Sand/TR | Original | 1164 | 0 in each of 3 worlds | 0/8 each |
| Sand/TR | Rank-12 stone+HHP in last world | 1164 | 0,0,6 | 0/8,0/8,3/8 |

Opening matching requires the joint Dragon Energy and Helping Hand directed
to Regidrago, not just either move. The separate T3 measurement requires
High Horsepower by a Mega-activating Tyranitar targeted at Heatran, and allows
any legal partner move. In the one-ply controlled T3 branch the partner uses
Protect, a labelled hypothetical rather than a claim about the actual second
enemy move.

All four arms took 13.16–15.69 seconds on the cloud host, not the common
hard-clock benchmark. The best ranked action remained unchanged in both
positions. The lower-ranked candidate alternatives moved. In the opening,
the old and new selected policies have identical material/HP outcomes in the
added world on all four fixed seeds; both own actors survive, Regidrago
faints. The baseline opening pair also exists and was screened. In the
sand/TR variant, the old and new selected policies again yield identical
four paired one-turn outcomes in the added world, both own actors survive
and Heatran finishes at 148/187 HP. The baseline lacks the named HHP
command entirely, so the corresponding forced-response cell is explicitly
null. These controlled one-turn trajectories do not prove better decisions.
Set support and joint screen coverage are distinct limitations; in these
two illustrative cases additional set coverage alone does not improve the
selected decision.

## Reproduce

From this isolated checkout with installed pinned public M-D simulator and
catalog, use a fresh output filename:

```sh
PYTHONPATH=src/python:. python tools/audit_targeted_sets.py \
  --requests out/development-targeted-sets.json > out/targeted-priors.json
node tools/audit_targeted_replies.cjs out/development-targeted-sets.json \
  > out/targeted-replies.json
PYTHONPATH=src/python:. python -m unittest discover -s tests/python -p test_targeted_set_study.py
node --test tests/js/targeted-replies.test.cjs
```

The JSON includes input SHA-256, pinned simulator revision, actual choose
counts, speeds, legal and screened match counts, ranking, and per-seed
material outcomes. Generated files are synthetic; none are phone data.
A separate generic diversity hypothesis must be tested on untouched roster
blocks using identical practical deadline, budgets, and complete games
before changing defaults. Exact old device branch attribution would require
actual authorized observation logs and exact recorded recommendation inputs.
