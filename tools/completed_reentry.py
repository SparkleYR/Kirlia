"""Restore a proved leave-and-return across opposite doubles slots.

Only the first new board of a finished species-name journal. A Pokémon can
switch out, its ally faint, then immediately return in the ally's slot: a diff
of active species sets misses this. Preserve move knowledge, HP and a seed
lost *after* re-entry; do not infer an item, ability or hidden Speed stat.
"""
from copy import deepcopy
import re

try:
    from .completed_action_windows import Votes, _board
    from .completed_commander import banner_lines, STAT_NAMES
    from .completed_state_contracts import _stamp
except ImportError:
    from completed_action_windows import Votes, _board
    from completed_commander import banner_lines, STAT_NAMES
    from completed_state_contracts import _stamp


class Reentry:
    def __init__(self, data):
        self.dex = data.get('species', {})
        self.turn = 0
        self.old, self.own = {}, {}
        self.votes = Votes()
        self.start = 0
        self.patch = {}
        self.rows = []

    def _record(self, line, at, frame):
        def vote(*key):
            self.votes.add(key, at, frame)
        m = re.fullmatch(r"(.{1,32}?) (withdrew|sent out) (.{1,32}?)[.!]", line)
        if m and (actor := self.labels.get(m[3])):
            vote(m[2], m[1], actor)
            return
        m = re.fullmatch(r"the opposing (.+?) fainted[.!]", line)
        if m and (actor := self.labels.get(m[1])):
            vote('faint', actor)
            return
        m = re.fullmatch(r"the opposing (.+?)'s (.+?) (rose|fell)[.!]", line)
        if m and (actor := self.labels.get(m[1])) and m[2] in STAT_NAMES:
            vote('stage', actor, STAT_NAMES[m[2]], 1 if m[3]=='rose' else -1)
            return
        if re.search(r"\b(?:used|fainted|sharply|harshly|severely|drastically|swapped|copied|eliminated|reset|restored|returned|lowered|heightened)\b",line):
            vote('intervening', line)

    def _advance(self, v, snap, at):
        board = _board(v, snap, 'opponent')
        own = _board(v, snap, 'own')
        t = snap['turn']
        self.patch = {}
        if at is not None and t == self.turn+1 and len(self.old)==len(board)==2 and self.own and own:
            self._resolve(v, snap, board, own, at)
        self.turn, self.start, self.old, self.own = t, at or 0, board, own
        self.votes = Votes()
        forms = snap.get('forms',{}).get('opponent',{})
        self.records = {sp:deepcopy(snap.get('pokemon',{}).get('opponent',{}).get(forms.get(sp,sp),{}))
                        for sp in board.values()}
        labels = {}
        for m in v.get('opponent_team',[]):
            sp = m.get('species')
            row = self.dex.get(sp,{})
            for name in (row.get('name'),row.get('baseSpecies')):
                if name:
                    labels.setdefault(name.casefold(),set()).add(sp)
        self.labels = {name:next(iter(s)) for name,s in labels.items() if len(s)==1}

    def _resolve(self, v, snap, new, own, cutoff):
        common = set(self.old.values()) & set(new.values())
        if len(common)!=1:
            return
        actor, = common
        if actor in (*self.own.values(), *own.values()):
            return  # Can't assign an unqualified withdrawal in an active mirror.
        a = next(k for k,sp in self.old.items() if sp==actor)
        if new[1-a]!=actor:
            return
        bench, departed = new[a], self.old[1-a]
        def proof(key, after):
            return self.votes.times(key,2,after=after,before=cutoff)
        keys = [key for key in self.votes.events if key[0] in ('withdrew','sent out')]
        trainers = {key[1] for key in keys if key[2]==actor}
        if len(trainers)!=1:
            return
        trainer,=trainers
        sequence = [('withdrew',trainer,actor),('sent out',trainer,bench),
                    ('faint',departed),('sent out',trainer,actor)]
        if set(key for key in keys if key[1]==trainer) != set(sequence)-{('faint',departed)}:
            return
        end=self.start
        for key in sequence:
            witnesses=proof(key,end)
            if not witnesses:return
            end=witnesses[-1]
        if cutoff-end>12 or any(self.votes.times(k,1,after=end,before=cutoff)
                                  for k in self.votes.events if k[0]=='intervening'):
            return
        forms=snap.get('forms',{}).get('opponent',{})
        species=forms.get(actor,actor)
        rec=snap.get('pokemon',{}).get('opponent',{}).get(species,{})
        old=self.records.get(actor,{})
        if (not rec or rec.get('fainted') or
                (rec.get('last_move_turn') or 0)>=self.turn):
            return
        patch={}
        if rec.get('active_turns')!=0:patch['active_turns']=0
        if rec.get('last_move_turn') is not None or rec.get('last_move'):
            patch.update(last_move=None,last_move_turn=None)
        # An exact prior stage vector PLUS the independently witnessed new
        # boost is the telltale old-entry signature. Don't erase other boosts,
        # treat clipped lines as proof, or try to invert a clamped stage.
        stages_before,stages_now=old.get('boosts'),rec.get('boosts')
        statkeys=set(STAT_NAMES.values())|{'accuracy','evasion'}
        changes=[key for key in self.votes.events if key[:2]==('stage',actor)
                 and self.votes.times(key,1,after=end,before=cutoff)]
        if (isinstance(stages_before,dict) and isinstance(stages_now,dict)
                and len(changes)==1 and proof(changes[0],end)
                and not (set(stages_before)|set(stages_now))-statkeys
                and all(type(x) is int and -6<=x<=6 for x in (*stages_before.values(),*stages_now.values()))):
            _,_,stat,delta=changes[0]
            expected={k:stages_before.get(k,0)+(delta if k==stat else 0) for k in statkeys}
            if any(stages_before.values()) and all(expected[k]==stages_now.get(k,0) for k in statkeys):
                patch['boosts']={stat:delta}
        if patch:
            before={k:deepcopy(rec.get(k)) for k in patch}
            self.patch[species]=(before,patch)
            self.rows.append(dict(turn=snap['turn'],side='opponent',species=species,
                                  from_slot=a,to_slot=1-a,archived=before,corrected=deepcopy(patch)))

    def feed(self, row):
        if row.get('kind') in ('capture_gap','capture_error','recognition_error'):
            self.old,self.patch={},{}
            self.votes=Votes()
            return
        if row.get('kind') not in ('engine_observation','event_ocr'):return
        v=row.get('observation') or {}
        snap=v.get('battle_state') or {}
        turn=snap.get('turn')
        at,frame=_stamp(row),row.get('frame')
        if type(turn) is int and turn>self.turn and v.get('controls',{}).get('choice')=='fight_or_switch':
            self._advance(v,snap,at)
        if not self.old or not self.start or not frame or at is None or at<self.start:return
        for line in banner_lines(row):
            self._record(line,at,frame)

    def apply(self, ledger):
        if ledger.turn!=self.turn:return
        for species,(before,patch) in self.patch.items():
            row=ledger.mons.get('opponent',{}).get(species)
            if (row and species in ledger.slots.get('opponent',{}).values() and not row.get('fainted')
                    and all(row.get(k)==x for k,x in before.items())):
                row.update(deepcopy(patch))
