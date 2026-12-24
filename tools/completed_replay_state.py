"""Evidence-only repairs for a completed, English-language M-D journal.

Not imported by the capture service. This does not rewrite the original log,
infer user inputs, or turn a hypothetical action into an observed event.
"""
from collections import Counter, defaultdict
from contextlib import contextmanager
from dataclasses import dataclass
import gzip
import json
import re

from kirlia.advisor import identifier
from kirlia.battle_state import GUARDS
try:
    from .completed_terrain import TerrainEvidence
except ImportError:
    from completed_terrain import TerrainEvidence


@contextmanager
def completed_journal(path):
    """Validate the entire closed recording before allowing any prefix through."""
    with gzip.open(path, 'rt', encoding='utf8') as f:
        ended = False
        for i, line in enumerate(f):
            row = json.loads(line)
            kind = row.get('kind')
            if i == 0 and (kind != 'match_start' or row.get('regulation') != 'M-D'):
                raise ValueError('Expected one complete M-D match')
            if ended or (kind == 'match_start' and i):
                raise ValueError('Unexpected records outside the match')
            if kind == 'match_end':
                if row.get('status') != 'completed_manual' or row.get('outcome') not in ('win', 'loss', 'draw', 'tie'):
                    raise ValueError('No confirmed completed result')
                ended = True
        if not ended:
            raise ValueError('Incomplete recording; no analysis performed')
        f.seek(0)
        yield f


@dataclass(frozen=True)
class Proof:
    kind: str
    side: str
    actor: str
    turn: int
    value: str = ''


