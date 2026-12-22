"""Score independently annotated, offline M-D practice recordings.

Input contains anonymous decision-window and nickname labels, not raw phone
screens, user identifiers, battle logs, or submitted actions. This is an
annotation scorer, not an oracle for which strategic move should be played.
"""
import argparse
from collections import Counter
import json
import math
from pathlib import Path
from statistics import median

KINDS = {'preview', 'fight', 'move_selection', 'target_selection', 'replacement'}
ELIGIBILITY = {'eligible', 'blocked', 'ungradable'}
STATES = {'correct', 'incorrect', 'conditional', 'none', 'ungradable'}
NICKNAME = {'correct', 'wrong', 'unresolved', 'ungradable'}


def ms(value, field, required=False):
    if value is None and not required:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
        raise ValueError(f'{field} must be a nonnegative finite timestamp in milliseconds or null')
    return float(value)


def unique_id(row, seen, label):
    name = row.get('id')
    if not isinstance(name, str) or not name or name in seen:
        raise ValueError(f'{label} requires a unique anonymous id')
    seen.add(name)


def score_window(window, synchronized):
    if window.get('kind') not in KINDS or window.get('eligibility') not in ELIGIBILITY:
        raise ValueError('Unknown decision kind/eligibility')
    if type(window.get('overlay_review_complete')) is not bool:
        raise ValueError('overlay_review_complete must explicitly be true or false')
    opened = ms(window.get('opened_ms'),'opened_ms',True)
    deadline = ms(window.get('deadline_ms'),'deadline_ms')
    capture = ms(window.get('capture_ms'),'capture_ms')
    if deadline is not None and deadline <= opened:
        raise ValueError('Deadline must be after window open')
    if capture is not None and (capture < opened or (deadline is not None and capture >= deadline)):
        raise ValueError('Capture must refer to a qualifying frame during the decision window')
    if capture is not None and not synchronized:
        raise ValueError('Capture time requires a verified synchronized visual clock')
    timeline = window.get('overlay')
    if not isinstance(timeline, list):
        raise ValueError('overlay must be a transition list (empty only if nothing could be labelled)')
    correct = []
    wrong_before_deadline = False
    unsafe_blocked = False
    uncertain_before_deadline = False
    last_time = opened
    for event in timeline:
        t = ms(event.get('at_ms'),'overlay.at_ms',True)
        state = event.get('state')
        if state not in STATES or t < last_time:
            raise ValueError('Overlay states must be known and time-ordered inside or after the window')
        last_time = t
        if state == 'correct':
            correct.append(t)
        if deadline is not None and t < deadline:
            wrong_before_deadline |= state == 'incorrect'
            uncertain_before_deadline |= state == 'ungradable'
            # Any purported actionable plan on a blocked decision, including
            # one mistakenly labelled correct, is an annotation conflict.
            unsafe_blocked |= state in ('correct','incorrect')
    if window['eligibility'] == 'blocked' and correct:
        raise ValueError('Blocked decision cannot have a correct actionable overlay')
    eligible = window['eligibility'] == 'eligible'
    before = [t for t in correct if deadline is not None and t < deadline]
    ontime = bool(before)
    # A positive before-deadline observation establishes availability even
    # when other portions of video are missing. A negative needs complete
    # observation and no ungradable interval.
    if not eligible:
        availability = 'not_eligible'
    elif deadline is None:
        availability = 'ungradable'
    elif ontime:
        availability = 'on_time'
    elif not window['overlay_review_complete'] or uncertain_before_deadline:
        availability = 'ungradable'
    elif correct:
        availability = 'late'
    else:
        availability = 'missing'
    latency = None
    latency_reason = None
    if availability == 'on_time':
        if not synchronized or capture is None:
            latency_reason = 'capture_or_clock_unavailable'
        elif not window['overlay_review_complete'] or uncertain_before_deadline:
            latency_reason = 'first_correct_onset_unverified'
        elif before[0] < capture:
            # Same-window reference may pre-date the selected frame. Do not
            # turn an impossible measurement into a zero/negative latency.
            latency_reason = 'display_precedes_selected_capture'
        else:
            latency = before[0] - capture
    complete_until_deadline = deadline is not None and window['overlay_review_complete'] and not uncertain_before_deadline
    blocked = window['eligibility'] == 'blocked'
    return dict(kind=window['kind'],eligibility=window['eligibility'],
                availability=availability,wrong_on_time=wrong_before_deadline,
                wrong_check_gradable=wrong_before_deadline or complete_until_deadline,
                unsafe_on_blocked=(blocked and unsafe_blocked),
                blocked_safety_gradable=(blocked and (unsafe_blocked or complete_until_deadline)),
                latency_ms=latency,latency_unavailable_reason=latency_reason)


