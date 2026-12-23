"""Conservative Knock Off attribution for completed M-D journal review only.

The archived ledger can assign an item's loss to the wrong side if a species is
registered on both rosters. Only correct detached boards after a corroborated
attack and removal banner with unambiguous occupancy. Never infer a new item.
"""
from dataclasses import dataclass
from copy import deepcopy
import re

from kirlia.advisor import identifier


@dataclass(frozen=True)
class ItemLossProof:
    kind: str
    side: str
    actor: str
    turn: int
    value: str = ''


class ItemLossEvidence:
    # Any such action could supersede the observation by transferring/replacing
    # an item. Abstain from carrying a repair through an observed discontinuity.
    ITEM_CHANGERS = {
        'trick', 'switcheroo', 'bestow', 'recycle', 'thief', 'covet',
        'fling', 'corrosivegas', 'incinerate', 'knockoff',
    }
    SOURCE = 'postgame observed Knock Off'
    ITEM_EVENTS = re.compile(
        r'\b(?:harvest|pickup|pickpocket|magician|symbiosis|recycle|trick|switcheroo|'
        r'obtained|received|regained|stole|swapped|restored (?:its|the) item|ate its|used up its|consumed)\b', re.I)

    def __init__(self, data):
        self.items = data['items']
        self.board = {}
        self.baseline = {}
        self.turn = 0
        self.board_at = ''
        self.move = None
        self.votes = {}
        self.proofs = {}
        self.mirror = {}

    def _clear(self):
        self.proofs.clear()
        self.mirror.clear()
        self.votes.clear()

    def _decision(self, view, at):
        if view.get('controls', {}).get('choice') != 'fight_or_switch':
            return
        snap = view.get('battle_state', {})
        turn = snap.get('turn')
        if not isinstance(turn, int) or turn <= 0 or turn < self.turn:
            return
        board = {}
        for side in ('own', 'opponent'):
            mons = view.get('active', {}).get(side, [])
            valid = {m['slot']:m['species'] for m in mons
                     if m.get('slot') in (0,1) and m.get('species') and (m.get('hp') or 0)>0
                     and not m.get('battle', {}).get('fainted')}
            if not valid or len(valid) != len(mons) or len(set(valid.values())) != len(valid):
                return
            aliases = {form:base for base,form in snap.get('forms', {}).get(side, {}).items()}
            board[side] = {aliases.get(species, species) for species in valid.values()}
        if turn > self.turn:
            self.turn, self.board_at = turn, at
            self.board, self.baseline = board, deepcopy(snap)
            self.move, self.votes = None, {}
        elif not self.board and not self.board_at:
            self.board, self.baseline = board, deepcopy(snap)
            self.board_at = at

    def feed(self, row):
        if row['kind'] in ('capture_error', 'capture_gap'):
            self._clear()
            self.board, self.move = {}, None
            return
        if row['kind'] not in ('event_ocr', 'engine_observation'):
            return
        at = row.get('captured_at') or row.get('at', '')
        if not at or (self.board_at and at < self.board_at):
            return
        if row['kind'] == 'engine_observation':
            self._decision(row['observation'], at)
        if not self.turn:
            return
        ocr = row.get('ocr', {})
        height = ocr.get('height', 0)
        for line in ocr.get('lines', []):
            words = line.get('words') or []
            if height and words and .50 < min(w['y'] for w in words)/height < .87:
                self._line(line['text'], at)

    @staticmethod
    def _label(raw):
        raw = raw.strip()
        opposing = raw.lower().startswith('the opposing ')
        return ('opponent' if opposing else 'own'), identifier(raw[13:] if opposing else raw)

    def _line(self, text, at):
        text = ' '.join(text.replace('’', "'").strip().split())
        use = re.fullmatch(r"(.+?) used (.+?)[!.]", text, re.I)
        if use:
            side, species = self._label(use[1])
            move = identifier(use[2])
            key = (self.turn, side, species, move)
            if move in self.ITEM_CHANGERS and key != self.move:
                self._clear()
            if key != self.move:
                self.move, self.votes = key, {}
            return
        removal = re.fullmatch(r"(.+?) knocked off (.+?)'s ([\w .:'-]+)[!.]", text, re.I)
        if removal:
            source_side, source = self._label(removal[1])
            target_side, target = self._label(removal[2])
            item = identifier(removal[3])
            if (self.move != (self.turn, source_side, source, 'knockoff') or
                    source not in self.board.get(source_side, set()) or item not in self.items):
                return
            owners = [s for s, mons in self.board.items() if target in mons]
            if len(owners) != 1 or owners[0] != target_side:
                return
            if target_side == source_side: # not reconstructing an allied-hit banner
                return
            proof = ItemLossProof('item_loss', target_side, target, self.turn, item)
            self.votes.setdefault(proof, set()).add(at)
            # Conflicting candidates cannot be resolved from two old captures.
            if len(self.votes) != 1 or len(self.votes[proof]) < 2:
                if len(self.votes) > 1:
                    for candidate in self.votes:
                        self.proofs.pop((candidate.side, candidate.actor), None)
                return
            self.proofs[target_side, target] = proof
            other = source_side
            # A benched mirror's old item status is only restorable if the
            # archive later attributes this exact event to it. Do not claim
            # the held item or overwrite an unrelated prior loss.
            prior_form = self.baseline.get('forms', {}).get(other, {}).get(target, target)
            prior = self.baseline.get('pokemon', {}).get(other, {}).get(prior_form)
            if (target not in self.board[other] and prior and prior.get('item_active') is not False
                    and 'itemlost' not in prior.get('volatiles', {})):
                self.mirror[proof] = (other, prior.get('item_active'), prior.get('item_source'))
            return
        if self.ITEM_EVENTS.search(text):
            self._clear()
        # A withdrawal/replacement/faint before the removal invalidates the
        # original active-board proof; do not guess at animation occupancy.
        if re.search(r'\b(?:withdrew|sent out|come back|fainted)\b|^go!', text, re.I):
            self.board, self.move, self.votes = {}, None, {}

    def apply(self, ledger):
        changed = []
        for proof in self.proofs.values():
            if ledger.turn <= proof.turn:
                continue
            current = ledger.forms[proof.side].get(proof.actor, proof.actor)
            record = ledger.mons[proof.side].get(current)
            if record and not record.get('fainted') and record.get('item_active') is not False:
                # A newer observed item overrides old evidence; loaded-set
                # defaults alone do not establish that a lost item returned.
                if record.get('item_source') in (None, 'loaded set', self.SOURCE):
                    record.update(item_active=False, item_source=self.SOURCE)
                    record.setdefault('volatiles', {})['itemlost'] = {'turn': proof.turn, 'source': self.SOURCE}
                    changed.append(proof)
            if proof not in self.mirror:
                continue
            side, before_active, before_source = self.mirror[proof]
            current = ledger.forms[side].get(proof.actor, proof.actor)
            mirror = ledger.mons[side].get(current)
            if not mirror or mirror.get('fainted'):
                continue
            wrong = mirror.get('volatiles', {}).get('itemlost')
            if (mirror.get('item_active') is not False or mirror.get('item_source') != 'observed item loss'
                    or wrong != {'turn': proof.turn, 'source': 'observed item loss'}):
                continue
            mirror['item_active'] = before_active
            mirror['volatiles'].pop('itemlost')
            if before_source is not None:
                mirror['item_source'] = before_source
            else:
                mirror.pop('item_source', None)
            changed.append(ItemLossProof('misattributed_item_loss', side, proof.actor, proof.turn, proof.value))
        return changed
