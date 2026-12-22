"""Chronological offline OCR replay with frozen production M-D advisor.

Archive has OCR and contemporaneous image-derived labels, not screenshots.
Previous advice and future battle events are never passed to the planner.
Computes a single selected window synchronously, not physical device latency.
Diagnostics default to aggregate counts, statuses and timing. An explicitly
requested conditional transform comparison also names its species and move.

Example (if original own team is the shipped practice sheet):
 PYTHONPATH=src/python python tools/replay_phone_prefix.py --trace /private/trace.jsonl.gz \
   --database out/champions-md.db --models /private/models --practice-sheet
Otherwise set --own-team /private/original-team.txt. No assets are copied.
"""
import argparse
from copy import deepcopy
import gzip
import json
import subprocess
from pathlib import Path
import time
from types import SimpleNamespace

from kirlia.md_live import MDAdvisor
from kirlia.server import practice_sheet
from kirlia.simulator.client import SimulatorClient, MD_FORMAT
from kirlia import manual_state
try:
    from .completed_replay_state import Evidence, completed_journal, counts
except ImportError:  # direct CLI invocation
    from completed_replay_state import Evidence, completed_journal, counts


def eligible(view, target, min_turn):
    if (view.get('controls', {}).get('choice') != target
            or view.get('battle_state', {}).get('turn', 0) < min_turn):
        return False
    if target != 'fight_or_switch':
        return True
    active = view.get('active', {})
    return (not (view.get('suggestions') or view.get('decision_reference'))
            and all(len(active.get(side, [])) == 2 for side in ('own', 'opponent'))
            and all(member.get('hp') != 0 for side in active.values() for member in side))


def kernel_counts(model):
    """Public aggregate: no actor/target names or state from the archive."""
    search = model.get('search', {})
    return {
        'raw_ranked_count': len(model.get('recommendations', [])),
        'worlds': [{'legal_joint': w.get('legal_joint'), 'screened_joint': w.get('screened_joint')}
                   for w in model.get('scenarios', [])],
        'candidate_counts': search.get('candidate_counts', {}),
        'refined_candidates': search.get('refined_candidates'),
        'policy_active': (model.get('policy') or {}).get('active'),
    }


