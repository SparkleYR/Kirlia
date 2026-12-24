"""Retrospective speed-envelope and damage-presentation checks; no hidden-set inference.

A proposal is deliberately not treated as an executed move. Records flag
contradictions with the *displayed sampled ranges*, not the true speed stat.
"""
from collections import defaultdict
from kirlia.advisor import identifier
import re


def _order_field(state):
    # The menu can precede a Surge switch or same-turn speed control. A
    # timer ticking down without expiring does not change the order rules.
    field = state.get('field') or {}
    sides = state.get('sides') or {}
    return ((field.get('terrain') or {}).get('id'), bool(field.get('trickroom')),
            bool((sides.get('own') or {}).get('tailwind')),
            bool((sides.get('opponent') or {}).get('tailwind')))


def _envelopes(rows):
    # A base and each conditional Mega hypothesis have the same side/actor
    # key. Do not silently choose the last row as the form that executed.
    envelopes = {}
    for row in rows:
        key = ('own' if row['side']==0 else 'opponent', row['actor'])
        lo, hi = row['min'], row['max']
        if key in envelopes:
            lo, hi = min(lo,envelopes[key][0]), max(hi,envelopes[key][1])
        envelopes[key] = [lo, hi]
    return envelopes


class OrderReview:
    def __init__(self, data):
        self.data = data
        self.turn = None
        self.board = None
        self.votes = defaultdict(dict)
        self.clean = set()
        self.finished = []
        self.forms = {'own':{},'opponent':{}}
        self.form_ranges = []
        self.audited = 0
        self.closed = set()
        self.discontinuous = False

    def line(self, text, stamp):
        if not self.board or not stamp:
            return
        h = re.fullmatch(r'(The opposing )?(.+?) (used (.+?)|fainted)[!.]?',text.strip(),re.I)
        clean=bool(h)
        if not clean:
            # Second capture may corroborate a clean actor+move line when
            # only the last letter of the verb was read as an ampersand.
            h=re.fullmatch(r'(The opposing )?(.+?) (use&\s*(.+?))[!.]?',text.strip(),re.I)
            if not h:return
        side = 'opponent' if h[1] else 'own'
        name = identifier(h[2])
        actors = [mon for who,mon in self.board['speeds'] if who==side and
                  name in (mon,self.board['origin'].get((side,mon),mon))]
        if len(actors)!=1:return
        move = identifier(h[4]) if h[4] else ''
        if move and move not in self.data['moves']:return
        event=(side,actors[0],move)
        self.votes[event][stamp]=True
        if clean:self.clean.add(event)

    def _finish(self):
        b=self.board
        if not b or self.discontinuous or self.turn in self.closed:return
        self.closed.add(self.turn)
        self.audited+=1
        messages=sorted((min(votes),event) for event,votes in self.votes.items() if len(votes)>=2 and event in self.clean)
        # Only damage moves with comparable, observed table priorities.
        # A survivor that did not attack could have selected a different move.
        def priority(e):
            vals=b['priorities'].get(e,set())
            return next(iter(vals)) if len(vals)==1 else None
        for i,(at,early) in enumerate(messages):
            es,em,move=early
            if not move:continue
            for after,later in messages[i+1:]:
                ls,lm,second=later
                if es==ls:continue
                if second:
                    kind='both_moves_observed'
                else:
                    if any(m[1][:2]==(ls,lm) and m[1][2] for m in messages):continue
                    second=b['intent'].get((ls,lm))
                    # A corroborated opposing Fake Out can deny the missing
                    # input no matter how fast its proposed attacker was.
                    # The target often is not recoverable: abstain for both.
                    if not second or any(ev[0]!=ls and ev[2]=='fakeout' for stamp,ev in messages if stamp<=after):continue
                    kind='proposal_not_observed_before_faint'
                p,q=priority(early),priority((ls,lm,second))
                a,z=b['speeds'][es,em],b['speeds'][ls,lm]
                if p is None or p!=q or a[1]>=z[0] or b['order_effect']:
                    continue
                self.finished.append(dict(turn=self.turn,kind=kind,earlier=[es,em,move],later=[ls,lm,second],
                    earlier_sample=a,later_sample=z,priority=p,
                    interpretation='sampled ordering tension, not proof of an item or a submitted move'))
                # Only the earliest corroborated move of the other side.
                break

    def feed(self,row):
        if row['kind'] in ('capture_gap','capture_error','recognition_error'):
            self.discontinuous=True
            return
        if row['kind'] not in ('engine_observation','event_ocr'):return
        view=row.get('observation') or {}
        bs=view.get('battle_state',{})
        next_turn=bs.get('turn')
        if next_turn and next_turn!=self.turn and view.get('controls',{}).get('choice')=='fight_or_switch':
            self._finish();self.turn=next_turn;self.board=None;self.votes.clear();self.clean.clear();self.discontinuous=False
        if not self.board and self.turn and next_turn==self.turn and view.get('controls',{}).get('choice')=='fight_or_switch':
            plans=view.get('suggestions') or view.get('decision_reference') or []
            speeds=view.get('speed_estimates',[]);damage=view.get('damage_estimates',[])
            if plans and speeds and damage:
                origin={(s,form):base for s,forms in bs.get('forms',{}).items() for base,form in forms.items()}
                pri=defaultdict(set); ranges=defaultdict(list)
                for d in damage:
                    side='own' if d['side']==0 else 'opponent'
                    pri[side,d['actor'],d['move']].add(d.get('priority'))
                    if d['side']==0:
                        ranges[d['actor'],d['move'],d['target']].append([d['min'],d['max']])
                eff=bool(bs.get('field',{}).get('trickroom') or any(v.get('tailwind') for v in bs.get('sides',{}).values()))
                self.board=dict(speeds=_envelopes(speeds),order_field=_order_field(bs),
                    priorities=pri,origin=origin,intent={('own',a['actor']):a['move'] for a in plans[0].get('actions',[]) if a.get('move')},
                    order_effect=eff,actions=plans[0].get('actions',[]),ranges=ranges)
        if (self.board and next_turn==self.turn and 'field' in bs and 'sides' in bs
                and _order_field(bs)!=self.board['order_field']):
            self.board['order_effect']=True
        if self.board and 'forms' in bs:
            for base,form in bs['forms'].get('opponent',{}).items():
                if self.forms.get('opponent',{}).get(base)==form:continue
                for a in self.board['actions']:
                    if not (a.get('spread') or a.get('target_side')=='foe' and a.get('target')==base):continue
                    intervals=self.board['ranges'].get((a.get('actor'),a.get('move'),base),[])
                    if intervals:
                        self.form_ranges.append(dict(turn=self.turn,actor=a['actor'],move=a['move'],base=base,
                            confirmed_form=form,displayed_base_range=intervals[0],
                            interpretation='pre-transformation range; do not read it as a post-Mega KO guarantee'))
            self.forms={side:dict(forms) for side,forms in bs['forms'].items()}
        ocr=row['ocr'];stamp=row.get('captured_at') or row.get('frame')
        for line in ocr.get('lines',[]):
            words=line.get('words',[])
            if words and .50<min(w['y'] for w in words)/ocr['height']<.87:self.line(line['text'],stamp)

    def report(self):
        self._finish()
        return dict(audited_turns=self.audited,apparent_order_tensions=self.finished,conditional_form_ranges=self.form_ranges,
            limits='Uses corroborated OCR and displayed raw speed intervals, not a hidden item/ability, selected input or video proof. Conditional forms retain their full envelope. No ordering claim across observed terrain changes or Trick Room/Tailwind.')
