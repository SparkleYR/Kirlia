"""Offline-only controls; no model, phone, captured or private battle data."""
from copy import deepcopy
from pathlib import Path
import gzip
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest

from tools.completed_commander import CommanderReview, STATS
from tools.completed_session_review import SessionReview
from tools.review_completed_game import review
from kirlia.battle_state import BattleLedger


def board(turn, linked, stages, *, choice='animation', side='opponent'):
    s = {k:stages for k in STATS} if type(stages) is int else stages
    mons = {'own':{}, 'opponent':{}}
    mons[side]['dondozo'] = {'boosts':s,'hp':1}
    snap = {'turn':turn, 'pokemon':mons, 'interactions':({side:{'host':'dondozo','partner':'tatsugiri','turn':1,'source':'observed Commander activation'}}
                                                         if linked else {}),'forms':{'own':{},'opponent':{}}}
    view = {'battle_state':snap,'controls':{'choice':choice}, 'active':{'own':[{'species':'salamence','slot':0,'hp':1}],
            'opponent':[{'species':'dondozo','slot':0,'hp':1},{'species':'tatsugiri','slot':1,'hp':1}]}}
    return {'kind':'engine_observation','observation':view,'ocr':{'height':100,'lines':[]}}


def banner(text,frame):
    return {'kind':'event_ocr','frame':frame,'captured_at':frame,
            'ocr':{'height':100,'lines':[{'text':line,'words':[{'y':70}]} for line in text.split('\n')]}}


WORDS = "The opposing Dondozo's Attack, Defense, Sp. Atk, Sp. Def, and Speed rose\nsharply!"
INITIAL = dict.fromkeys(STATS,2)
BAD = {**INITIAL,'atk':3,'def':3,'spa':3,'spe':3}
DATA = {'species':{},'items':{},'moves':{'hypervoice':{'target':'allAdjacentFoes'}}}


def case(second='b',src=WORDS):
    return [board(1,False,0),board(1,True,2),banner(src,'a'),
            banner(src,second),board(1,True,BAD)]


def audit(rows):
    c=CommanderReview()
    for r in rows:c.feed(r)
    v=board(2,True,BAD,choice='fight_or_switch')['observation']
    c.feed(dict(kind='engine_observation',observation=v))
    return c.corrected('opponent',v)