def summary(rows):
    c=Counter(r['availability'] for r in rows)
    eligible=sum(r['eligibility']=='eligible' for r in rows)
    gradable=c['on_time']+c['late']+c['missing']
    latencies=sorted(r['latency_ms'] for r in rows if r['latency_ms'] is not None)
    # Percentile is nearest-rank. Tiny N is descriptive only.
    p90=latencies[math.ceil(.9*len(latencies))-1] if latencies else None
    return dict(decision_windows=len(rows),eligible=eligible,
                blocked=sum(r['eligibility']=='blocked' for r in rows),
                independently_ungradable=sum(r['eligibility']=='ungradable' for r in rows),
                availability_gradable=gradable,on_time=c['on_time'],late=c['late'],
                missing=c['missing'],availability_ungradable=c['ungradable'],
                on_time_rate_among_graded=(c['on_time']/gradable if gradable else None),
                on_time_lower_bound_among_all_eligible=(c['on_time']/eligible if eligible else None),
                incorrect_check_gradable_windows=sum(r['wrong_check_gradable'] for r in rows),
                windows_with_incorrect_before_deadline=sum(r['wrong_on_time'] for r in rows),
                blocked_safety_gradable_windows=sum(r['blocked_safety_gradable'] for r in rows),
                blocked_windows_with_actionable_overlay=sum(r['unsafe_on_blocked'] for r in rows),
                latency=dict(verified_samples=len(latencies),on_time_windows=c['on_time'],
                             unavailable_samples=c['on_time']-len(latencies),
                             unavailable_reasons=dict(Counter(r['latency_unavailable_reason'] for r in rows
                                                       if r['latency_unavailable_reason'])),
                             median_ms=median(latencies) if latencies else None,p90_ms=p90,
                             max_ms=max(latencies) if latencies else None))


def score(document):
    if document.get('schema')!=1 or document.get('practice_only') is not True:
        raise ValueError('Schema 1 offline practice-only annotations are required')
    basis=document.get('timing_basis')
    if basis not in ('synchronized_capture_overlay','overlay_video_only','journal_only'):
        raise ValueError('Explicit timing basis required')
    if basis=='journal_only':
        raise ValueError('A journal alone cannot annotate visible overlay correctness/onset')
    sessions=document.get('sessions')
    if not isinstance(sessions,list) or not sessions:
        raise ValueError('At least one independently annotated session required')
    seen=set();all_rows=[];nick=Counter();by_session=[];incomplete=0
    for session in sessions:
        unique_id(session,seen,'session')
        if type(session.get('complete')) is not bool:
            raise ValueError('Session completeness must be explicit')
        incomplete += not session['complete']
        seen_windows=set();rows=[]
        for window in session.get('windows',[]):
            unique_id(window,seen_windows,'decision window')
            rows.append(score_window(window,basis=='synchronized_capture_overlay'))
        if not rows:
            raise ValueError('Session has no annotated decision windows')
        all_rows.extend(rows)
        seen_nick=set();counts=Counter()
        for event in session.get('nickname_events',[]):
            unique_id(event,seen_nick,'nickname event')
            outcome=event.get('outcome')
            if outcome not in NICKNAME:
                raise ValueError('Unknown nickname outcome')
            counts[outcome]+=1
        nick.update(counts)
        # Anonymous session index, no arbitrary annotation contents copied.
        by_session.append(dict(session_number=len(by_session)+1,complete=session['complete'],
                               windows=summary(rows),nickname=dict(counts)))
    nickname_graded=nick['correct']+nick['wrong']+nick['unresolved']
    return dict(schema=1,measurement='independent postgame overlay correctness/availability, not battle-winning ability',
                timing_basis=basis,sessions=len(sessions),incomplete_sessions=incomplete,
                overall=summary(all_rows),
                by_kind={kind:summary([r for r in all_rows if r['kind']==kind]) for kind in sorted(KINDS)},
                nickname=dict(independently_checked=nickname_graded,correct=nick['correct'],
                              wrong=nick['wrong'],unresolved=nick['unresolved'],ungradable=nick['ungradable'],
                              correct_rate=(nick['correct']/nickname_graded if nickname_graded else None)),
                by_session=by_session)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('annotations',type=Path)
    args=parser.parse_args()
    try:
        print(json.dumps(score(json.loads(args.annotations.read_text(encoding='utf8'))),indent=2,allow_nan=False))
    except (ValueError,KeyError,TypeError) as exc:
        parser.error(str(exc))


if __name__=='__main__':
    main()
