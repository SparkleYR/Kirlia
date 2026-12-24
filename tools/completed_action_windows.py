"""Postgame-only evidence about the player's action windows. No policy calls.

The caller has validated the entire journal including its terminal outcome.
All comparisons are against unmodified snapshots. Do not feed inferred data back
to a live ledger or use a later observation to repair an earlier cutoff.
"""
from collections import defaultdict
import re

try:
    from .completed_commander import banner_lines
    from .completed_state_contracts import _stamp
except ImportError:
    from completed_commander import banner_lines
    from completed_state_contracts import _stamp

from kirlia.advisor import identifier


def _board(view, snap, side):
    forms = snap.get('forms', {}).get(side, {})
    origins = {form: base for base, form in forms.items()}
    out = {}
    for mon in view.get('active', {}).get(side, []):
        species, slot = mon.get('species'), mon.get('slot')
        if not species or slot not in (0, 1) or slot in out or not (mon.get('hp') or 0) > 0:
            return {}
        out[slot] = origins.get(species, species)
    return out if len(set(out.values())) == len(out) else {}


class Votes:
    def __init__(self):
        self.events = defaultdict(set)

    def add(self, event, at, frame):
        self.events[event].add((at, frame))

    def times(self, event, count=1, *, after=float('-inf'), before=None):
        # Same screenshot read by two OCR pipelines counts only once.
        stamps, frames = set(), set()
        for at, frame in sorted(self.events.get(event, ())):
            if at <= after or (before and at >= before) or at in stamps or frame in frames:
                continue
            stamps.add(at)
            frames.add(frame)
        ordered = sorted(stamps)
        for i in range(len(ordered) - count + 1):
            if ordered[i+count-1] - ordered[i] <= 4:
                return ordered[i:i+count]
        return []


