# Independent postgame device-validation protocol

This is a collection and scoring procedure, **not a completed physical-device validation**. The offline simulator, archived OCR reconstruction and synthetic integration tests cannot establish live phone capture reliability, OCR accuracy, rendered overlay delay, or actual device-session correctness.

Use regulation M-D **offline/private consensual practice only** (never official competitive play or an activity where outside advice is prohibited). Record locally and play the practice game yourself. The objective here is whether a correctly identified, legal and current decision is displayed in time, not whether a machine tells you the optimal move or whether a battle is won.

## Before the practice match

1. Record the exact Kirlia git commit, model/resource hashes, simulator revision, OS/Python/Node versions, CPU class, phone OS/model class, capture transport and configured capture rate. Keep identifiers and raw captures private. Record whether the start is cold (new process) or warmed up. Export the real six registered sets and independently note the actual four/order selected, item/ability/SP where known. Do not infer what was brought from Kirlia's suggestions.
2. Have a local screen recording that captures **both** the game feed (including timer, HUD, menus, prompts and result screen) and the **actual visible Kirlia window or overlay**. Avoid recording notifications, chats, account details, and player names; crop or redact before sharing. Keep the game clock and visible output unobscured. Use a single recording/timebase if possible; otherwise verify synchronization at start and end with a clearly visible ordinary manual event (e.g. opening a menu).
3. Retain finalized `session.json` and `trace.jsonl.gz` (or uncompressed trace), plus screenshot/recording media only if explicitly authorized. Trace journal fields record frame capture and processing events; the engine observation's journal timestamp is not a visual display timestamp. `capture_to_advice_seconds` connection telemetry is not an independently verified first-correct-overlay latency. Confirm the trace contains the entire completed practice session from preview through result; keep interrupted sessions too and mark them incomplete rather than excluding failures.
4. Set the decision cutoff rule before recording: `deadline_ms` is the earliest actual input/commit, timer expiry or window closure/change for that specific decision. If the user commits early, this measures availability before actual commitment, not whether a longer wait would have helped. Record unknown cutoff as null. Keep events in elapsed milliseconds from the shared recording origin, not per-turn reset clocks.

Prefer at least two complete games against each of several different practice compositions. Include distinct ordinary speed control, a Trick Room or weather archetype, and situations involving nicknames, voluntary or forced replacement, covered or unreadable HUD, and briefly interrupted capture. Do not manufacture a dangerous environment or change hidden information to make desired outcomes. Operator actions/outcomes and advisor suggestions always remain separate.

## Annotation (after the game)

An independent annotator should label the game feed first, with the overlay hidden, without using model outputs or later match outcomes to define whether an earlier decision was eligible. Use the original registered sets where they were genuinely known at the time; the opponent's later revelations may diagnose earlier errors but must not be used as if they were known earlier.

- Create one row per genuine decision window, not one per captured frame. `kind`: `preview`, `fight`, `move_selection`, `target_selection`, or `replacement`. A switch/pivot/faint replacement prompt is a separate window. Treat unchanged repeated OCR repainting as the same window; a changed legal decision, confirmed turn or replacement prompt opens a new window. Report per-kind counts; preview and combat windows should not be conflated into a win-rate metric.
- `eligibility=eligible` means an independently supported current decision was possible: correct phase/slot, available action information, identified active/target or reserve slot, and readable current own HP where a joint plan needs it. `blocked` means a real decision exists but necessary evidence is missing (unreadable HP, ambiguous active slot, unresolved nickname, etc.). `ungradable` means the independent annotator cannot establish the truth. Never retroactively call a decision blocked merely because Kirlia missed it; an evidently readable game frame is eligible even when the program fails to recognize it.
- `opened_ms` is the independently observed beginning of that window in the shared recording. `deadline_ms` is the first commitment/expiry/closure; null if not verifiable. `capture_ms` is the earliest independently matched **captured** frame of that window containing sufficient evidence, joined to its trace frame digest and capture timestamp, mapped to the same video timebase. Do not derive this from a later recommendation or last known cached HP. If frame association or clock synchronization cannot be verified, leave null. This excludes game-to-first-capture delay from capture-to-overlay latency; note missed capture separately.
- In a second pass reveal the overlay. Record chronological visible state transitions `overlay: [{at_ms, state}]`, including the state visible when the decision opens (e.g. a stale previous-turn suggestion). `correct` means a current, actionable recommendation for the independently verified window (legal actor/move/target/switch, correct phase, current known restrictions, non-stale and clearly actionable). It need not be the objectively strongest choice; human executed moves are not oracle-optimal labels. `incorrect` is an actionable wrong/stale/illegal/misassigned option; `conditional` is clearly withheld or conditional information; `none` is no visible guidance; `ungradable` is unreadable/obscured or cannot be judged. Keep incorrect transitions even if corrected later. An explicitly conditional damage estimate is not a paired recommendation. If a correct plan is first visible only after cutoff, mark it as correct for the earlier labelled board only if it can actually be identified as such; it counts as late, not useful availability. Never grade the new board's plan against the old window.
- Set `overlay_review_complete=true` only if the onset/transitions throughout the relevant window, including start, are visible enough to establish first correct display time or genuine absence. If video is missing/blurred, set false; unknown is not automatically a miss. A visible correct overlay before cutoff proves availability but an earlier missing interval may prevent first-correct latency measurement.
- Label each independent nickname-resolution opportunity **once per new slot/nickname identity question**, after checking ground truth from the game and the registered/revealed species. `correct`, `wrong`, `unresolved` (never resolved before the decision cutoff), or `ungradable` (independent truth unavailable). Record only event IDs and outcomes in the grader input; no actual nicknames/player names. For replacements, independently verify which living reserves/slots are selectable and whether the shown phase is forced. Mark the `replacement` decision overlay correct only if it names a legal current replacement, not a previously cached main-turn suggestion.

