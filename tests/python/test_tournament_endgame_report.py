import unittest
from tools.tournament_endgame_report import report

class EndgameReportTest(unittest.TestCase):
    def test_complete_pair_required_and_win_tie_separate(self):
        c={'seats':[1,2],'discovery':[11,17],'evaluate':[101,103],'cap':144,'positionsPerSeat':1}
        d={'command':'move 1','nodes':2,'elapsed_ms':1,'valid':True,'cutoff':False,'tied':2}
        rows=[{'roster':'a','seat':1,'discovery':11,'status':'not_reached'},
              {'roster':'a','seat':1,'discovery':17,'status':'not_reached'},
              {'roster':'a','seat':2,'discovery':11,'status':'reached',
               'selection':{'baseline':d,'terminal':d},
               'outcomes':[{'seed':101,'baseline':1,'terminal':1},{'seed':103,'baseline':1,'terminal':1}]}]
        result=report(rows,{'a'},c)
        self.assertEqual(result['missing_seats'],1)
        self.assertEqual(result['both_all_wins'],1)
        self.assertEqual(result['same_action'],1)
        self.assertEqual(result['by_arm']['terminal']['ties'],1)
        for invalid in (rows[:-1],rows[1:],rows+[rows[-1]]):
            with self.assertRaises(ValueError):report(invalid,{'a'},c)
