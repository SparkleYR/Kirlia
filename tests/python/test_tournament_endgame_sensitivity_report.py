import unittest
from tools.tournament_endgame_sensitivity_report import report
class SensitivityReport(unittest.TestCase):
    def test_reports_unreached_and_refuses_missing_or_fabricated_probe(self):
        c={'seats':[1,2],'discovery':[1,2],'evaluate':[100],'cap':30,'maxBoardsPerSeed':3}
        d={'command':'move 1','nodes':2,'elapsed_ms':1,'valid':True,'cutoff':False,'tied':1}
        rows=[{'roster':'a','seat':1,'discovery':1,'status':'not_reached','checked':[]},
              {'roster':'a','seat':1,'discovery':2,'status':'not_reached','checked':[]},
              {'roster':'a','seat':2,'discovery':1,'status':'reached','checked':[{'separated':True,'samples':4,'censored':0}],
               'guard_candidates':1,'selection':{a:dict(d) for a in ['baseline','terminal','terminal_tiebreak']},
               'outcomes':[{'seed':100,'baseline':1,'terminal':1,'terminal_tiebreak':1}]}]
        r=report(rows,{'a'},c)
        self.assertEqual(r['seat_yield'],[1,2]);self.assertEqual(r['separating_boards'],1)
        with self.assertRaises(ValueError):report(rows[1:],{'a'},c)
        rows[-1]['selection']['terminal_tiebreak']['command']='move 2'
        with self.assertRaises(ValueError):report(rows,{'a'},c)