class ActionWindows:
    def __init__(self, data):
        self.moves = data.get('moves', {})
        self.labels = {k: m.get('name','').casefold() for k,m in data.get('species',{}).items()}
        self.turn = 0
        self.start = float('-inf')
        self.board = {}
        self.opp = set()
        self.own_names = set()
        self.rec = {}
        self.known = {}
        self.votes = Votes()
        self.rows = []
        self.selections = {}
        self.broken = False

    def _observe(self, text, at, frame):
        # Do not carry through a possible intervening cure; attribution isn't
        # needed to abstain. A menu restriction, if any, remains separate.
        if 'mental herb' in text.casefold():
            self.votes.add(('herb', '', '', ''), at, frame)
        s = ' '.join(text.casefold().replace('’', "'").split()).strip('!.')
        side = 'opponent' if s.startswith('the opposing ') else 'own'
        if side == 'opponent':
            s = s[len('the opposing '):]
        patterns = [('use', r"(.+?) used (.+)"), ('lock', r"(.+?) must do an encore"),
                    ('menu', r"(.+?) can only use (.+)"), ('leave', r"(.+?), come back"),
                    ('arrive', r"go! (.+)"), ('faint', r"(.+?) fainted"),
                    ('clear', r"(.+?)(?:'s encore (?:ended|wore off)| shook off the encore)")]
        for kind, pattern in patterns:
            m = re.fullmatch(pattern, s)
            if not m:
                continue
            actor = identifier(m[1])
            if self.labels.get(actor) != m[1] or (side == 'own' and actor not in self.own_names
                    or side == 'opponent' and actor not in self.opp):
                return
            move = identifier(m[2]) if len(m.groups()) == 2 else ''
            if move and self.moves.get(move, {}).get('name','').casefold() != m[2]:
                return
            self.votes.add((kind, side, actor, move), at, frame)
            return

    def _events(self, kind, actor, *, side='own', move='', n=1, after=float('-inf'), before=None):
        return self.votes.times((kind, side, actor, move), n, after=after, before=before)

    def _boards(self, v, snap):
        own = _board(v, snap, 'own')
        enemy = _board(v, snap, 'opponent')
        forms = snap.get('forms', {}).get('own', {})
        archive = snap.get('pokemon', {}).get('own', {})
        rec = {a: archive.get(forms.get(a, a), {}) for a in own.values()}
        return own, enemy, rec

    def _advance(self, v, snap, turn, at):
        own, enemy, rec = self._boards(v, snap)
        if not self.broken and self.turn and turn == self.turn + 1 and own and enemy and at is not None and at > self.start:
            for slot, actor in own.items():
                if actor not in self.own_names or actor not in rec:
                    continue
                now = rec[actor]
                if actor == self.board.get(slot):
                    self._encore(actor, now, at)
                else:
                    self._entry(slot, actor, now, at)
        self.turn, self.start, self.board, self.rec = turn, at if at is not None else float('-inf'), own, rec
        self.votes = Votes()
        self.broken = not (own and enemy and at is not None)
        self.opp = set(enemy.values())
        teams = [v.get(s + '_team') or [] for s in ('own','opponent')]
        opp_roster = {m.get('species') for m in teams[1] if m.get('species')}
        # Missing roster or a mirror: do not interpret an unprefixed actor OCR.
        self.known = {m.get('species'): {identifier(x) for x in m.get('moves', []) if isinstance(x, str)}
                      for m in teams[0] if m.get('species')}
        self.own_names = set(self.known) - opp_roster if len(opp_roster) == 6 else set()

    def _interrupted(self, actor, before):
        return any(self._events(k, actor, before=before) for k in ('leave','faint','clear','arrive'))

    def _encore(self, actor, now, cutoff):
        prior = self.rec.get(actor) or {}
        move = prior.get('last_move')
        if (not move or move not in self.moves or prior.get('last_move_turn') != self.turn - 1
                or now.get('last_move') != move or now.get('last_move_turn') != self.turn
                or self._interrupted(actor, cutoff)
                or self.votes.times(('herb','','',''), before=cutoff)):
            return
        # The move-use banner alone doesn't prove Encore succeeded, or whom
        # it targeted. Require distinct source, target and repeat events in order.
        starts = [self._events('use', foe, side='opponent', move='encore', n=2, before=cutoff)
                  for foe in self.opp]
        starts = [s[1] for s in starts if s]
        if len(starts) != 1:
            return
        lock = self._events('lock', actor, after=starts[0], before=min(cutoff, starts[0]+15))
        if not lock or not self._events('use', actor, move=move, n=2, after=lock[0], before=min(cutoff, lock[0]+15)):
            return
        if any(self.votes.times(e, before=cutoff) for e in self.votes.events
               if e[:3] == ('use', 'own', actor) and e[3] != move):
            return
        self.rows.append(dict(turn=self.turn+1, kind='encore_evidence_at_first_board',
                              application_turn=self.turn, actor=actor, move=move,
                              archived_encore_present='encore' in (now.get('volatiles') or {})))

    def _entry(self, slot, actor, now, cutoff):
        old = self.board.get(slot)
        if (not old or actor in self.board.values() or now.get('active_turns') is not None
                or now.get('last_move') or now.get('last_move_turn') or now.get('fainted')
                or 'fakeout' not in self.known.get(actor, set())):
            return
        depart = self._events('leave', old, n=2, before=cutoff)
        if not depart:
            return
        arrive = self._events('arrive', actor, n=2, after=depart[1], before=min(cutoff, depart[1]+15))
        if not arrive:
            return
        # Do not pair a sendout with the wrong departing slot, or a later
        # re-entry after this actor moved. In a double switch evidence may be
        # incomplete: abstain rather than guessing the order.
        for event in self.votes.events:
            kind, side, name, _ = event
            if side != 'own':
                continue
            if (name == actor and kind in ('leave','faint','use')
                    and self.votes.times(event, before=cutoff)):
                return
            if (kind in ('leave','arrive','faint') and name not in (old,actor)
                    and self.votes.times(event, after=depart[1], before=arrive[0])):
                return
        self.rows.append(dict(turn=self.turn+1, kind='fresh_fake_out_entry_at_first_board',
                              switch_turn=self.turn, actor=actor, slot=slot,
                              archived_active_turns=None, evidenced_active_turns=0))

    def _menu(self, at):
        for event in self.votes.events:
            kind, side, actor, move = event
            if kind != 'menu' or side != 'own' or actor not in self.board.values():
                continue
            if any(r['kind'] == 'observed_move_restriction' and r['turn'] == self.turn
                   and r['actor'] == actor and r['move'] == move for r in self.rows):
                continue
            proof = self.votes.times(event, 2)
            if (not proof or self._interrupted(actor, at) or any(
                    self.votes.times(e, before=proof[1]) for e in self.votes.events
                    if e[:3] == ('use', 'own', actor))):
                continue
            self.rows.append(dict(turn=self.turn, kind='observed_move_restriction',
                                  actor=actor, move=move, _proof_at=proof[1],
                                  _already_displayed=self.turn in self.selections))

    def feed(self, row):
        if row.get('kind') in ('capture_gap','capture_error','recognition_error'):
            self.broken = True
            self.votes = Votes()
            return
        if row.get('kind') not in ('engine_observation','event_ocr'):
            return
        v = row.get('observation') or {}
        snap = v.get('battle_state') or {}
        turn = snap.get('turn')
        at = _stamp(row)
        frame = row.get('frame')
        fight = (v.get('controls') or {}).get('choice') == 'fight_or_switch'
        if fight and type(turn) is int and turn > self.turn:
            self._advance(v, snap, turn, at)
        if not self.turn or at is None or at < self.start or self.broken or (turn and turn != self.turn):
            return
        if fight and not self.selections.get(turn) and v.get('suggestions'):
            first = v['suggestions'][0]
            if isinstance(first, dict):
                actions = {}
                for a in first.get('actions', []):
                    if not isinstance(a, dict) or not isinstance(a.get('actor'), str):
                        continue
                    move = a.get('move')
                    if isinstance(move, str) and move in self.moves and not a.get('switch_to'):
                        actions[a['actor']] = move
                    elif not move and a.get('switch_to') in self.known:
                        actions[a['actor']] = 'switch'
                origins = {form:base for base,form in snap.get('forms',{}).get('own',{}).items()}
                self.selections[turn] = (at, {origins.get(a, a): m for a, m in actions.items()})
        if not frame:
            return
        menu_seen = False
        for line in banner_lines(row):
            self._observe(line, at, frame)
            menu_seen |= 'can only use' in line
        if menu_seen:
            self._menu(at)

    def report(self):
        out = []
        for item in self.rows:
            r = dict(item)
            proof = r.pop('_proof_at', None)
            displayed = r.pop('_already_displayed', False)
            at, actions = self.selections.get(r['turn'], (None, {}))
            selected = actions.get(r['actor'])
            if selected:
                r['first_displayed_action'] = selected
                if r['kind'] != 'fresh_fake_out_entry_at_first_board':
                    r['different_move_displayed'] = selected not in (r['move'], 'switch')
                if proof:
                    r['menu_corroboration'] = 'after_first_display' if displayed or proof > at else 'by_first_display'
            if proof and any(x['turn'] == r['turn'] and x['actor'] == r['actor']
                             and x['kind'] == r['kind'] and x['move'] != r['move'] for x in self.rows):
                r['conflicting_menu_evidence'] = True
                r.pop('different_move_displayed', None)
            out.append(r)
        return dict(scope='Closed game, own named Pokémon only. Application plus repeated move is prior '
                    'evidence, not an exact expiry. A later menu warning is reported separately; it does '
                    'not identify the cause or rewrite the earlier decision. A fresh entry establishes '
                    'the Fake Out entry condition only, not its best target, flinch, or winning value.',
                    findings=out)
