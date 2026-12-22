"""Summarize archived phone decision coverage without emitting any personal OCR.

Usage: python tools/audit_phone_trace.py /private/path/trace.jsonl.gz [...]
Counts cover both direct suggestions and retained decision_reference, as the
overlay does. Results describe archived capture/analysis, not a retest of the current build.
"""
from collections import Counter
from datetime import datetime
import argparse
import gzip
import json
from statistics import median

DECISION_KINDS = {'fight_or_switch', 'move_selection', 'target_selection', 'switch_selection'}


def seconds(stamp):
    return datetime.fromisoformat(stamp.replace('Z', '+00:00')).timestamp()


def quantiles(xs):
    if not xs:
        return None
    values = sorted(xs)
    return {'n': len(xs), 'median': round(median(values), 3),
            'p95': round(values[max(0, (95 * len(values) + 99)//100 - 1)], 3),
            'max': round(values[-1], 3)}


def audit(path):
    counts = Counter()
    phases = Counter()
    frame_delay = []
    windows = []
    current = None
    termination = False
    # Adjacent recognizable decision frames of same type and turn form one
    # window. A brief OCR blink may split one decision; these are phase windows,
    # not independently labeled human turns.
    with gzip.open(path, 'rt', encoding='utf8') as stream:
        for line in stream:
            row = json.loads(line)
            counts[row['kind']] += 1
            if row['kind'] == 'match_end':
                termination = row.get('status') == 'completed_manual'
            if row['kind'] != 'engine_observation':
                continue
            view = row['observation']
            ranked = view.get('ranked_controls') or {}
            kind = ranked.get('kind')
            phase = view.get('phase')
            turn = view.get('battle_state', {}).get('turn')
            phases[phase] += 1
            at = seconds(row['at'])
            if row.get('captured_at'):
                delay = at - seconds(row['captured_at'])
                if delay >= 0:
                    frame_delay.append(delay)
            if kind not in DECISION_KINDS:
                current = None
                continue
            key = (turn, kind, view.get('selecting'), ranked.get('actor'),
                   bool(ranked.get('back')) if kind == 'switch_selection' else None)
            if current is None or current['key'] != key or at-current['last'] > 2:
                current = {'key': key, 'first': at, 'last': at,
                           'frames': 0, 'with_suggestion': 0, 'first_suggestion': None}
                windows.append(current)
            current['last'] = at
            current['frames'] += 1
            if view.get('suggestions') or view.get('decision_reference'):
                current['with_suggestion'] += 1
                if current['first_suggestion'] is None:
                    current['first_suggestion'] = at
            if kind in {'fight_or_switch','move_selection','target_selection'}:
                counts['decision_rows'] += 1
                if view.get('selecting') or ranked.get('actor'):
                    counts['decision_rows_with_recognized_own_actor'] += 1
            if len(view.get('active', {}).get('opponent', [])) == 2:
                counts['decision_rows_with_two_observed_opponents'] += 1

    grouped = {}
    for window in windows:
        kind = window['key'][1]
        label = kind
        if kind == 'switch_selection':
            label += '_back_available' if window['key'][4] else '_no_back'
        group = grouped.setdefault(label, {'windows': 0, 'windows_with_suggestion': 0,
                                           'frames': 0, 'frames_with_suggestion': 0, 'delays': []})
        group['windows'] += 1
        group['frames'] += window['frames']
        group['frames_with_suggestion'] += window['with_suggestion']
        if window['first_suggestion'] is not None:
            group['windows_with_suggestion'] += 1
            group['delays'].append(window['first_suggestion'] - window['first'])
    for group in grouped.values():
        group['observed_seconds_to_first_suggestion'] = quantiles(group.pop('delays'))
    return {'completed_manual': termination, 'records_by_kind': dict(counts), 'phases': dict(phases),
            'capture_to_logged_observation_seconds': quantiles(frame_delay), 'phase_windows': grouped}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('trace', nargs='+')
    args = parser.parse_args()
    print(json.dumps([audit(p) for p in args.trace], indent=2))
