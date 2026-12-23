"""Narrow, read-only process checks for English completed M-D journals.

No fuzzy species matching. Each finding is evidence about the record, not a
patched battle state or proof of a different outcome.
"""
import re
from datetime import datetime

try:
    from .completed_commander import banner_lines
except ImportError:
    from completed_commander import banner_lines


def ident(value):
    return re.sub('[^a-z0-9]','',value.casefold()) if isinstance(value,str) else ''


def _stamp(r):
    try:
        d = datetime.fromisoformat(r.get('captured_at',''))
        return d.timestamp() if d.tzinfo is not None else None
    except (ValueError,TypeError,OverflowError):
        return None


def _separate(votes):
    return any(f!=g and t!=u for f,t in votes for g,u in votes)


class ClosedStateContracts:
    def __init__(self,data):
        self.data = data
        self.findings = {}
        self.reset()

    def reset(self):
        self.turn = None
        self.herb_armed = {}
        self.herb_votes = {}
        self.hazard = None
        self.last_sides = None
        self.last_snapshot = None
        self.setters = {}
        self.veil_sources = {}

    def note(self,kind,turn,side,mon=None,**detail):
        key=(turn,kind,side,mon or '')
        self.findings.setdefault(key,dict(kind=kind,turn=turn,side=side,
                                          **({'species':mon} if mon else {}),**detail))

    def _herb(self,r,v,snap,tm,frame,lines):
        # A known White Herb holder was on field with a negative stage and the
        # item active. Require the item-loss snapshot AND the restoration
        # sentence on two distinct nearby captures, not just "item consumed".
        if v:
            for side in ('own','opponent'):
                opposing='opponent' if side=='own' else 'own'
                rivals={m.get('species') for m in v.get(opposing+'_team',[])}
                for m in v.get(side+'_team',[]):
                    actor=m.get('species')
                    if (not actor or actor in rivals or not rivals or ident(m.get('item'))!='whiteherb'
                        or not m.get('name') or ident(m['name'])!=actor):
                        continue
                    rec=snap.get('pokemon',{}).get(side,{}).get(actor) or {}
                    neg={s:k for s,k in (rec.get('boosts') or {}).items() if
                         s in ('atk','def','spa','spd','spe','accuracy','evasion') and type(k) is int and -6<=k<0}
                    if rec.get('item_active') is True and neg and rec.get('last_move_turn')==self.turn and not rec.get('fainted'):
                        self.herb_armed[side,actor]=(tm,neg,m['name'].casefold(),rec.get('last_move'))
        for (side,actor),(start,negative,label,lastmove) in list(self.herb_armed.items()):
            if not 0<=tm-start<=6:
                continue
            prefix=('the opposing ' if side=='opponent' else '')+re.escape(label)
            # The restored-state phrase and the exact species/item must be
            # present; only the often clipped verb and punctuation vary.
            matched=any(re.fullmatch(prefix+r' (?:returned|urned|ie urned) its stats to normal using its white herb[.!l]*',line)
                        for line in lines)
            votes=self.herb_votes.setdefault((side,actor),set())
            if matched:
                votes.add((frame,tm))
            if not v or not _separate({(f,t) for f,t in votes if start<=t<=tm and tm-t<=2}):
                continue
            rec=snap.get('pokemon',{}).get(side,{}).get(actor) or {}
            if (rec.get('item_active') is False and rec.get('item_source')=='observed item loss'
                and not rec.get('fainted') and rec.get('last_move_turn')==self.turn
                and rec.get('last_move')==lastmove
                and all(rec.get('boosts',{}).get(s)==k for s,k in negative.items())):
                self.note('white_herb_restoration_but_stages_remain_lowered',self.turn,side,actor,
                          negative_stages_during_restore_banner=dict(negative))

    def _hazards(self,r,v,snap,tm,frame,lines):
        if not v:
            return
        own=snap.get('sides',{}).get('own',{})
        spikes=own.get('spikes') or {}
        toxic=own.get('toxicspikes') or {}
        ocr=r.get('ocr') or {}
        # Require independent ability-banner text in its UI region too.
        height=ocr.get('height') or 0
        ability=bool(height and any(ident(line.get('text'))=='toxicdebris'
               and line.get('words') and .25<min(w['y'] for w in line['words'])/height<.50
               for line in ocr.get('lines',[])))
        pre=self.last_sides
        if (self.last_snapshot is not None and 0<=tm-self.last_snapshot<=2.5 and pre==(False,False)
            and spikes.get('started_turn')==self.turn and spikes.get('layers')==1 and not toxic
            and ability and any(re.fullmatch(r'oxic spikes were scattered on the ground all around your side[.!]?',x) for x in lines)):
            self.hazard=(self.turn,tm,frame)
        if self.hazard:
            turn,start,first=self.hazard
            if (turn==self.turn and 0<tm-start<=2 and first!=frame and ability
                and spikes.get('started_turn')==turn and toxic.get('started_turn')==turn
                and spikes.get('layers')==toxic.get('layers')==1 and
                any(re.fullmatch(r'toxic spikes were scattered on the ground all around your[\W_]+side[.!]?',x) for x in lines)):
                self.note('one_toxic_debris_banner_added_two_hazard_kinds',turn,'own',
                          recorded=['spikes','toxicspikes'])
            if tm-start>2 or not spikes:
                self.hazard=None
        self.last_sides=bool(spikes),bool(toxic)
        self.last_snapshot=tm

    def _veil(self,v,snap,tm,frame,lines):
        for line in lines:
            m=re.fullmatch(r"(the opposing )?([a-z][a-z '-]{0,30}) used aurora veil[.!]?",line)
            if m:
                self.setters.setdefault((self.turn,'opponent' if m[1] else 'own',ident(m[2])),set()).add((frame,tm))
        if not v or v.get('controls',{}).get('choice')!='fight_or_switch':
            return
        for side in ('own','opponent'):
            veil=(snap.get('sides',{}).get(side,{}).get('auroraveil') or {})
            start=veil.get('started_turn')
            if type(start) is not int or start>=self.turn or veil.get('source')!='observed effect banner':
                self.veil_sources.pop(side,None)
                continue
            key=self.veil_sources.get(side)
            if key is None or key[0]!=start:
                # Source established only at the immediately following turn,
                # with the observed setter's immutable Mega form and stone.
                if self.turn!=start+1:
                    continue
                forms=snap.get('forms',{}).get(side,{})
                roster={m.get('species'):m for m in v.get(side+'_team',[])}
                found=[]
                for base,form in forms.items():
                    votes=self.setters.get((start,side,base),set())
                    definition=self.data.get('species',{}).get(form,{})
                    rec=snap.get('pokemon',{}).get(side,{}).get(form,{})
                    stone=ident(roster.get(base,{}).get('item'))
                    if (_separate(votes) and definition.get('isMega') is True
                        and stone and stone!='lightclay' and ident(definition.get('requiredItem'))==stone
                        and ident(definition.get('baseSpecies'))==base
                        and rec.get('last_move')=='auroraveil' and rec.get('last_move_turn')==start
                        and rec.get('item_active') is True and not rec.get('fainted')):
                        found.append((start,base,stone))
                other={spec for (turn,s,spec),votes in self.setters.items() if turn==start and s==side}
                if len(found)!=1 or other!={found[0][1]}:
                    continue
                self.veil_sources[side]=key=found[0]
            remain=veil.get('remaining')
            expected=max(0,5-(self.turn-start))
            if (isinstance(remain,list) and len(remain)==2 and all(type(x) is int for x in remain)
                and 0<=remain[0]<=remain[1]<=8 and remain[1]>expected):
                self.note('veil_timer_exceeds_confirmed_non_clay_setter',self.turn,side,key[1],
                          observed_item=key[2],set_on_turn=start,
                          archived_remaining=list(remain),remaining_upper_bound=expected)

    def feed(self,r):
        if r.get('kind') in ('capture_gap','capture_error','recognition_error'):
            self.reset()
            return
        if r.get('kind') not in ('engine_observation','event_ocr'):
            return
        tm,frame=_stamp(r),r.get('frame')
        if tm is None or not frame:
            return
        v=r.get('observation') or {}
        snap=v.get('battle_state') or {}
        if v:
            turn=snap.get('turn')
            if type(turn) is not int or turn<1:
                return
            if turn!=self.turn:
                if self.turn is not None and turn!=self.turn+1:
                    self.reset()
                self.turn=turn
                self.herb_armed.clear()
                self.herb_votes.clear()
                self.hazard=None
                self.last_sides=None
                self.last_snapshot=None
                self.setters={k:s for k,s in self.setters.items() if k[0]>=turn-1}
        if self.turn is None:
            return
        lines=banner_lines(r)
        self._herb(r,v,snap,tm,frame,lines)
        self._hazards(r,v,snap,tm,frame,lines)
        self._veil(v,snap,tm,frame,lines)

    def guard(self,turn,changes):
        for p in changes:
            if p.kind=='guard' and turn==p.turn+1:
                self.note('previous_guard_success_missing_from_archived_state',turn,p.side,p.actor,
                          evidence_turn=p.turn)

    def report(self):
        return [r for _,r in sorted(self.findings.items())]
