# Replacement decisions: the conservative search is too rarely applicable

**Result: retain the current offline replacement rule.** In the event-registration development sample, the stock rule won 18 of 56 terminal continuations (32.1%); so did the challenger. On a separately frozen synthetic stress sample, both won 44 of 64 (68.8%). They never selected different commands. These are outcomes *from matched switches under fixed continuation policies*, not whole-match human or esports win rates. No UI or production policy was changed.

| First-attempt statistic | Event registrations | Separate invented teams |
|---|---:|---:|
| Verified native games / registrations | 12 / 3 | 16 / 8 |
| Mandatory switch forks: one vacancy / two vacancies | 8 / 6 | 12 / 4 |
| Actual choices overridden / available | 0 / 14 | 0 / 16 |
| Complete four-cell comparisons / available | 2 / 14 | 0 / 16 |
| Generic fallback / final decision over 3s | 0 / 0 | 0 / 0 |
| Legal first answer, median / p95 | 3.56 / 32.68 ms | 3.43 / 21.20 ms |
| Final, median / p95 | 8.05 / 803.13 ms | 6.44 / 23.58 ms |
| Stock-only, median / p95 | 3.51 / 20.07 ms | 4.35 / 16.93 ms |
| Worker submissions (all decisions / max one decision) | 80 / 40 | 0 / 0 |
| Retrospectively best menu choice on scoring seeds | 30 / 56 | 52 / 64 |

The first answer calculation, including its native legal menu, starts before public-state reconstruction. These are local controller measurements, not a claim about screen-to-screen latency. Separate one-time startup was 1.61 s and 1.51 s. A separate callback regression verifies an actually emitted legal incumbent before the asynchronous refinement finishes; the initial timed campaigns recorded first-answer availability, not UI delivery. Two sampled worlds × two response policies, six move turns, at most 18 phases, 480 move submissions and three seconds. Failed or censored terminal cells never earned a win. First-attempt simulated games and true scoring continuations were uncensored.

**The bottleneck was uncertainty, not slow search.** In 12 of the 14 event forks, the public prefix did not establish both the four brought opponents and the last two survivors. The two other grids completed. Across 16 synthetic forks (opponent double-switched on its opening when legal), ten failed the material/bring test, four required an unobserved simultaneous opponent switch, and two could not construct compatible worlds for a revealed form. The two four-cell comparisons did not justify an override. Different legal switches did materially change some outcomes: stock's 0/4 vs an alternative's 4/4 on one event fork was entirely outside the policy's public support. The hindsight counts chose a switch *after* scoring all four random continuations, not an alternative executable policy and not evidence the wins were knowable.

**Independent units:** Event rows were Commander [10th](https://play.limitlesstcg.com/tournament/6b232b570b0fde77631dfa92/standings): 14/16 both (hindsight 16); priority [12th](https://play.limitlesstcg.com/tournament/6afff40aada8eea1c94ce8cc/standings): 1/16 both (7); defensive [16th](https://play.limitlesstcg.com/tournament/6b240ad7d3a8bbad6366be01/standings): 3/24 both (7). Zero gain at every roster; an empirical bootstrap would be point-degenerate because no actions changed, not a confidence guarantee. The preregistered six registrations from four events were unavailable. These three are development, **not** an independent confirmation set. Exact sixes/accounts are disjoint from this training/calibration partition; future research should not declare global novelty from this finite audit. Hidden SP profiles are imputed. The eight distinct manufactured teams combine individual registered sets but are not eight esports results; don't pool the samples. Both seats, same seeds, fixed friendly/opposing bring orders and strict simulated truth/public-policy separation.

**Reproduce:** use the pinned M-D native runtime, Node dependencies and checkout artifacts `research/meta_only` and `research/meta_belief`. From the repository root:

```sh
node --test research/replacement_lab/controls.test.cjs
node research/replacement_lab/verify-frozen.cjs
python research/replacement_lab/report.py
node research/replacement_lab/trial.cjs out/new-event-replacement.json
KIRLIA_REPLACEMENT_SYNTHETIC=1 node research/replacement_lab/trial.cjs out/new-synthetic-replacement.json
```

Trial filenames must be unused. The verifier independently reconstructs every full native game, validates every fork's public-prefix digest and legal menu, and recomputes each archived terminal score for every replacement option. Full first-attempt compressed receipts and summaries: `event-first.json.gz`, `synthetic-first.json.gz`, `summary.json`. Next experiment needs public backline-belief validation rather than assuming unseen slots or making the stock rule slower.
