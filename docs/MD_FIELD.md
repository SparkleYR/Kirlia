# Regulation M-D public team sheets · 17 December 2026

This is an offline set ranking and team search model. It uses public team registrations. It does not learn commands, game outcomes, hidden SP, Mega activations or lead frequencies. The phone assistant, M-C resources and frozen engine releases are unchanged.

## Use from the Kirlia root

```powershell
$env:PYTHONPATH='src/python'
python -m kirlia.engine.field --species Salamence --partners Heatran Rillaboom Primarina
python -m kirlia.engine.field --build
```

The first command ranks observed sets by partner overlap and fills missing SP with explicitly marked hypotheses. When observations run out, the engine can generate candidates. Only rows marked `public_sheet` have a published moveset. The second command uses the 24 most frequent sixes weighted by registrations, learned teammate counts and field sets in the offline beam search. It searched 230 observed species and generated 920 candidates on this snapshot. Results are coverage heuristics, with no estimated win rate. The commands require the pinned local M-D catalog. They do not connect to the phone.

## Data and exclusions

The [audit file](md-field-20261217.json) records the event IDs, dates, API labels, inclusion basis, hashes, validation exclusions and test counts. For an ID, the public results URL has the form `https://play.limitlesstcg.com/tournament/{id}/standings`. See [Maddo’s Cup](https://play.limitlesstcg.com/tournament/6af9f938b2fccaf0272d3610/standings), the [event index](https://www.pokemon-zone.com/champions/tournaments/) and [Limitless documentation](https://docs.limitlesstcg.com/developer/tournaments/).

The M-D API filter returned zero. The latest 500 public VGC events covered the regulation start through the collection cutoff. Within the [official period](https://news.pokemon-home.com/en/page/878.html), 61 had explicit M-D titles without conflicting format codes. A further 13 with blank or CUSTOM codes were independently listed as M-D. Other ambiguous labels, conflicting M-C or M-B codes and an identified special banlist were excluded. This is a mixed community sample including Showdown events. It omits events outside that feed and some ambiguous events that may in fact have played M-D.

74 events yielded 3,510 six-member registrations, including players who played and later dropped. The raw sample contains 339 Salamence and 69 Dragonite including 337 Salamencite and 27 Dragoninite holders. Repeated players in different tournaments count as separate registrations. These figures are descriptive. No automatic inference of a Mega activation or victory.

3,226 teams passed the pinned registration checks on all six members, allowing only the missing SP field. Rejected rows can reflect transcription, forms, missing values or catalog gaps. The model stores anonymous counts of set combinations and roster context. The source cache stays under out. No player IDs, learner notes or captures are in the packaged weights.

## Validation

For each species, sum the number of observations of each exact combination of item, ability, nature and unordered moves, multiplying each observation by the fitted factor raised to the number of shared partners. The RTX 3050 OpenCL kernel computed the training and evaluation overlap matrices. Every value matched the CPU reference. CPU code counted sets and chose the factor with the highest validation top-four coverage. Factor 1 is the frequency baseline.

Split by event start in UTC. Training excludes matching held-out player IDs and exact copied six-set sheets even under different players. For factor selection, use 2–9 December for training and 10–13 December for validation, after removing overlaps with 14 December onward. Factor 2 won on 3,744 validation sets. With the expanded earlier training block, 778 earlier registrations were purged and 1,683 remained. On 765 later sheets the actual set was among four candidates for 2,666 of 4,590 slots (58.1%). Frequency alone recovered 2,472 (53.9%). This counts all slots, including those with unseen species. The generic synthetic generator is a poor exact-set baseline. These dependent observations are not independent trials.

The first data audit exposed missing placings for dropped players. The final run includes all players with recorded games, using the same cutoff and factor grid. The packaged artifact refits on all accepted sheets after evaluation. Use fresh later events before making further claims about generalization.

## Refresh and reproduce

Training needs NumPy. GPU mode uses the installed Windows NVIDIA OpenCL driver. Omit `--gpu` for identical CPU counts. Use a new directory for a fresh collection, keeping old snapshots immutable. The anonymous [API](https://docs.limitlesstcg.com/developer/tournaments/) client serializes requests. Rerunning the collector retries missing standings. Review new tournament labels, coverage of the 500-event index and any exceptions before promotion.

```powershell
$env:PYTHONPATH='src/python'
python tools/collect_md.py out/tournaments/md-20261217
python tools/fit_md.py out/tournaments/md-20261217 --gpu --cutoff 2026-12-17T12:30:00Z --validation 2026-12-10 --test 2026-12-14
python -m kirlia.engine.field --field out/tournaments/md-20261217/md-field.json.gz --species Salamence
```

Review the output report before copying it and the compressed field to the dated docs and packaged resources. Future evaluations need new chronological boundaries. The Academy exporter uses a reviewed snapshot explicitly. No scheduled downloads or self-promotion.