class Evidence:
    """Consume only OCR and same-frame observations already available at a cutoff."""
    def __init__(self, data):
        self.data = data
        self.terrain = TerrainEvidence(data)
        self.turn = 0
        self.board = {}
        self.roster = {'own': set(), 'opponent': set()}
        self.proofs = set()
        self.reactions = {}
        self.withdrawn = defaultdict(set)
        self.sent = defaultdict(set)
        self.used = set()
        self.guard_uses = {}
        self.guard_votes = defaultdict(set)
        self.last_board_at = ''
        self.gaps = 0

    def _break_guard_continuity(self, side=None, actor=None):
        # Even a proved success cannot be carried through a possible
        # withdrawal/re-entry. Already reported earlier cutoffs remain valid.
        self.proofs = {p for p in self.proofs if not (p.kind=='guard' and
                       (side is None or (p.side,p.actor)==(side,actor)))}

    def _slot(self, label, side):
        actor = identifier(label)
        species = self.board.get(side, {}).values()
        return actor if actor in species else None

    def _confirm_board(self, view, at):
        if view.get('controls', {}).get('choice') != 'fight_or_switch':
            return
        turn = view.get('battle_state', {}).get('turn')
        if not isinstance(turn, int) or turn < 1 or turn < self.turn:
            return
        pairs = {}
        for side in ('own','opponent'):
            roster = view.get(side+'_team', [])
            if roster:
                self.roster[side] = {m['species'] for m in roster if m.get('species')}
            active = view.get('active', {}).get(side, [])
            valid = {m['slot']:m['species'] for m in active
                     if m.get('slot') in (0,1) and m.get('species') and (m.get('hp') or 0)>0}
            if not valid or len(valid)!=len(active) or len(set(valid.values()))!=len(valid):
                return
            origins = {form:base for base,form in view.get('battle_state',{}).get('forms',{}).get(side,{}).items()}
            pairs[side] = {k:origins.get(v,v) for k,v in valid.items()}
        if turn != self.turn:
            if turn == self.turn+1:
                for (trainer,side), departures in self.withdrawn.items():
                    arrivals = self.sent.get(trainer,set())
                    if len(departures)!=1 or len(arrivals)!=1:
                        continue
                    old, new = next(iter(departures)), next(iter(arrivals))
                    before, after = self.board.get(side,{}), pairs[side]
                    if len(before)!=2 or before.keys()!=after.keys() or new in before.values() or new not in self.roster[side]:
                        continue
                    changed = [(before[k], after[k]) for k in before if before[k]!=after[k]]
                    if changed==[(old,new)] and (side,new) not in self.used:
                        self.proofs.add(Proof('entry',side,new,turn))
            self.turn = turn
            self.reactions.clear()
            self.withdrawn.clear()
            self.sent.clear()
            self.used.clear()
            self.guard_uses.clear()
            self.guard_votes.clear()
            self.last_board_at = at
        self.board = pairs

    def feed(self, row):
        self.terrain.feed(row)
        if row['kind'] in ('capture_gap','capture_error','recognition_error'):
            self.board = {}
            self._break_guard_continuity()
            self.reactions.clear()
            self.guard_votes.clear()
            self.guard_uses.clear()
            self.withdrawn.clear()
            self.sent.clear()
            self.gaps += 1
            return
        if row['kind'] not in ('engine_observation','event_ocr'):
            return
        at = row.get('captured_at') or row.get('at','')
        if self.last_board_at and at < self.last_board_at:
            return
        if row['kind']=='engine_observation':
            self._confirm_board(row['observation'],at)
        if not self.turn or not self.board:
            return
        ocr = row['ocr']
        for line in ocr.get('lines',[]):
            words = line.get('words') or []
            if not words or not .50 < min(w['y'] for w in words)/ocr['height'] < .87:
                continue
            # An event OCR and an engine reading of the same screenshot are
            # one witness. Repeated delivery of an identical frame isn't two.
            self.line(line['text'],(row.get('frame'),at) if row.get('frame') and at
                      else at or row.get('frame'))

    def line(self, text, capture):
        text = ' '.join(text.replace('’',"'").strip().split())
        wd = re.fullmatch(r"(.+?) withdrew ([\w .:'-]+)[!.]",text,re.I)
        if wd:
            owners = [s for s in self.board if self._slot(wd[2],s)]
            if len(owners)==1:
                actor=identifier(wd[2])
                self.withdrawn[identifier(wd[1]),owners[0]].add(actor)
                self._break_guard_continuity(owners[0],actor)
                self.guard_uses.pop((owners[0],actor),None)
                self.guard_votes.pop((owners[0],actor),None)
            return
        send = re.fullmatch(r"(.+?) sent out ([\w .:'-]+)[!.]",text,re.I)
        if send:
            # Garbled labels are not independent conflicting species evidence.
            mon = identifier(send[2])
            if any(mon in r for r in self.roster.values()):
                self.sent[identifier(send[1])].add(mon)
            return
        side = 'opponent' if text.lower().startswith('the opposing ') else 'own'
        message = text[len('the opposing '):] if side=='opponent' else text
        use = re.fullmatch(r"(.+?) used (.+?)[!. *]?",message,re.I)
        if use:
            actor,move = identifier(use[1]),identifier(use[2])
            self.used.add((side,actor))
            if self._slot(actor,side):
                prev = self.guard_uses.get((side,actor))
                # A progressively drawn / degraded copy of the exact banner
                # must not erase it. Never discard a different catalog move.
                fragment = (prev in GUARDS and move not in GUARDS and
                            move not in self.data.get('moves',{}) and
                            ((len(move)>=2 and prev.startswith(move)) or
                             move.startswith(prev[:4])))
                if not fragment:
                    self.guard_uses[side,actor] = move
                    if move not in GUARDS:
                        self.guard_votes.pop((side,actor),None)
            return
        # An item, a recommended Mega action, or an incomplete first half of
        # the animation never suffices. Stone and target must resolve via the
        # database's exact registered source (including regional/style forms).
        stone = re.fullmatch(r"(.+?)'s (.+?) is reacting to .+?[!.]",message,re.I)
        if stone:
            actor = self._slot(stone[1],side)
            item = self.data['items'].get(identifier(stone[2]),{})
            if actor:
                source = self.data['species'][actor]['name']
                target = (item.get('megaStone') or {}).get(source)
                if target:
                    self.reactions.setdefault((side,actor),set()).add(identifier(target))
            return
        mega = re.fullmatch(r"(.+?) has mega[ -]+(?:evolved|evolve|evolv(?:\s*&)?) into mega (.+?)[!.]?",message,re.I)
        if mega:
            actor = self._slot(mega[1],side)
            forms = self.reactions.get((side,actor),set())
            if len(forms)==1:
                form = next(iter(forms))
                row = self.data['species'].get(form,{})
                label = re.sub(r'-Mega(?:-|$)','-',row.get('name',''),count=1,flags=re.I)
                if row.get('isMega') and identifier(mega[2])==identifier(label):
                    self.proofs.add(Proof('mega',side,actor,self.turn,form))
            return
        # Do not repair arbitrary 'protected' fragments. Require a preceding
        # eligible move by this same actor and matching, separate captures.
        guard = re.fullmatch(r"(.+?) protected (?:itself|itsel|itse f)[.! ]*",message,re.I)
        if guard and capture:
            actor = self._slot(guard[1],side)
            if actor and self.guard_uses.get((side,actor)) in GUARDS:
                votes = self.guard_votes[side,actor]
                if isinstance(capture,tuple) and any(isinstance(v,tuple) and
                        (v[0]==capture[0] or v[1]==capture[1]) for v in votes):
                    return
                votes.add(capture)
                if len(votes)>=2:
                    self.proofs.add(Proof('guard',side,actor,self.turn))

    def apply(self, advisor):
        """Apply positive evidence to the postgame advisor's ephemeral ledger only."""
        ledger = advisor.ledger
        changed = []
        setter=self.terrain.apply(ledger)
        if setter:changed.append(Proof('terrain','own',setter,0))
        for proof in sorted(self.proofs,key=lambda p:(p.turn,p.kind,p.side,p.actor)):
            kind,side,actor,t = proof.kind,proof.side,proof.actor,proof.turn
            if not t <= ledger.turn or (kind!='mega' and ledger.turn>t+int(kind=='guard')):
                continue
            current = ledger.forms[side].get(actor,actor)
            record = ledger.mons[side].get(current)
            if not record or record.get('fainted'):
                continue
            if kind=='mega':
                if current!=actor or ledger.forms[side] or actor not in ledger.slots[side].values():
                    continue
                ledger.set_form(side,actor,proof.value)
                ledger.mon(side,proof.value)['mega_turn'] = t
                abilities = set(advisor.data['species'][proof.value]['abilities'].values())
                if len(abilities)==1:
                    advisor.note(proof.value,side=side,ability=identifier(next(iter(abilities))),source='postgame observed Mega completion')
            elif kind=='entry':
                if ledger.turn!=t or record.get('active_turns') is not None or record.get('last_move_turn')==t or current not in ledger.slots[side].values():
                    continue
                record['active_turns']=0
            else:
                if (record.get('protected_turn') or 0)>=t or record.get('last_move_turn')!=t or record.get('last_move') not in GUARDS or current not in ledger.slots[side].values():
                    continue
                # Archived next-turn snapshots may have missed *several*
                # success banners. Count witnessed consecutive turns across
                # detached snapshots, without counting the same turn twice.
                chain=1
                while chain<6 and Proof('guard',side,actor,t-chain) in self.proofs:
                    chain+=1
                prev=record.get('protect_chain',0) if record.get('protected_turn')==t-1 else 0
                record['protect_chain'] = min(6,max(chain,1+prev))
                record['protected_turn'] = t
            changed.append(proof)
        return changed


def counts(proofs):
    return dict(sorted(Counter(p.kind for p in proofs).items()))
