"""Offline production frozen-model adapter for public-view benchmark positions.

Input JSONL: {"id": ..., "scenario": ..., "ledger": ..., "own_team": [six
registered own sets] or a Showdown own-team paste string, "opponent_preview": [six species IDs], "seconds_remaining": ...}.
The scenario and ledger are the public projection emitted by bench_public_view.cjs.
Only opponent species identities and observed ledger facts are used; hypothetical
opponent sets in the input scenario are intentionally discarded. No OCR/device,
hidden team data, future observations, training, or network calls are made.

Example:
 python tools/bench_frozen_bundle.py --database out/champions-md.db \
   --models /path/to/frozen/models --input out/public-positions.jsonl
Add --scenarios-only to intercept actual production simulator request arguments
without running search. Output is JSONL, written to stdout.
"""
import argparse
from copy import deepcopy
from contextlib import nullcontext
import json
from pathlib import Path
import sys
from subprocess import TimeoutExpired
import time

from kirlia.advisor import identifier
from kirlia.form_identity import registered_source
from kirlia.md_live import MDAdvisor
from kirlia.simulator.client import MD_FORMAT, SimulatorClient

SIDES = ('own', 'opponent')
SET_FIELDS = ('species', 'moves', 'ability', 'item', 'nature', 'evs')
STATE_FIELDS = ('hp', 'status', 'boosts', 'volatiles', 'fainted', 'confirmed_faint',
                'last_move', 'active_turns', 'item_active', 'was_active',
                'protect_chain', 'protected_turn')


def base(advisor, mon):
    return registered_source(advisor,mon)


def hydrate(advisor, sample):
    """Construct the advisor's recognized position, not a synthetic enemy sheet."""
    advisor.reset()
    advisor.manual_policy = True
    scenario = sample['scenario']
    ledger = sample['ledger']
    registered = sample['own_team']
    if isinstance(registered, str):
        validation = advisor.planner.client.validate(registered)
        if not validation['valid']:
            raise ValueError('Own-team paste failed pinned Champions validation')
        registered = validation['team']
    own_team = [{k: deepcopy(r[k]) for k in SET_FIELDS if k in r}
                for r in registered]
    preview = [identifier(x) for x in sample['opponent_preview']]
    if len(own_team) != 6 or len(preview) != 6 or len(set(preview)) != 6:
        raise ValueError('Supply exactly six registered own sets and six public opponent species')
    advisor.configure({'own_team': own_team, 'opponent_team': preview}, persist_team=False)
    if len(set(advisor.own_team)) != 6:
        raise ValueError('Own registration must contain six distinct species')
    turn = ledger['turn']
    if type(turn) is not int or turn < 1:
        raise ValueError('A recognized decision requires a positive turn number')
    advisor.ledger.turn = turn
    advisor.ledger.turn_source = 'public log projection'
    advisor.ledger.decision_open = True
    advisor.ledger.field.update(deepcopy(ledger.get('field', {})))
    for side in SIDES:
        advisor.ledger.sides[side].update(deepcopy(ledger.get('sides', {}).get(side, {})))
    active = {side: [] for side in SIDES}

    for side in SIDES:
        records = ledger['pokemon'][side]
        active_rows = scenario[side]
        if not 1 <= len(active_rows) <= 2:
            raise ValueError('Recognized position must contain one or two active members per side')
        active_ids = [r['species'] for r in active_rows]
        roster = advisor.own_team if side == 'own' else preview
        for mon, observed in records.items():
            canonical = base(advisor, mon)
            if canonical not in roster:
                raise ValueError('Observed species is not on the appropriate registered/preview six')
            if canonical != mon:
                advisor.ledger.forms[side][canonical] = mon
            if side == 'opponent' and not (observed.get('was_active') or observed.get('fainted')):
                raise ValueError('Opponent ledger records must come from public active-member observations')
            rec = advisor.ledger.mon(side, mon)
            rec.update({k:deepcopy(observed[k]) for k in STATE_FIELDS if k in observed})
            rec['status'] = rec.get('status') or None
            rec['was_active'] = bool(observed.get('was_active') or mon in active_ids)
            if side == 'opponent':
                # Only facts revealed in the log can enter known opponent sets.
                # Preserve the reveal even if the item has been consumed.
                facts = {k:deepcopy(observed[k]) for k in ('moves','ability','item')
                         if observed.get(k)}
                if 'moves' in facts:
                    facts['moves'] = advisor.legal_moves(mon, facts['moves'])[:4]
                if facts:
                    advisor.known[side][mon] = {'source':'public log observation', **facts}
        for slot, mon in enumerate(active_ids):
            if mon not in records or records[mon].get('fainted') or records[mon].get('hp') == 0:
                raise ValueError('Active identity must be observed, non-fainted')
            advisor.ledger.slots[side][slot] = mon
            active[side].append({'species':mon, 'slot':slot, 'hp':records[mon].get('hp')})

    # Own selected four and exact current-set data are private to own side only.
    advisor.brought = [base(advisor, m) for m in ledger['pokemon']['own']]
    if len(set(advisor.brought)) != 4:
        raise ValueError('Supply exactly four own brought members, including any fainted members')
    for member in scenario['own'] + scenario.get('bench', {}).get('own', []):
        mon = member['species']
        if mon not in ledger['pokemon']['own']:
            raise ValueError('Own simulated current set must identify a brought member')
        record = advisor.known['own'].setdefault(mon, {})
        record.update({k:deepcopy(member[k]) for k in (*SET_FIELDS,'move_pp') if k in member})
    position = {'phase':'battle', 'active':active, 'selecting':None, 'visible_moves':[],
            'controls':{'choice':'fight_or_switch','seconds_remaining':sample.get('seconds_remaining')},
            'suggestions':[], 'warnings':[], 'opponent_options':[], 'opponent_model':{},
            'battle_state':advisor.ledger.snapshot()}
    advisor.threats(position, [r['species'] for r in active['own']],
                    [r['species'] for r in active['opponent']])
    return position


