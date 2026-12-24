"""Reconcile earlier public move announcements with a *closed* journal's later menus.

No recognition service, policy, hidden set inference or archive mutation. We
only recover an execution, not a permanent moveslot (e.g. a called move).
"""
from collections import defaultdict
import re

from kirlia.advisor import identifier


# The side and verb may each be damaged. Require an EXACT catalog actor and
# move in each frame, plus a clean side in one and a clean verb in another.
# Keep the damaged grammar narrow; do not fuzz species or move IDs.
_MESSAGE = re.compile(
    r"^the\s+(opposing|opp\s+ing|opsosing)\s+([\w .:'’♀♂-]+?)"
    r"(?:\s+|[•.,„]\s*)(used|usgd)\s+([\w '’:-]+)[!.]$", re.I)


class CompletedOpponentMoves:
    def __init__(self, data):
        self.data = data
        self.turn = 0
        self.active = {}
        self.votes = defaultdict(dict)
        self.proofs = {}
        self.cutoff = None
        self.findings = {}
        self.reviewed = set()

    def _board(self, view):
        # Only accept active names which map to a single team species and are
        # not mirrored on the other side. No nickname or bench attribution.
        team = view.get('opponent_team') or []
        ids = {m.get('species') for m in team}
        forms = (view.get('battle_state', {}).get('forms') or {}).get('opponent') or {}
        base_for = {f:b for b,f in forms.items()}
        active = view.get('active') or {}
        aliases = defaultdict(set)
        for m in active.get('opponent') or []:
            species = m.get('species')
            base = base_for.get(species,species)
            if base not in ids or not species or not (m.get('hp') or 0)>0:
                continue
            if base not in self.data.get('species',{}) or species not in self.data['species']:
                continue
            for name in (base, species, self.data['species'][species].get('name', '')):
                if name:
                    aliases[identifier(name)].add(base)
        own_forms = (view.get('battle_state', {}).get('forms') or {}).get('own') or {}
        own_names = {m.get('species') for m in active.get('own') or []}
        own_names.update(b for b,f in own_forms.items() if f in own_names)
        return {name:next(iter(owners)) for name,owners in aliases.items()
                if len(owners)==1 and name not in own_names and owners.isdisjoint(own_names)}

    def _report_before(self, turn, view, stamp):
        rows = []
        team = view.get('opponent_team') or []
        eligible = {key:prior for key,(prior,at) in self.proofs.items()
                    if prior<turn and type(at)==type(stamp) and at<stamp}
        for (actor,move), prior in sorted(eligible.items()):
            if actor not in self.active.values():
                continue
            roster = [m for m in team if m.get('species')==actor]
            if len(roster)!=1 or not isinstance(roster[0].get('moves'),list):
                continue
            archived = roster[0]['moves']
            if any(not isinstance(m,str) for m in archived):
                continue
            known = {identifier(m) for m in archived}
            if move in known:
                continue
            rows.append(dict(species=actor,move=move,execution_turn=prior,
                             archived_moves=sorted(known),
                             reconstructed_executions=sorted({m for a,m in eligible if a==actor})))
        if rows:
            self.findings[turn] = rows

    def _coverage(self, turn, view):
        # Compare only the first *displayed* result, not transient searching
        # observations. Incomplete/private scenario dumps are not zero hits.
        rows = self.findings.get(turn)
        if not rows or turn in self.reviewed or not view.get('suggestions'):
            return
        self.reviewed.add(turn)
        analysis = view.get('analysis') or {}
        worlds = analysis.get('sampled_replies')
        n = analysis.get('scenario_count')
        if (analysis.get('status')!='ready' or type(n) is not int or n<1
                or not isinstance(worlds,list) or len(worlds)!=n):
            return
        samples = {}
        for world in worlds:
            if not isinstance(world,dict):
                return
            i, replies = world.get('scenario'), world.get('responses')
            if type(i) is not int or not 0<=i<n or i in samples or not isinstance(replies,list) or not replies:
                return
            seen = set()
            for reply in replies:
                actions = reply.get('actions') if isinstance(reply,dict) else None
                if not isinstance(actions,list) or not actions or not all(isinstance(a,dict) for a in actions):
                    return
                for action in actions:
                    actor, move = action.get('actor'),action.get('move')
                    if not isinstance(actor,str) or not actor:
                        return
                    if move is None and action.get('kind')=='switch' and action.get('switch_to'):
                        seen.add((actor,None))
                    elif isinstance(move,str) and move in self.data.get('moves',{}):
                        seen.add((actor,move))
                    else:
                        return
            samples[i] = seen
        for row in rows:
            # An omitted actor (e.g. transformed identity) is unknown, not
            # negative evidence. Normalize only forms established by the board.
            aliases = {a for a,b in self.active.items() if b==row['species']}
            if all(any(a in aliases for a,m in s) for s in samples.values()):
                row['first_displayed_reply_worlds'] = n
                row['worlds_listing_execution'] = sum(any(a in aliases and m==row['move']
                                                          for a,m in s) for s in samples.values())

    def feed(self, row):
        kind = row.get('kind')
        if kind in ('capture_gap','capture_error','recognition_error'):
            self.active.clear()
            self.votes.clear()
            return
        if kind not in ('engine_observation','event_ocr'):
            return
        view = row.get('observation') or {}
        stamp,frame = row.get('captured_at'),row.get('frame')
        # The journal uses ISO stamps. Only compare like-typed stamps (unit
        # fixtures may also use counters); never backdate a late OCR result.
        if self.cutoff is not None and (type(stamp)!=type(self.cutoff) or stamp<self.cutoff):
            return
        if view.get('controls',{}).get('choice')=='fight_or_switch':
            turn = view.get('battle_state',{}).get('turn')
            if type(turn) is not int or turn<1 or turn<self.turn:
                return
            active = self._board(view)
            if turn!=self.turn or active!=self.active:
                # File order alone does not assign a capture to this board.
                # A delayed menu can precede both proof frames in capture time.
                # These events are outside the preceding board; never let the
                # same stale proof reappear a turn later under its old turn.
                self.proofs = {key:(t,at) for key,(t,at) in self.proofs.items()
                               if t!=self.turn or type(at)==type(stamp) and at<stamp}
                self.votes.clear()
                self.active = active
                if turn!=self.turn:
                    self.turn = turn
                    self._report_before(turn,view,stamp)
            self.cutoff = stamp
            self._coverage(turn,view)
            return
        if not self.active or not stamp or not frame:
            return
        ocr = row.get('ocr') or {}
        h = ocr.get('height') or 0
        for line in ocr.get('lines') or []:
            words = line.get('words') or []
            if not h or not words or not .50 < min(w['y'] for w in words)/h < .87:
                continue
            hit = _MESSAGE.fullmatch(line.get('text','').strip())
            if not hit:
                continue
            side,name,verb,display = hit.groups()
            actor = self.active.get(identifier(name))
            move = identifier(display)
            if not actor or move not in self.data.get('moves',{}):
                continue
            key = (actor,move)
            votes = self.votes[key]
            vote = (frame,stamp)
            exact_side,exact_verb = side.casefold()=='opposing',verb.casefold()=='used'
            old = votes.get(vote,(False,False))
            votes[vote] = (old[0] or exact_side,old[1] or exact_verb)
            # Require independent captures, not two OCR passes of one image.
            # If both are partial, one alone must supply each exact anchor.
            pairs = [max(t,stamp) for (f,t),(s,v) in votes.items()
                     if f!=frame and type(t)==type(stamp) and t!=stamp and ((s and exact_verb) or (v and exact_side))]
            if pairs:
                proof = (self.turn,min(pairs))
                if key not in self.proofs or proof<self.proofs[key]:
                    self.proofs[key] = proof

    def report(self):
        return [dict(turn=t,missing_prior_executions=rows) for t,rows in sorted(self.findings.items())]
