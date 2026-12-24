"""Reconstruct low-HP occupancy in a closed journal. Never feed future evidence to a planner.

A portrait plus a quantised empty bar is not a KO. A later, named execution can
corroborate life in that entry, but it does not recover a numeric HP value, a
lost recommendation, or what the engine knew at the original decision cutoff.
"""
from collections import defaultdict
import re

try:
    from .completed_commander import banner_lines
    from .completed_state_contracts import _stamp
except ImportError:
    from completed_commander import banner_lines
    from completed_state_contracts import _stamp

SIDES = ('own', 'opponent')
DIRECT = {'HUD portrait', 'OCR nameplate'}
RESULTS = {'win', 'loss', 'draw', 'tie'}
GAPS = {'capture_gap', 'capture_error', 'recognition_error'}


class CompletedHP:
    def __init__(self, data):
        self.names = {s: row.get('name','').casefold() for s, row in data.get('species',{}).items()}
        self.moves = {row['name'].casefold(): mid for mid, row in data.get('moves',{}).items() if row.get('name')}
        self.segments = [[]]
        self.results, self.end = set(), None

    def feed(self, r):
        kind = r.get('kind')
        if kind == 'result_screen':
            self.results.add(r.get('outcome'))
        if kind == 'match_end' and r.get('status') == 'completed_manual':
            self.end = r.get('outcome')
        if kind in GAPS:
            self.segments.append([])
        if kind not in ('engine_observation', 'event_ocr'):
            return
        at, frame = _stamp(r), r.get('frame')
        if at is None or not isinstance(frame, str) or not frame:
            self.segments.append([])  # Unsafe to order this evidence.
            return
        v = r.get('observation') or {}
        snap = v.get('battle_state') or {}
        turn = snap.get('turn')
        sightings, dead, rosters = {}, set(), {}
        for side in SIDES:
            archive = snap.get('pokemon',{}).get(side,{})
            dead.update((side,s) for s, mon in archive.items() if mon.get('confirmed_faint'))
            teams = v.get(side + '_team') or []
            if teams:
                rosters[side] = {m.get('species') for m in teams if m.get('species')}
            active = v.get('active',{}).get(side,[])
            for m in active:
                slot, species = m.get('slot'), m.get('species')
                if type(slot) is not int or slot not in (0,1) or m.get('source') not in DIRECT:
                    continue
                key = side, slot
                if key in sightings or species not in self.names or sum(x.get('species') == species for x in active) != 1:
                    sightings[key] = None  # Ambiguous slot, never join its evidence.
                    continue
                mon = archive.get(species,{})
                if mon.get('confirmed_faint') or (m.get('battle') or {}).get('confirmed_faint'):
                    dead.add((side,species))
                hp, label = m.get('hp'), m.get('health')
                signal = None
                if mon.get('fainted') is True and mon.get('hp') == 0:
                    if label == '≈0% (bar)' and hp == 0:
                        signal = 'rounded_zero_bar'
                    elif hp is None and not label:
                        signal = 'missing_reading'
                elif (mon.get('fainted') is False and type(hp) in (int,float)
                      and isinstance(label,str) and re.fullmatch(r'(?:[1-9]\d?|100)%',label)
                      and abs(hp-int(label[:-1])/100)<1e-8):
                    signal = ('displayed_percent', int(label[:-1]))
                sightings[key] = species, signal
        events = []
        for line in banner_lines(r):
            side = 'opponent' if line.startswith('the opposing ') else 'own'
            text = line.removeprefix('the opposing ')
            m = re.fullmatch(r"(.+?) (hung on using its focus sash|fainted|used (.+?))[.!]",text)
            if m:
                move = self.moves.get(m[3]) if m[3] else None
                if m[3] and not move:
                    continue
                what = ('used_move',move) if move else ('confirmed_faint',) if m[2]=='fainted' else ('focus_sash_survival',)
                events.append((side,m[1],what))
            # An explicit withdrawal/arrival is an entry boundary even when the
            # trainer/side can't be resolved. Never borrow a post-switch use.
            m = re.fullmatch(r"(?:.{1,32} (?:withdrew|sent out) (.+?)|go! (.+?)|(.+?), come back)[.!]",line)
            if m:
                events.append((None,next(s for s in m.groups() if s),('entry_boundary',)))
        choice = v.get('controls',{}).get('choice')
        refs = v.get('decision_reference') or []
        reply = (refs[0].get('adverse_reply') or []) if refs else []
        actors = sorted({a['actor'] for a in reply if a.get('actor') in self.names})
        if turn or sightings or dead or events:
            self.segments[-1].append((at,frame,turn,sightings,dead,rosters,events,choice,actors))

    def report(self):
        output = []
        # In addition to the caller's full gzip/terminal preflight, require a
        # matching result screen for historical interpretation.
        if self.end not in RESULTS or self.results != {self.end}:
            return output
        confirmed = set()
        for segment in self.segments:
            slots, teams, pending, identity, last_turn = {}, {}, {}, {}, 0
            for at,frame,t,seen,dead,rosters,events,choice,reply in sorted(segment,key=lambda x:x[0]):
                if type(t) is int and t>0 and t!=last_turn:
                    if t<last_turn or t>last_turn+1:
                        slots,teams,identity={},{},{}
                    pending.clear()
                    last_turn=t
                if not last_turn:
                    continue
                teams.update(rosters)
                confirmed.update(dead)
                # An unreadable combat animation isn't a switch. An occupied
                # slot changing species, or a missing slot on a new decision
                # board, precludes a same-entry join.
                if choice=='fight_or_switch':
                    for key in slots.keys()-seen.keys():
                        slots.pop(key)
                        identity.pop(key,None)
                        pending.pop(key,None)
                # A true slot change also ends the old entry during animation,
                # where the old slot may simply be absent.
                for key, sight in seen.items():
                    other = key[0], 1-key[1]
                    if sight and slots.get(other)==sight[0]:
                        slots.pop(other,None)
                        pending.pop(other,None)
                        identity.pop(other,None)
                for key, sight in seen.items():
                    actor = sight[0] if sight else None
                    if actor!=slots.get(key):
                        pending.pop(key,None)
                        identity.pop(key,None)
                    slots[key] = actor
                    if actor is None:
                        continue
                    side,slot=key
                    # A move names a species, not its slot. Do not assign a
                    # historical move to an entry known only from a single
                    # possibly misread nameplate or a cached target layout.
                    first=identity.setdefault(key,(at,frame))
                    if first and first[0]!=at and first[1]!=frame:
                        identity[key]=None
                    signal=sight[1]
                    if (side,actor) in confirmed or actor not in teams.get(side,set()):
                        continue
                    if signal in ('rounded_zero_bar','missing_reading'):
                        if key not in pending:
                            case=dict(turn=last_turn,side=side,slot=slot,species=actor,
                                      archived_fainted=True,first_reading=signal,readings=[],
                                      at_first_reading='faint_unconfirmed',later_evidence=[],
                                      reconstructed_state='unknown',exact_hp=None)
                            pending[key]=(case,defaultdict(list))
                            output.append(case)
                        case=pending[key][0]
                        if signal not in case['readings']:
                            case['readings'].append(signal)
                    elif isinstance(signal,tuple) and key in pending and identity[key] is None:
                        self._witness(pending[key],signal,at,frame)
                for key in list(pending):
                    if (key[0],slots[key]) in confirmed:
                        pending.pop(key)[0]['later_confirmed_faint']=True
                    elif key[0]=='opponent' and reply:
                        case=pending[key][0]
                        case.setdefault('first_saved_reference_adverse_actors',reply)
                for side,name,what in events:
                    matches=[key for key,actor in slots.items() if actor and self.names.get(actor)==name
                             and (side is None or key[0]==side)]
                    if what[0]=='entry_boundary':
                        for key in matches:
                            slots.pop(key,None)
                            identity.pop(key,None)
                            pending.pop(key,None)
                        continue
                    if len(matches)!=1:
                        continue
                    key,=matches
                    actor=slots[key]
                    if (actor not in teams.get(side,set()) or (side=='own' and
                            (len(teams.get('opponent',()))!=6 or actor in teams['opponent']))):
                        continue
                    if what[0]=='confirmed_faint':
                        confirmed.add((side,actor))
                        if key in pending:
                            pending.pop(key)[0]['later_confirmed_faint']=True
                    elif key in pending and identity[key] is None and (side,actor) not in confirmed:
                        self._witness(pending[key],what,at,frame)
        return output

    @staticmethod
    def _witness(pending, event, at, frame):
        case,votes=pending
        bucket=votes[event]
        # Two readers consuming one screenshot are not two observations.
        if any(t==at or f==frame for t,f in bucket):
            return
        bucket.append((at,frame))
        kind,*value=event
        tag={'kind':kind}
        if value:
            tag['move' if kind=='used_move' else 'percent']=value[0]
        previous=next((x for x in case['later_evidence'] if all(x.get(k)==v for k,v in tag.items())),None)
        if previous is None:
            case['later_evidence'].append(tag)
            previous=tag
            previous['support']='single_frame'
        if len(bucket)>1 and previous['support']=='single_frame':
            previous['support']='unpaired_frames'
        if any(0<at-t<=4 for t,_ in bucket[:-1]):
            previous['support']='corroborated'
            case['reconstructed_state']='alive_at_later_observation'
