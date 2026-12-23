"""Offline aggregate state review of completed M-D game(s); no inference or device.

Reconciles positive OCR evidence against each recorded first fight board.
Default output contains counts only. Optional order review uses species and move
labels, not player names or raw OCR. Does not alter input.
"""
import argparse
from copy import deepcopy
import json
from types import SimpleNamespace
from kirlia.advisor import LiveAdvisor
from kirlia.battle_state import BattleLedger
try:
    from .completed_replay_state import Evidence, completed_journal, counts
    from .postgame_order_evidence import OrderReview
    from .completed_session_review import SessionReview
except ImportError:
    from completed_replay_state import Evidence, completed_journal, counts
    from postgame_order_evidence import OrderReview
    from completed_session_review import SessionReview


def review(path, data, review_order=False, *, battle_review=False, species_names=False):
    session = SessionReview(data,species_names) if battle_review or species_names else None
    state = Evidence(data)
    order = OrderReview(data) if review_order else None
    repaired, windows = set(), []
    seen = set()
    with completed_journal(path) as f:
        for line in f:
            row = json.loads(line)
            state.feed(row)
            if session: session.feed(row)
            if order:order.feed(row)
            view = row.get('observation') or {}
            if view.get('controls',{}).get('choice')!='fight_or_switch':
                continue
            snap = view['battle_state']
            turn = snap['turn']
            if turn in seen or not turn or not all(view['active'].values()):
                continue
            seen.add(turn)
            ledger = BattleLedger()
            ledger.turn = turn
            ledger.forms = deepcopy(snap['forms'])
            ledger.mons = deepcopy(snap['pokemon'])
            ledger.field = deepcopy(snap.get('field',{}))
            ledger.slots = {s:{m['slot']:m['species'] for m in members
                               if m.get('slot') in (0,1) and m.get('species')}
                            for s,members in view['active'].items()}
            # Note updates are intentionally not persisted by this aggregate CLI.
            detached = SimpleNamespace(data=data,ledger=ledger,note=lambda *args,**kwargs:None)
            changes = state.apply(detached)
            if session:
                session.contracts.guard(turn,changes)
                session.apply(ledger)
            repaired.update(changes)
            windows.append({'turn':turn,'changes':counts(changes)})
    result=dict(measurement='archived board versus prior corroborated evidence, not battle outcomes',
                decision_turns=len(windows),unique_disagreements=counts(repaired),windows=windows)
    if order:result['order_review']=order.report()
    if session: result['completed_battle_review']=session.report()
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--database',required=True)
    p.add_argument('--order-review',action='store_true',help='Include local postgame species/move labels, not player identities')
    p.add_argument('--battle-review',action='store_true',help='Review recommendation availability, Commander and item evidence in a completed file')
    p.add_argument('--species-names',action='store_true',help='Enable strict, corroborated real-name HUD reconstruction (implies --battle-review). Leave off for nickname games.')
    p.add_argument('trace',nargs='+')
    args = p.parse_args()
    data = LiveAdvisor(args.database).data
    print(json.dumps([review(path,data,args.order_review,battle_review=args.battle_review,species_names=args.species_names) for path in args.trace],indent=2))


if __name__=='__main__':
    main()