def replay(trace, advisor, target='fight_or_switch', min_turn=3, observation_index=None,
           diagnose=False, counterfactual=None, *, review_state=False, compare_transform=None):
    if compare_transform and not review_state:
        raise ValueError('Transformation review requires a completed recording')
    inspect_needed = bool(diagnose or counterfactual or compare_transform)
    review = Evidence(advisor.data) if review_state else None
    corrected = set()
    current = {}
    # Only same-frame archived observations of icons/HP substitute absent pixels.
    advisor.full_own_bar = lambda *_: False
    advisor.icons = SimpleNamespace(
        preview=lambda *args, **kwargs: current.get('preview_icons', []),
        hud=lambda *_: {
            m['slot']: m['species'] for m in current.get('active', {}).get('opponent', [])
            if m.get('source') == 'HUD portrait'})
    advisor.bar_health = lambda image, x: next((
        m['hp'] for m in current.get('active', {}).get('opponent', [])
        if m.get('hp') is not None and abs(x - m.get('x', 0)) < .05), None)
    observe, search = advisor._observe, advisor.battle_advice
    original_preview = advisor.preview_advice
    evaluate = advisor.planner.evaluate_position if inspect_needed else None
    debug = {}
    frozen = {}

    def inspect(scenarios, state, joint, depth=2):
        debug['joint_requested'] = joint
        debug['requested_depth'] = depth
        debug['own_move_counts'] = [[len(m.get('moves', [])) for m in w['own']] for w in scenarios]
        debug['foe_move_counts'] = [[len(m.get('moves', [])) for m in w['opponent']] for w in scenarios]
        debug['known_own_hp'] = [[state.get('pokemon', {}).get('own', {}).get(m['species'], {}).get('hp') is not None
                                  for m in w['own']] for w in scenarios]
        debug['scenario_known_four'] = [w.get('known_four', {}) for w in scenarios]
        if counterfactual or compare_transform:
            frozen.update(scenarios=deepcopy(scenarios), state=deepcopy(state), joint=joint, depth=depth)
        answer = evaluate(scenarios, state, joint, depth)
        debug['kernel'] = kernel_counts(answer)
        if review is not None:
            # Aggregate decision evidence; never emit the submitted sheet or raw OCR.
            debug['postgame'] = {
                'corrections': counts(corrected),
                'known_used_mega_sides': sum(bool(v) for v in state['forms'].values()),
                'fresh_opponent_slots': sum(state['pokemon']['opponent'].get(m['species'],{}).get('active_turns')==0
                                            for m in scenarios[0]['opponent']),
                'guard_chain_on_previous_turn': sum(
                    bool(v.get('protect_chain')) and v.get('protected_turn')==state['turn']-1
                    for side in state['pokemon'].values() for v in side.values()),
                'opponent_fakeout_sets': sum(any('fakeout' in m.get('moves',[]) for m in world['opponent'])
                                              for world in scenarios),
                'screened_fakeout_replies': [sum(any(a.get('move')=='fakeout' for a in r['actions'])
                                                for r in w.get('responses',[])) for w in answer.get('scenarios',[])],
                'root_samples': answer.get('search',{}).get('root_samples'),
                'refinement_samples': answer.get('search',{}).get('refinement_samples'),
            }
        debug['raw_rejected_by_registered_moves'] = sum(
            not all(a.get('kind') == 'switch' or a.get('move') in advisor.legal_moves(a['actor'], [a.get('move')])
                    for a in r.get('actions', []))
            for r in answer.get('recommendations', [])
        )
        return answer
    if inspect_needed:
        advisor.planner.evaluate_position = inspect
    # This flag substitutes the image-presence decision path; image readers are
    # replaced above. Earlier planner calls are skipped to keep this replay
    # focused on the selected decision rather than repeated old recommendations.
    advisor._observe = lambda ocr, image, streaming: observe(ocr, True, streaming)
    advisor.preview_advice = lambda _: None
    seen = 0
    try:
        with (completed_journal(trace) if review is not None else gzip.open(trace, 'rt', encoding='utf8')) as source:
            for line in source:
                event = json.loads(line)
                if review is not None:
                    review.feed(event)
                    corrected.update(review.apply(advisor))
                if event['kind'] == 'event_ocr':
                    advisor.observe_manual_events(event['ocr'])
                    continue
                if event['kind'] != 'engine_observation':
                    continue
                seen += 1
                current = event['observation']
                if current.get('phase') == 'preview' and len(current.get('brought', [])) == 4:
                    # These are contemporaneous selected-tab readings, not a
                    # recommendation or a roster inferred from later turns.
                    advisor.brought = list(current['brought'])
                chosen = (seen == observation_index if observation_index is not None
                          else eligible(current, target, min_turn))
                advice = search if chosen else lambda view: manual_state.pending_slot(advisor, view)
                def decide(view):
                    if review is not None:
                        # The base decoder has now reconciled the current HUD slots.
                        corrected.update(review.apply(advisor))
                    return advice(view)
                advisor.battle_advice = decide
                started = time.perf_counter()
                view = advisor.observe_manual(event['ocr'])
                if chosen:
                    analysis = view.get('analysis', {})
                    report = {
                        'chronological_engine_observations': seen,
                        'turn': view['battle_state']['turn'],
                        'phase': view['phase'],
                        'active_counts': {side:len(rows) for side,rows in view['active'].items()},
                        'analysis_status': analysis.get('status'),
                        'recommendation_count': len(view.get('suggestions', [])),
                        'reference_count': len(view.get('decision_reference', [])),
                        'raw_ranked_count':len(analysis.get('top_recommendations', [])),
                        'compute_seconds': time.perf_counter() - started,
                        'sampled_scenarios': analysis.get('scenario_count'),
                        'error': bool(analysis.get('error')),
                        'evidence_mode': 'archived_ocr_and_same_frame_image_labels; no prior search'}
                    if review is not None:
                        report['postgame_state']={'proved':counts(review.proofs),'corrected':counts(corrected)}
                    if inspect_needed:
                        debug['active_hp_known'] = {side: [m.get('hp') is not None for m in rows]
                                                    for side, rows in view['active'].items()}
                        debug['registered_move_conflicts'] = sum(
                            bool(advisor.known['own'].get(m['species'], {}).get('moves_conflict'))
                            for m in view['active']['own'])
                        debug['analysis_ready'] = analysis.get('status') == 'ready'
                        debug['recommendation_count_after_mapping'] = len(view.get('suggestions', []))
                        report['diagnostic'] = debug
                    if compare_transform and frozen:
                        cmd=['node',str(Path(__file__).resolve().with_name('postgame_transform_bounds.cjs'))]
                        p = subprocess.run(cmd,input=json.dumps({'scenarios':frozen['scenarios'],'ledger':frozen['state'],
                                                'query':list(compare_transform)}),text=True,encoding='utf8',
                                           capture_output=True,check=True,timeout=60)
                        report['conditional_transform']=json.loads(p.stdout)
                    if counterfactual and frozen:
                        hypothetical = deepcopy(frozen)
                        hypothetical['state'] = deepcopy(frozen['state'])
                        if counterfactual == 'single-world':
                            hypothetical['scenarios'] = hypothetical['scenarios'][:1]
                        elif counterfactual == 'force-joint':
                            hypothetical['joint'] = True
                        # This computes a separate, explicitly hypothetical
                        # offline kernel call, never displayed as live advice.
                        start_cf = time.perf_counter()
                        try:
                            answer = evaluate(**hypothetical)
                            report['counterfactual'] = {
                                'kind': counterfactual, 'compute_seconds': time.perf_counter() - start_cf,
                                **kernel_counts(answer)}
                        except Exception as exc:
                            report['counterfactual'] = {'kind': counterfactual, 'error_type': type(exc).__name__}
                    return report
        return {'status':'target_not_found','chronological_engine_observations':seen}
    finally:
        advisor._observe = observe
        advisor.battle_advice = search
        advisor.preview_advice = original_preview
        if inspect_needed:
            advisor.planner.evaluate_position = evaluate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--trace',type=Path,required=True)
    parser.add_argument('--models',type=Path,required=True)
    parser.add_argument('--database',type=Path,required=True)
    team = parser.add_mutually_exclusive_group(required=True)
    team.add_argument('--own-team',type=Path)
    team.add_argument('--practice-sheet',action='store_true')
    parser.add_argument('--target',choices=['fight_or_switch','switch_selection','move_selection','target_selection'],
                        default='fight_or_switch')
    parser.add_argument('--min-turn',type=int,default=3)
    parser.add_argument('--observation-index',type=int,help='Override phase filter; 1-based chronological engine observation index')
    parser.add_argument('--timeout',type=float,default=60)
    mode=parser.add_mutually_exclusive_group()
    mode.add_argument('--review-state',dest='review_state',action='store_true',
                      help='Reconcile evidence in a completed M-D archive (CLI default)')
    mode.add_argument('--legacy-state',dest='review_state',action='store_false',
                      help='Reproduce the original decoder without retrospective repairs')
    parser.set_defaults(review_state=True)
    parser.add_argument('--entry-coverage',action='store_true',
                        help='Completed-review experiment only: test the existing alternative first-entry set selection')
    parser.add_argument('--compare-transform',nargs=3,metavar=('OWN_ACTOR','MOVE','FOE_TARGET'),
                        help='Offline conditional damage check before/after a legal enemy Mega, within each modeled set')
    parser.add_argument('--diagnose', action='store_true', help='Anonymous eligibility/kernel/adapter counts')
    parser.add_argument('--counterfactual', choices=['single-world','force-joint'],
                        help='After ordinary prediction, run one explicitly hypothetical kernel call')
    args = parser.parse_args()
    if args.compare_transform and not args.review_state:
        parser.error('--compare-transform requires completed review')
    if args.entry_coverage and not args.review_state:
        parser.error('--entry-coverage requires --review-state and a completed recording')
    if args.review_state:
        # Fail before starting a model or simulator on an unfinished recording.
        with completed_journal(args.trace):
            pass
    original = practice_sheet()['paste'] if args.practice_sheet else args.own_team.read_text(encoding='utf8')
    with SimulatorClient(format=MD_FORMAT,timeout=args.timeout) as client:
        advisor = MDAdvisor(args.database,client,args.models,experimental_first_entry_coverage=args.entry_coverage)
        checked = client.validate(original)
        if not checked['valid'] or len(checked['team']) != 6:
            parser.error('The original own six must be legal under the pinned M-D format.')
        advisor.configure(dict(own_team=checked['team']))
        result = replay(args.trace,advisor,args.target,args.min_turn,args.observation_index,args.diagnose,args.counterfactual,review_state=args.review_state,compare_transform=args.compare_transform)
        print(json.dumps(result,ensure_ascii=False,allow_nan=False),flush=True)
        if advisor.planner.client is not client:
            advisor.planner.close()


if __name__ == '__main__':
    main()
