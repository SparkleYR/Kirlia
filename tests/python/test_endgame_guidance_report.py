import unittest
from tools.endgame_guidance_report import report,IDS
class EndgameGuidanceReport(unittest.TestCase):
    def test_complete_and_uncertainty_bounds(self):
        c={'seats':[1,2],'held':[100],'cap':288}
        d={'command':'move 1','nodes':4,'valid':True,'cutoff':False,'tied':0,'root_candidates':2,'terminalRounds':0,'censored':0,'first_valid_ms':1,'elapsed_ms':3}
        rows=[{'case':k,'seat':seat,'selection':{'baseline':dict(d),'guided':dict(d)},'outcomes':[{'seed':100,'baseline':{'outcome':None,'replacements':0},'guided':{'outcome':1,'replacements':0}}]} for k in IDS for seat in [1,2]]
        result=report(rows,c)
        self.assertEqual(result['paired']['paired_score_difference_bounds'],[0,2])
        self.assertEqual(result['paired']['unpaired'],16)
        with self.assertRaises(ValueError):report(rows[:-1],c)
        rows[0]['selection']['guided']['nodes']=289
        with self.assertRaises(ValueError):report(rows,c)