If the journal is the only surviving asset, report backend observations/compute latency separately under an explicit journal-only diagnostic. It cannot provide actual visual-overlay accuracy or presentation timing, so do not enter inferred visual transitions into this grader. Overlay-only video can establish availability and correctness before deadline, but not a verified capture-to-overlay sample unless independently matched to its captured frame/timebase.

## Local annotation template

Copy this **synthetic example**, replace the values with independent labels, and keep the resulting personal annotation file outside Git (e.g. in a private local folder). The illustrative values below are not measured device results.

```json
{
  "schema": 1,
  "practice_only": true,
  "timing_basis": "synchronized_capture_overlay",
  "sessions": [
    {
      "id": "practice-01",
      "complete": true,
      "windows": [
        {
          "id": "d01",
          "kind": "fight",
          "eligibility": "eligible",
          "opened_ms": 10000,
          "deadline_ms": 18000,
          "capture_ms": 10300,
          "overlay_review_complete": true,
          "overlay": [
            {"at_ms": 10000, "state": "none"},
            {"at_ms": 12500, "state": "correct"}
          ]
        },
        {
          "id": "d02",
          "kind": "replacement",
          "eligibility": "eligible",
          "opened_ms": 28000,
          "deadline_ms": 34000,
          "capture_ms": 28200,
          "overlay_review_complete": true,
          "overlay": [
            {"at_ms": 28000, "state": "none"},
            {"at_ms": 33000, "state": "incorrect"}
          ]
        }
      ],
      "nickname_events": [
        {"id": "n01", "outcome": "unresolved"}
      ]
    }
  ]
}
```

Choose `timing_basis: "overlay_video_only"` and null `capture_ms` if capture/video synchronization cannot be verified. A `journal_only` claim is rejected by this visual annotation scorer.

Run offline:

```sh
python tools/grade_practice_recording.py /private/practice-annotations.json > /private/practice-summary.json
```

Only aggregate measurements and anonymous session numbers are emitted. The tool does not open raw recordings, infer labels, or verify that the annotator's judgements are truthful.

## Report the denominators

- **All observed decision windows:** eligible, blocked and independently ungradable; preserve incomplete session count. Report per-kind groups (especially forced replacements), and do not hide an unfavorable group in a pooled figure.
- **Eligible and gradable decisions:** on-time correct / (on-time + late + missing); unknown deadlines, ungradable transitions and incomplete absence evidence are separately labelled. Also report the conservative lower bound on availability: on-time / all independently eligible. A rate based only on successes or completed frames is invalid.
- **Correct-overlay latency:** samples where first correct actionable overlay occurred before cutoff, its qualifying capture is matched and clocks are synchronized, and first onset is verifiable. Report sample count, median, nearest-rank p90 and maximum; report unmeasurable on-time samples and reason. Do not use backend event time or set missing/negative latency to zero. Late/missing windows remain in availability denominators even though they have no on-time latency sample. This conditional latency distribution has survivor bias; never quote it without availability.
- **Wrong/stale before deadline and unsafe actionable output while blocked:** count windows with such an event, even if later corrected. For blocked decisions, a conditional warning is not an unsafe actionable plan.
- **Nickname correctness:** resolved correct / (correct + wrong + unresolved) independently graded opportunities, with ungradable kept separate. **Replacement correctness:** the replacement-specific on-time/late/missing/incorrect results and denominator, not regular actor policy wins.
- Report software/hardware/recording conditions and interval estimates or between-session variability only when the sample supports them. The provided scorer emits descriptive counts and rates, not confidence claims or competitive win rates.

Physical validation remains outstanding until fresh independently labelled full recordings and actual overlay timing have been obtained. Offline archive and simulator results can guide defect investigations but cannot replace this evidence.
