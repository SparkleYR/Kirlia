"""Read-only audit of an already closed archive, not a monitor or planner."""
from collections import Counter
try:
    from .completed_hp import CompletedHP
    from .completed_action_windows import ActionWindows
    from .completed_opponent_moves import CompletedOpponentMoves
    from .completed_commander import CommanderReview, PARTNERS
    from .completed_species_hud import SpeciesHUD
    from .completed_reentry import Reentry
    from .completed_item_loss import ItemLossEvidence
    from .completed_strategy_evidence import ArchivedStrategy
    from .completed_state_contracts import ClosedStateContracts
except ImportError:
    from completed_hp import CompletedHP
    from completed_action_windows import ActionWindows
    from completed_opponent_moves import CompletedOpponentMoves
    from completed_commander import CommanderReview, PARTNERS
    from completed_species_hud import SpeciesHUD
    from completed_reentry import Reentry
    from completed_item_loss import ItemLossEvidence
    from completed_strategy_evidence import ArchivedStrategy
    from completed_state_contracts import ClosedStateContracts


class SessionReview:
    def __init__(self,data,species_names=False):
        self.data = data
        self.windows = {}
        self.result = None
        self.end = {}
        self.commander = CommanderReview()
        self.species = None
        if species_names:
            self.species = SpeciesHUD(data,enabled=True,slash_l=True)
        self.items = ItemLossEvidence(data)
        self.item_changes = set()
        self.current = {}
        self.strategy = ArchivedStrategy()
        self.opponent_moves = CompletedOpponentMoves(data) if species_names else None
        self.action_windows = ActionWindows(data) if species_names else None
        self.contracts = ClosedStateContracts(data)
        self.hp = CompletedHP(data) if species_names else None
        self.reentry = Reentry(data) if species_names else None

    def feed(self,row):
        if self.hp:
            self.hp.feed(row)
        if self.reentry:
            self.reentry.feed(row)
        if self.action_windows:
            self.action_windows.feed(row)
        self.commander.feed(row)
        if self.opponent_moves:
            self.opponent_moves.feed(row)
        self.contracts.feed(row)
        self.items.feed(row)
        if self.species:
            self.species.feed(row)
        kind = row['kind']
        if kind=='result_screen':
            self.result = row.get('outcome')
        if kind=='match_end':
            self.end = row
        v = row.get('observation') or {}
        self.current = v
        self.strategy.feed(v)
        snap = v.get('battle_state') or {}
        turn = snap.get('turn')
        if type(turn) is not int or turn<=0 or v.get('controls',{}).get('choice')!='fight_or_switch':
            return
        w = self.windows.setdefault(turn,dict(turn=turn,direct=False,reference=False,
                                              statuses=set(),withheld=set(),commander_spreads=set(),
                                              targeted_hidden_partner=set(),stage_corrections=set()))
        if v.get('suggestions') and not w['direct']:
            # A ready result can still be the deadline's unscored legal
            # shortlist. Record the first display, not a later refinement.
            a = v.get('analysis') or {}
            search = a.get('search') or {}
            if a.get('status')=='ready' and search.get('fallback') is True:
                w['first_search'] = 'fallback'
                if (search.get('requested_turns')==0
                        and (a.get('policy') or {}).get('reason')=='Search deadline reached'
                        and 'Legal shortlist only. Rollouts did not finish.' in (a.get('limits') or [])):
                    w['first_search'] = 'deadline_legal_shortlist_no_completed_rollout'
            elif (a.get('status')=='ready' and type(search.get('continuation_nodes')) is int
                  and search['continuation_nodes']>0):
                w['first_search'] = 'has_completed_continuations'
        w['direct'] |= bool(v.get('suggestions'))
        w['reference'] |= bool(v.get('decision_reference'))
        status = (v.get('analysis') or {}).get('status')
        if status in ('searching','ready','error','timeout','unavailable'):
            w['statuses'].add(status)
        for warn in v.get('warnings',[]):
            text = warn.get('text','')
            if 'Paired recommendations are withheld' in text:
                for side,word in [('own','own'),('opponent','opposing')]:
                    if f'second {word} slot is unreadable' in text:
                        w['withheld'].add(side)
        link = (snap.get('interactions') or {}).get('opponent') or {}
        if (link.get('host')=='dondozo' and link.get('partner') in PARTNERS and
            {m.get('species') for m in v.get('active',{}).get('opponent',[])}
            >= {link['host'],link['partner']}):
            # Only document the recorded first-ranked action, not alternatives,
            # and never infer damage from a title, move class or target list.
            for rec in v.get('suggestions',[])[:1]:
                for action in rec.get('actions',[]):
                    move = action.get('move')
                    if self.data.get('moves',{}).get(move,{}).get('target')=='allAdjacentFoes' and action.get('spread'):
                        w['commander_spreads'].add((move,link['host'],link['partner']))
                    elif action.get('target_side')=='foe' and action.get('target')==link['partner']:
                        w['targeted_hidden_partner'].add(move)
        for side in ('own','opponent'):
            replacements = self.commander.corrected(side,v)
            recorded = snap.get('pokemon',{}).get(side,{}).get('dondozo',{}).get('boosts',{})
            for stat,new in replacements.items():
                w['stage_corrections'].add((side,stat,recorded[stat],new))

    def apply(self,ledger):
        # This ledger was copied from a recording, not the monitor's ledger.
        changes = self.items.apply(ledger)
        self.item_changes.update(changes)
        # Apply only to a copy matching this exact, previously archived board.
        view = self.current
        snapshot = view.get('battle_state') or {}
        if ledger.turn != snapshot.get('turn'):
            return changes
        if self.reentry:
            self.reentry.apply(ledger)
        for side in ('own','opponent'):
            replace = self.commander.corrected(side,view)
            rec = ledger.mons.get(side,{}).get('dondozo') or {}
            recorded = snapshot.get('pokemon',{}).get(side,{}).get('dondozo',{}).get('boosts')
            if (replace and 'dondozo' in ledger.slots.get(side,{}).values()
                    and not rec.get('fainted') and rec.get('boosts')==recorded):
                rec['boosts'].update(replace)
        return changes

    def report(self):
        windows = []
        for turn,w in sorted(self.windows.items()):
            windows.append(dict(turn=turn,availability=('direct' if w['direct'] else
                                'reference_only' if w['reference'] else 'not_journaled'),
                                first_displayed_search=w.get('first_search'),
                                analysis_statuses=sorted(w['statuses']),
                                unreadable_slot_warning=sorted(w['withheld']),
                                commander_spreads=[dict(move=m,exposed_opponent=h,unreachable_partner=p)
                                                   for m,h,p in sorted(w['commander_spreads'])],
                                recorded_explicit_hidden_targets=sorted(w['targeted_hidden_partner']),
                                commander_stage_reconstruction=[dict(side=s,stat=k,archived=a,corrected=b)
                                                                 for s,k,a,b in sorted(w['stage_corrections'])]))
        log = self.end.get('telemetry',{})
        out = dict(outcome=self.end.get('outcome'),
                   matching_result_screen=self.result is not None and self.result==self.end.get('outcome'),
                   capture={k:log.get(k) for k in ('captured','capture_gaps','recognition_errors')},
                   availability_counts=dict(Counter(w['availability'] for w in windows)),
                   item_reconstructions=[dict(kind=p.kind,side=p.side,species=p.actor,evidence_turn=p.turn,value=p.value)
                                         for p in sorted(self.item_changes,key=lambda p:(p.turn,p.kind,p.side,p.actor,p.value))],
                   decisions=windows,
                   strategy_evidence=self.strategy.report(),
                   state_contract_warnings=self.contracts.report())
        if self.hp:
            out['low_hp_reconstruction'] = self.hp.report()
        if self.reentry:
            out['opponent_reentries'] = self.reentry.rows
        if self.action_windows:
            out['action_window_evidence'] = self.action_windows.report()
        if self.opponent_moves:
            out['opponent_move_reconciliation'] = self.opponent_moves.report()
        if self.species:
            out['verified_species_nameplates'] = self.species.report()
        return out
