# Public compact clock evidence

Complete synthetic five-arm experiments, 60 games per deadline (5s and 18s).
Each game row records synthetic roster, archetype, arm, seed, seat, assigned
lead, terminal score (1 win, .5 draw, 0 loss), censor/error status, wall time,
warmup and forced replacement counts. Game indexes link to decision CSVs:
practice and reference side, decision sequence index, turn, actual timings,
on-time mapped incumbent stage/cutoff offset, status, fallbacks, candidate
counts and simulator expansion telemetry. `~` is a recorded null; blank is
absent. Booleans are 0/1. Timings in ms, full roundtrip decimal precision.
The signed `incumbent_offset_ms` is accepted-parent timestamp minus deadline:
negative means actually accepted before cutoff, zero or positive is not timely.
No absolute monotonic timestamps, raw actions/selected targets, forecasts,
private traces, models, user/hardware names or host paths are included.
The stage columns record reporter-effective cumulative stage timings; first
and last valid are explicit or reconstructed from accepted mapping timestamps.
Node counters reflect the observed cutoff snapshot and its known lower-bound
or lag limitations; an uninstrumented defender is not assigned made-up counts.

Verify and regenerate, from this folder (adjust relative path to repository
root if copying files elsewhere):

```sh
sha256sum -c SHA256SUMS
python decode_public_clock.py 5s > /tmp/clock-5s.jsonl
python ../../tools/report_clock_games.py /tmp/clock-5s.jsonl --contract 5s/contract.json > /tmp/clock-5s-summary.json
python decode_public_clock.py 18s > /tmp/clock-18s.jsonl
python ../../tools/report_clock_games.py /tmp/clock-18s.jsonl --contract 18s/contract.json > /tmp/clock-18s-summary.json
```

`validation.json` records exact equality of reconstructed full reporter
summary with the sealed complete ZIP's summary (including all latency arrays,
availability, per-archetype wins, paired cluster intervals). Identity hashes
are reference fingerprints only. The reconstruction supplies a relative
cutoff of zero and the real signed accepted offset; it is equivalent for
all reported comparisons and does not reconstruct private clock epochs.