class CapturedRequest(Exception):
    """Stop only when the production planner reaches its actual evaluator."""


def evaluate(advisor, sample, scenarios_only=False):
    started = time.perf_counter()
    position = hydrate(advisor, sample)
    prepared = time.perf_counter()
    planner = advisor.planner
    # Don't let an identical position silently skip the evaluator: each sample
    # is timed independently and its request must be available for the harness.
    planner.cache_key = None
    original = planner.evaluate_position
    request = None
    rpc_started = rpc_finished = None

    def capture(scenarios, state, joint, depth=2):
        nonlocal request, rpc_started, rpc_finished
        request = deepcopy({'scenarios':scenarios,'ledger':state,'joint':joint,'depth':depth})
        rpc_started = time.perf_counter()
        if scenarios_only:
            raise CapturedRequest
        try:
            return original(scenarios, state, joint, depth)
        finally:
            rpc_finished = time.perf_counter()

    planner.evaluate_position = capture
    try:
        planner.analyze(advisor, position)
    except CapturedRequest:
        position['analysis'] = {'status':'scenarios_only'}
    except TimeoutExpired:
        position['analysis'] = {'status':'timeout','error':'Simulator process exceeded the RPC or shutdown timeout'}
        position['warnings'].append({'level':'warning','text':'No validated ranked result before simulator timeout.'})
    finally:
        planner.evaluate_position = original
    ended = time.perf_counter()
    status = position.get('analysis',{}).get('status','waiting')
    return {'id':sample.get('id'),'model_id':advisor.model['model_id'],
            'status':status,'request':request,
            'experimental_first_entry_coverage':planner.experimental_first_entry_coverage,
            'results':None if status=='scenarios_only' else {
              'analysis':position.get('analysis'),'suggestions':position['suggestions'],
              'warnings':position['warnings'],'speed_estimates':position.get('speed_estimates'),
              'damage_estimates':position.get('damage_estimates')},
            'elapsed':{'preparation_s':prepared-started,
                       'construction_s':(rpc_started or ended)-prepared,
                       'simulator_rpc_s':rpc_finished-rpc_started if rpc_finished is not None else None,
                       'total_s':ended-started}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database', type=Path, required=True)
    parser.add_argument('--models', type=Path, required=True, help='Exact existing frozen bundle, never trained by this script')
    parser.add_argument('--input', type=Path, required=True, help='JSONL file or - for persistent stdin')
    parser.add_argument('--scenarios-only', action='store_true')
    parser.add_argument('--experimental-first-entry-coverage', action='store_true',
                        help='Offline practice only: reserve an uncertainty world for a compatible, omitted first-entry response')
    parser.add_argument('--timeout', type=float, default=60)
    args = parser.parse_args()
    if not (args.models/'manifest.json').is_file():
        parser.error('Exact frozen bundle manifest not found. No model will be generated.')
    source_context = nullcontext(sys.stdin) if str(args.input) == '-' else args.input.open(encoding='utf8')
    with SimulatorClient(format=MD_FORMAT,timeout=args.timeout) as client, source_context as source:
        advisor = MDAdvisor(args.database,client,args.models,
                            experimental_first_entry_coverage=args.experimental_first_entry_coverage)
        for line in source:
            if not line.strip():
                continue
            sample=json.loads(line)
            if not advisor.planner.client.running:
                old = advisor.planner.client
                try:
                    old.close()
                except TimeoutExpired:
                    pass
                advisor.planner.client = SimulatorClient(format=MD_FORMAT,timeout=args.timeout)
            try:
                result=evaluate(advisor,sample,args.scenarios_only)
            except (KeyError, ValueError, TypeError) as error:
                result={'id':sample.get('id'),'status':'invalid_input','error':str(error)}
            print(json.dumps(result,ensure_ascii=False,allow_nan=False),flush=True)
        # A timed-out production evaluator can replace its simulator client.
        if advisor.planner.client is not client:
            advisor.planner.close()


if __name__=='__main__':
    main()
