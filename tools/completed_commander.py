"""Narrow retrospective repair: a Commander banner counted twice by a journal.

This is not a battle stat estimator. Require a before snapshot, the recorded
+2 activation, the split-line omnibus banner, and the subsequent extra +1s.
Only reconcile the first following turn, with the same Commander link. Never
feed a corrected state back into the reader.
"""
import re

STATS = ('atk', 'def', 'spa', 'spd', 'spe')
STAT_NAMES = {'attack':'atk', 'defense':'def', 'sp. atk':'spa',
              'sp. def':'spd', 'speed':'spe'}
PARTNERS = {'tatsugiri','tatsugiridroopy','tatsugiristretchy'}
SAFE_MOVES = {'tailwind','protect','detect','order up'}


def _stages(rec):
    if not rec or rec.get('fainted') or not isinstance(rec.get('boosts'),dict):
        return None
    values = {s:rec['boosts'].get(s,0) for s in STATS}
    return values if all(type(v) is int and -6 <= v <= 6 for v in values.values()) else None


def banner_lines(row):
    ocr = row.get('ocr') or {}
    height = ocr.get('height',0)
    if not height:
        return []
    return [' '.join(line['text'].casefold().replace('’',"'").split())
            for line in ocr.get('lines',[]) if line.get('words') and
            .50 < min(w['y'] for w in line['words']) / height < .87]


class CommanderReview:
    def __init__(self):
        self.previous = {}
        self.cases = {}

    def feed(self,row):
        if row.get('kind') in ('capture_gap','capture_error'):
            self.previous.clear()
            self.cases.clear()
            return
        if row.get('kind') not in ('engine_observation','event_ocr'):
            return
        view = row.get('observation') or {}
        snap = view.get('battle_state') or {}
        lines = banner_lines(row)
        for side in ('own','opponent'):
            link = (snap.get('interactions') or {}).get(side) or {}
            linked = (link.get('host')=='dondozo' and link.get('partner') in PARTNERS and
                      link.get('source')=='observed Commander activation')
            stages = _stages((snap.get('pokemon') or {}).get(side,{}).get('dondozo'))
            turn = snap.get('turn')
            last = self.previous.get(side)
            if snap:
                if not linked or stages is None:
                    self.cases.pop(side,None)
                elif last and not last[1] and last[0]==turn==link.get('turn') and last[2] is not None:
                    expected = {s:min(6,last[2][s]+2) for s in STATS}
                    if stages==expected:
                        self.cases[side] = dict(turn=turn, partner=link['partner'], initial=expected,
                                                votes=set(), suspect=None, order=False, raised=set())
                self.previous[side] = (turn,linked,stages)
            c = self.cases.get(side)
            if not c:
                continue
            if snap and (turn not in (c['turn'],c['turn']+1) or
                         link.get('partner')!=c['partner'] or link.get('turn')!=c['turn']):
                self.cases.pop(side,None)
                continue
            # New turn's OCR is from a later decision, not proof about the old turn.
            if self.previous[side][0]==c['turn']:
                prefix = 'the opposing ' if side=='opponent' else ''
                body = ' '.join(lines)
                if (prefix+"dondozo's attack, defense, sp. atk" in body and
                    'speed rose' in body and 'sharply' in body and
                    (side=='opponent' or 'the opposing dondozo' not in body)):
                    frame,at = row.get('frame'),row.get('captured_at')
                    if frame and at:
                        c['votes'].add((frame,at))
                for line in lines:
                    if 'stat changes were eliminated' in line or 'stat changes eliminated' in line:
                        self.cases.pop(side,None)
                        break
                    move = re.fullmatch(r"(the opposing )?([\w .'-]+) used ([a-z -]+)!",line)
                    if move:
                        name = move[3]
                        if not c['suspect'] or name not in SAFE_MOVES:
                            self.cases.pop(side,None)
                            break
                        if name=='order up' and move[2]=='dondozo' and (bool(move[1])==(side=='opponent')):
                            c['order'] = True
                    stat = re.fullmatch(re.escape(prefix)+r"dondozo's (attack|defense|sp\. atk|sp\. def|speed) rose!",line)
                    if stat and c['order']:
                        c['raised'].add(STAT_NAMES[stat[1]])
                if side not in self.cases:
                    continue
            independent = any(f!=g and at!=bt for f,at in c['votes'] for g,bt in c['votes'])
            if snap and turn==c['turn'] and not c['suspect'] and not c['order'] and independent:
                delta = {s:stages[s]-c['initial'][s] for s in STATS}
                if set(delta.values()) <= {0,1} and sum(delta.values())>=2:
                    c['suspect'] = {s for s in STATS if delta[s]}

    def corrected(self,side,view):
        """Return supported replacements only, never mutate an archive."""
        c = self.cases.get(side)
        snap = view.get('battle_state',{})
        if not c or not c['suspect'] or snap.get('turn')!=c['turn']+1:
            return {}
        if (view.get('controls',{}).get('choice')!='fight_or_switch' or
            not any(m.get('species')=='dondozo' for m in view.get('active',{}).get(side,[]))):
            return {}
        link = snap.get('interactions',{}).get(side) or {}
        if (link.get('host'),link.get('partner'),link.get('turn'),link.get('source'))!=(
                'dondozo',c['partner'],c['turn'],'observed Commander activation'):
            return {}
        stages = _stages(snap.get('pokemon',{}).get(side,{}).get('dondozo'))
        if not stages or (c['order'] and len(c['raised'])!=1):
            return {}
        expected = {s:min(6, v+int(s in c['raised'])) for s,v in c['initial'].items()}
        # Do not undo unrelated effects, capped stages, or an unmodelled
        # transition. An Order Up stat may already have the right total.
        if any(stages[s] not in {expected[s],expected[s]+int(s in c['suspect'])}
               for s in STATS):
            return {}
        return {s:expected[s] for s in STATS if expected[s]!=stages[s]}
