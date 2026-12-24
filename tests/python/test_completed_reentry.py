"""Detached ledger tests for a normal switch then a forced cross-slot return."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import unittest
from tools.completed_reentry import Reentry
from tools.completed_session_review import SessionReview


NAMES=['Sneasler','Indeedee-F','Gardevoir','Heatran','Salamence','Basculegion','Rillaboom','Primarina']
def ident(s):return s.lower().replace('-','')
DATA={'species':{ident(s):{'name':s} for s in NAMES},'moves':{},'items':{}}
DATA['species']['indeedeef']['baseSpecies']='Indeedee'
ROSTER=[dict(species=ident(s)) for s in NAMES[:6]]
def stamp(s):
    return (datetime(2026,1,1,tzinfo=timezone.utc)+timedelta(seconds=s)).isoformat()
def banner(s,text):
    return dict(kind='event_ocr',captured_at=stamp(s),frame=str(s),
                ocr={'height':100,'lines':[{'text':text,'words':[{'y':70}]}]})
def board(turn,sec):
    first=turn==2
    own=['rillaboom','primarina']
    rival=['sneasler','gardevoirmega'] if first else ['indeedeef','sneasler']
    def active(team):return [dict(slot=i,species=x,hp=.5) for i,x in enumerate(team)]
    old=dict(boosts={'atk':-1,'def':-1,'spd':-1 if first else 0},moves=['closecombat'],
             last_move='closecombat',last_move_turn=1,active_turns=1 if first else 2, hp=.06,
             volatiles={} if first else {'itemlost':{'turn':2}},item_active=False)
    return dict(kind='engine_observation',captured_at=stamp(sec),frame=str(sec),observation=dict(
        opponent_team=deepcopy(ROSTER),active={'own':active(own),'opponent':active(rival)},
        controls={'choice':'fight_or_switch'},battle_state=dict(turn=turn,
            forms={'opponent':{'gardevoir':'gardevoirmega'}},pokemon={'opponent':{'sneasler':old}})))
def rows():
    c=[board(2,1)]
    for sec,line in [(3,'Trainer withdrew Sneasler!'),(7,'Trainer sent out Indeedee!'),
                    (12,'The opposing Gardevoir fainted!'),(17,'Trainer sent out Sneasler!'),
                    (21,"The opposing Sneasler's Sp. Def rose!")]:
        c.extend([banner(sec,line),banner(sec+1,line)])
    return c+[board(3,25)]
def feed(seq):
    w=Reentry(DATA)
    for row in seq:w.feed(row)
    return w


class CompletedReentryTests(unittest.TestCase):
    def test_detached_fix_preserves_new_loss_and_historical_moves(self):
        c=rows();source=deepcopy(c);w=feed(c)
        row,=w.rows
        self.assertEqual((row['from_slot'],row['to_slot'],row['turn']),(0,1,3))
        mons=deepcopy(c[-1]['observation']['battle_state']['pokemon'])
        ledger=SimpleNamespace(turn=3,mons=mons,slots={'opponent':{0:'indeedeef',1:'sneasler'}})
        w.apply(ledger)
        self.assertEqual(mons['opponent']['sneasler'],dict(hp=.06,moves=['closecombat'],active_turns=0,
             boosts={'spd':1},volatiles={'itemlost':{'turn':2}},item_active=False,
             last_move_turn=None,last_move=None))
        w.apply(ledger)
        self.assertEqual(c,source)
        self.assertIsNone(SessionReview(DATA,species_names=False).reentry)

    def test_gaps_duplicates_side_and_trainer_conflicts_abstain(self):
        c=rows()
        for variant in (
            c[:6]+[{'kind':'recognition_error'}]+c[6:], c[:6]+c[7:],
            c[:1]+[c[1],c[1]]+c[3:],
            c[:7]+[banner(17,'Other sent out Sneasler!'),banner(18,'Other sent out Sneasler!')]+c[9:],
            c[:5]+[banner(12,'Gardevoir fainted!'),banner(13,'Gardevoir fainted!')]+c[7:],
            c[:-1]+[banner(23,'The opposing Sneasler used Close Combat!'),c[-1]],
            c[:-1]+[board(3,100)], c[:-1]+[board(4,25)],
        ):
            self.assertEqual(feed(variant).rows,[])
        c[-1]['observation']['active']['own'][0]['species']='sneasler'
        self.assertEqual(feed(c).rows,[])

    def test_an_unproved_new_stage_or_extra_delta_is_not_overwritten(self):
        c=rows()
        for case in [c[:10]+c[11:],deepcopy(c)]:
            if len(case)==len(c):
                stages=case[-1]['observation']['battle_state']['pokemon']['opponent']['sneasler']['boosts']
                stages['spe']=1
            row,=feed(case).rows
            self.assertNotIn('boosts',row['corrected'])
            self.assertEqual(row['corrected']['active_turns'],0)

    def test_no_application_to_different_snapshot_or_later_turn(self):
        c=rows();w=feed(c)
        original=c[-1]['observation']['battle_state']['pokemon']
        for t in (3,4):
            mons=deepcopy(original);ledger=SimpleNamespace(turn=t,mons=mons,slots={'opponent':{1:'sneasler'}})
            if t==3:mons['opponent']['sneasler']['last_move']='direclaw'
            prior=deepcopy(mons);w.apply(ledger);self.assertEqual(mons,prior)
