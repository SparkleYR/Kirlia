"""Opening-terrain proof uses public chronology; no future or private fixture."""
import unittest
from copy import deepcopy
from kirlia.battle_state import BattleLedger
from tools.completed_terrain import TerrainEvidence

DATA={'species':{
 'rillaboom':{'abilities':{'H':'Grassy Surge','0':'Overgrow'}},
 'sneasler':{'abilities':{'0':'Unburden'}},
 'milotic':{'abilities':{'0':'Competitive'}},
 'froslass':{'abilities':{'0':'Snow Cloak'}},
 'weezing':{'abilities':{'0':'Neutralizing Gas'}},
 'gardevoir':{'abilities':{'0':'Trace'}},
}}
def board(item='Assault Vest',turn=1,foes=('milotic','froslass')):
 return {'kind':'engine_observation','ocr':{'height':100,'lines':[]},'observation':{
  'controls':{'choice':'fight_or_switch'},
  'own_team':[{'species':'rillaboom','ability':'Grassy Surge','item':item,'evidence':{'item':{'verified':True},'ability':{'verified':True}}}],
  'active':{side:[{'species':m,'hp':1} for m in mons] for side,mons in [('own',('rillaboom','sneasler')),('opponent',foes)]},
  'battle_state':{'turn':turn,'field':{'terrain':{'id':'grassyterrain','started_turn':0,'remaining':[5,8]}},
  'pokemon':{'own':{'rillaboom':{'item_active':True,'active_turns':0}}}}
 }}
def event(stamp):
 return {'kind':'event_ocr','captured_at':stamp,'ocr':{'height':100,'lines':[{'text':'Grass grew to cover the battlefield!','words':[{'y':70}]}]}}
def run(first,stamps=('a','b'),gap=False):
 e=TerrainEvidence(DATA)
 for s in stamps:e.feed(event(s))
 if gap:e.feed({'kind':'capture_gap'})
 e.feed(first)
 return e
def ledger(turn=1,started=0):
 l=BattleLedger();l.turn=turn;l.field['terrain']={'id':'grassyterrain','started_turn':started,'remaining':[6-turn,9-turn]};return l

class TerrainTests(unittest.TestCase):
 def test_known_item_and_extender(self):
  for item,expected in [('Assault Vest',5),('Terrain Extender',8)]:
   p=run(board(item));l=ledger()
   self.assertEqual(p.apply(l),'rillaboom');self.assertEqual(l.field['terrain']['remaining'],[expected]*2)
   self.assertIsNone(p.apply(l))
   l=ledger(3);p.apply(l);self.assertEqual(l.field['terrain']['remaining'],[expected-2]*2)

 def test_not_infer_from_unknown_item_or_ambiguous_actor_or_suppression(self):
  cases=[board('',1),board('Assault Vest',2),board(foes=('rillaboom','froslass')),board(foes=('weezing','milotic')),board(foes=('gardevoir','milotic'))]
  x=board();x['observation']['own_team'][0]['evidence']['item']['verified']=False;cases.append(x)
  x=board();x['observation']['battle_state']['pokemon']['own']['rillaboom']['item_active']=False;cases.append(x)
  x=board();x['observation']['battle_state']['field']['magicroom']={'remaining':[4,4]};cases.append(x)
  for b in cases:self.assertIsNone(run(b).apply(ledger()))

 def test_no_contemporaneous_proof_no_repair(self):
  for stamps,gap in [(('a','a'),False),(('a',),False),(('a','b'),True)]:
   self.assertIsNone(run(board(),stamps,gap).apply(ledger()))
  # Replayed stale proof may not narrow a subsequent replacement.
  p=run(board());self.assertIsNone(p.apply(ledger(3,2)))
  x=board(turn=4);x['observation']['battle_state']['field']['terrain']=None;p.feed(x)
  self.assertIsNone(p.apply(ledger(4)))

 def test_no_interval_expansion_or_unsupported_expiry(self):
  p=run(board());l=ledger()
  l.field['terrain']['remaining']=[7,8];self.assertIsNone(p.apply(l))
  self.assertIsNone(p.apply(ledger(6)))
