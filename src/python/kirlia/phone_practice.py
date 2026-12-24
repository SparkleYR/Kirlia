"""Read-only, opt-in Android practice. A launcher flag alone never proves match type."""
import re
import time

from .advisor import identifier
from .match_recording import result_outcome
from .md_live import MDAdvisor

PRIVATE = 'verified-private-doubles'
MODES = ('standard','survival','switch-entry','winpath','broader')
WAIT = 'Waiting for the Private Battle / Double Battle team picker. No practice recommendation is available.'
BLOCK = ('rankedbattle','casualbattle','competition','tournament','singlebattle','beginmatchmaking',
         'matchmakinginprogress','quitbattling','continuebattling','youwon','youlost','battleended',
         'vpearned','frontiershop','autoteambuild','returntolobby')


class PhonePracticeAdvisor(MDAdvisor):
    phone_practice = True

    def reset(self):
        with self.lock:
            pending = getattr(self,'pending_search',None)
            if pending:
                pending[1].cancel()
            self.pending_search = self.pending_position = None
            self.practice_context = None
            self.practice_first = self.practice_epoch = None
            self.practice_in_battle = False
            self.ended_epoch=None
            self.last_picker_at = 0.0
            return super().reset()

    def practice_wait(self, phase='practice_waiting'):
        return dict(phase=phase, active={'own':[],'opponent':[]}, selecting=None, visible_moves=[],
                    own_team=[self.describe(mon) for mon in self.own_team], opponent_team=[], suggestions=[],
                    warnings=[{'level':'info','text':WAIT}], events=[], limits=[WAIT],
                    practice_context=None, controls={}, ranked_controls={'kind':'waiting'})

    def revoke(self):
        with self.lock:
            if self.practice_context or self.practice_first:
                self.reset()

    def _continuous(self,ocr):
        epoch=ocr.get('guard_epoch')
        capture=ocr.get('capture')
        if not isinstance(capture,(tuple,list)) or len(capture)!=2 or not all(capture) or epoch is None:
            self.revoke()
            return False
        if self.practice_epoch is not None and self.practice_epoch!=epoch:
            self.revoke()
        self.practice_epoch=epoch
        return True

    def observe(self,ocr,image=None):
        # Detached images and unclassified streaming callers do not prove
        # a continuous, foreground private session.
        return self.practice_wait()

    def observe_stream(self,ocr,image=None):
        if not self.manual_policy or self.practice_context!=PRIVATE:
            return self.practice_wait()
        return super().observe_stream(ocr,image)

    def observe_events(self,ocr,*,manual=False):
        if not manual or self.practice_context!=PRIVATE:
            return False
        return super().observe_events(ocr,manual=True)

    def observe_manual_events(self,ocr):
        with self.lock:
            prior=self.practice_context
            if not self._continuous(ocr):
                return bool(prior)
            form=identifier(ocr.get('text',''))
            outcome=result_outcome(ocr)
            if outcome!='review_required' or any(x in form for x in BLOCK):
                self.revoke()
                if prior and (outcome!='review_required' or any(x in form for x in
                        ('youwon','youlost','battleended','vpearned','continuebattling'))):
                    self.ended_epoch=ocr['guard_epoch']
                return bool(prior)
            if not self.practice_context:
                return bool(prior)
            return super().observe_manual_events(ocr)

    def observe_manual(self,ocr,image=None):
        with self.lock:
            if not self._continuous(ocr):
                return self.practice_wait()
            text=ocr.get('text','')
            form=identifier(text)
            outcome=result_outcome(ocr)
            if outcome!='review_required' or any(x in form for x in BLOCK):
                ended=(bool(self.practice_context) or self.ended_epoch==ocr['guard_epoch']) and (outcome!='review_required' or
                       any(x in form for x in ('youwon','youlost','battleended','vpearned','continuebattling')))
                self.revoke()
                self.ended_epoch=None
                if ended:
                    return dict(self.practice_wait('result'),outcome=outcome)
                return self.practice_wait()
            self.ended_epoch=None
            if not 2.15 < ocr.get('width',0)/max(1,ocr.get('height',0)) < 2.25:
                self.revoke()
                return self.practice_wait()
            lines=self.lines(ocr)
            picker=self.preview_screen(lines,text,image)
            if (self.practice_context and not self.practice_in_battle and
                    time.monotonic()-self.last_picker_at < 25 and ('preparingforbattle' in form or
                    not form.strip() or form in ('communicating','pleasewait','communicatingpleasewait'))):
                # A transition can hide the header. Do not publish a decision or
                # treat this as a new picker; the next real picker needs proof.
                return self.practice_wait('practice_transition')
            if picker:
                # Only a calibrated mode header plus a real picker is affirmative evidence.
                header=identifier(' '.join(row['text'] for row in lines if .37 < row['x'] < .66 and row['y'] < .075))
                label=re.fullmatch(r'privatebattles?doublebattles?',header)
                if self.practice_in_battle or not label:
                    self.revoke()
                if not label:
                    return self.practice_wait()
                if not self.practice_context:
                    frame=tuple(ocr['capture'])
                    if self.practice_first is None:
                        self.practice_first=frame
                        self.practice_epoch=ocr['guard_epoch']
                    if self.practice_first[0]==frame[0] or self.practice_first[1]==frame[1]:
                        return self.practice_wait()
                    self.practice_context=PRIVATE
                    self.ledger.practice_guards=True
                    self.practice_epoch=ocr['guard_epoch']
                self.last_picker_at=time.monotonic()
            elif not self.practice_context:
                self.practice_first=None
                return self.practice_wait()
            if not picker:
                self.practice_in_battle=True
            view=super().observe_manual(ocr,image)
            if view.get('phase') in ('collection','shop','item_inventory','outside_match','result'):
                ended=view.get('phase')=='result'
                self.revoke()
                return dict(self.practice_wait('result'),outcome=view.get('outcome')) if ended else self.practice_wait()
            if self.practice_context!=PRIVATE:
                return self.practice_wait()
            view['practice_context']=self.practice_context
            return view