class CommanderControls(unittest.TestCase):
    def test_bounded_repair_and_order_up_not_undone(self):
        rows=case()+[banner('The opposing Dondozo used Order Up!','d'),
                     banner("The opposing Dondozo's Attack rose!",'e')]
        self.assertEqual(audit(rows),{'def':2,'spa':2,'spe':2})
        session=SessionReview(DATA)
        decision=board(2,True,BAD.copy(),choice='fight_or_switch')
        for r in rows+[decision]:session.feed(r)
        ledger=BattleLedger();ledger.turn=2;ledger.slots['opponent'][0]='dondozo'
        ledger.mons=deepcopy(decision['observation']['battle_state']['pokemon'])
        session.apply(ledger)
        self.assertEqual(ledger.mon('opponent','dondozo')['boosts'],dict(INITIAL,atk=3))
        self.assertEqual(decision['observation']['battle_state']['pokemon']['opponent']['dondozo']['boosts'],BAD)

    def test_missing_corroboration_stale_links_and_other_actions_abstain(self):
        for rows in (case(second='a'),case(src=WORDS.replace('The opposing ', '')),
                     case()[1:],case()+[board(1,False,0)],case()+[{'kind':'capture_gap'}],
                     case()+[banner('The opposing Dondozo used Curse!','c')],
                     case()+[banner('The opposing Dondozo used Order Up!','c')],
                     case()+[banner('All stat changes were eliminated!','c')]):
            with self.subTest(rows=rows):self.assertEqual(audit(rows),{})

    def test_no_repair_for_single_real_change_or_unexpected_stages(self):
        rows=case()[:-1]+[board(1,True,dict(INITIAL,spe=3))]
        self.assertEqual(audit(rows),{})
        c=CommanderReview()
        for r in case():c.feed(r)
        v=board(2,True,dict(BAD,spd=-1),choice='fight_or_switch')['observation']
        self.assertEqual(c.corrected('opponent',v),{})
        v=board(3,True,BAD,choice='fight_or_switch')['observation']
        self.assertEqual(c.corrected('opponent',v),{})

    def test_spread_label_is_not_a_target_verdict(self):
        a=SessionReview(DATA);r=board(2,True,BAD,choice='fight_or_switch');v=r['observation']
        v['suggestions']=[{'actions':[{'move':'hypervoice','spread':True}]}];a.feed(r)
        d=a.report()['decisions'][0]
        self.assertEqual(d['commander_spreads'],[{'move':'hypervoice','exposed_opponent':'dondozo','unreachable_partner':'tatsugiri'}])
        self.assertEqual(d['recorded_explicit_hidden_targets'],[])
        for move,spread,target in [('dragonpulse',False,'tatsugiri'),('hypervoice',True,None)]:
            v['suggestions']=[{'actions':[{'move':move,'spread':spread,'target_side':'foe','target':target}]}];a.feed(r)
        self.assertEqual(a.report()['decisions'][0]['recorded_explicit_hidden_targets'],['dragonpulse'])
        r=board(3,False,0,choice='fight_or_switch');r['observation']['suggestions']=v['suggestions'];a.feed(r)
        self.assertEqual(a.report()['decisions'][1]['commander_spreads'],[])

    def test_no_claim_if_only_searching_and_references_reported_separately(self):
        a=SessionReview(DATA)
        for t in [1,2,3]:
            r=board(t,False,0,choice='fight_or_switch')
            v=r['observation'];v['analysis']={'status':'searching'}
            if t==2:v['decision_reference']=[{'example':True}]
            if t==3:v['warnings']=[{'text':'The second opposing slot is unreadable. Paired recommendations are withheld.'}]
            a.feed(r)
        d=a.report()['decisions'];self.assertEqual([w['availability'] for w in d],['not_journaled','reference_only','not_journaled'])
        self.assertEqual([w['unreadable_slot_warning'] for w in d],[[],[],['opponent']])
        self.assertFalse(a.report()['matching_result_screen'])

    def test_launcher_entrypoint_on_a_closed_journal_with_spaces_in_its_path(self):
        root = Path(__file__).resolve().parents[2]
        with tempfile.TemporaryDirectory() as temp:
            trace = Path(temp)/'finished synthetic battle.jsonl.gz'
            rows = [{'kind':'match_start','regulation':'M-D'},
                    board(1,False,0,choice='fight_or_switch'),
                    {'kind':'result_screen','outcome':'win'},
                    {'kind':'match_end','status':'completed_manual','outcome':'win'}]
            with gzip.open(trace,'wt',encoding='utf8') as f:
                for row in rows:f.write(json.dumps(row)+'\n')
            env = {**os.environ, 'PYTHONPATH':str(root/'src/python')}
            if os.name=='nt' and (root/'out/champions-md.db').is_file():
                # CI builds the real catalog before unittest. Invoke the actual
                # .cmd, including handling spaces, pause, and exit-code forwarding.
                cmd = [os.environ['COMSPEC'],'/d','/c','call','Review completed battles.cmd',str(trace)]
            else:
                db = Path(temp)/'test.db'
                with sqlite3.connect(db) as conn:
                    for table in ('species','moves','items','abilities','type_chart','natures'):
                        conn.execute(f'CREATE TABLE {table} (data_json TEXT)')
                cmd = [sys.executable,'-m','tools.review_completed_game','--database',str(db),
                       '--species-names',str(trace)]
            result = subprocess.run(cmd,cwd=root,env=env,input='\n',capture_output=True,text=True,
                                    encoding='utf8',errors='replace',timeout=40)
            self.assertEqual(result.returncode,0,result.stderr)
            parsed, _ = json.JSONDecoder().raw_decode(result.stdout.lstrip())
            self.assertTrue(parsed[0]['completed_battle_review']['matching_result_screen'])

    def test_session_review_requires_completed_result_before_any_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'private.gz'
            with gzip.open(p,'wt') as f:f.write(json.dumps({'kind':'match_start','regulation':'M-D'})+'\n')
            with self.assertRaisesRegex(ValueError,'Incomplete'):
                review(p,DATA,battle_review=True,species_names=True)


if __name__=='__main__':
    unittest.main()
