"""Chronological offline OCR replay with frozen production M-D advisor.

Archive has OCR and contemporaneous image-derived labels, not screenshots.
Previous advice and future battle events are never passed to the planner.
Computes a single selected window synchronously, not physical device latency.
Only anonymous counts, statuses and timing are written to stdout.

Example (if original own team is the shipped practice sheet):
 PYTHONPATH=src/python python tools/replay_phone_prefix.py --trace /private/trace.jsonl.gz \
   --database out/champions-md.db --models /private/models --practice-sheet
Otherwise set --own-team /private/original-team.txt. No assets are copied.
"""
import argparse
import gzip
import json
from pathlib import Path
import time
from types import SimpleNamespace

from kirlia.md_live import MDAdvisor
from kirlia.server import practice_sheet
from kirlia.simulator.client import SimulatorClient, MD_FORMAT
from kirlia import manual_state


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


def replay(trace, advisor, target='fight_or_switch', min_turn=3, observation_index=None):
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
    # This flag substitutes the image-presence decision path; image readers are
    # replaced above. Earlier planner calls are skipped to keep this replay
    # focused on the selected decision rather than repeated old recommendations.
    advisor._observe = lambda ocr, image, streaming: observe(ocr, True, streaming)
    advisor.preview_advice = lambda _: None
    seen = 0
    try:
        with gzip.open(trace, 'rt', encoding='utf8') as source:
            for line in source:
                event = json.loads(line)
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
                advisor.battle_advice = search if chosen else lambda view: manual_state.pending_slot(advisor, view)
                started = time.perf_counter()
                view = advisor.observe_manual(event['ocr'])
                if chosen:
                    analysis = view.get('analysis', {})
                    return {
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
        return {'status':'target_not_found','chronological_engine_observations':seen}
    finally:
        advisor._observe = observe
        advisor.battle_advice = search
        advisor.preview_advice = original_preview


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
    args = parser.parse_args()
    original = practice_sheet()['paste'] if args.practice_sheet else args.own_team.read_text(encoding='utf8')
    with SimulatorClient(format=MD_FORMAT,timeout=args.timeout) as client:
        advisor = MDAdvisor(args.database,client,args.models)
        checked = client.validate(original)
        if not checked['valid'] or len(checked['team']) != 6:
            parser.error('The original own six must be legal under the pinned M-D format.')
        advisor.configure(dict(own_team=checked['team']))
        result = replay(args.trace,advisor,args.target,args.min_turn,args.observation_index)
        print(json.dumps(result,ensure_ascii=False,allow_nan=False),flush=True)
        if advisor.planner.client is not client:
            advisor.planner.close()


if __name__ == '__main__':
    main()
