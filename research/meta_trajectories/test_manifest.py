import unittest
from manifest import replay_metadata, FORMAT, TIER, numtime
class TestManifest(unittest.TestCase):
    def sample(self):
        day='2026-12-23';clock=numtime(day+'T10:00:00')
        e={'id':FORMAT+'-1','players':['Example A','Example B'],'rating':1550}
        log='\n'.join(['|gametype|doubles','|tier|'+TIER,'|player|p1|Example A','|player|p2|Example B',f'|t:|{clock}','|teampreview',
          *[f'|poke|{p}|Mon-{i}' for p in ['p1','p2'] for i in range(6)],'|start','|turn|1','|move|p1a: Example|Protect|p1a: Example','|cant|p1b: Example|flinch','|switch|p2a: Example|Mon-A, L50|100/100','|win|Example A'])
        data={**e,'formatid':FORMAT,'format':TIER,'log':log}
        return e,data,day,numtime(day+'T23:59:59')
    def test_observed_not_submitted(self):
        e,b,day,cut=self.sample()
        x=replay_metadata(e,b,day,cut);self.assertEqual(x['visibleCounts']['move'],1);self.assertEqual(x['visibleCounts']['cant'],1)
        self.assertFalse(x['inputLogPresent']);self.assertEqual(x['winner'],'p1');self.assertNotIn('Example A',str(x))
    def test_private_never_parsed(self):
        e,b,day,cut=self.sample();b['private']=1;b['log']=None
        self.assertEqual(replay_metadata(e,b,day,cut),'notPublic')
    def test_wrong_format_and_incomplete_fail_closed(self):
        e,b,day,cut=self.sample();b['formatid']='gen9championsvgc2026regmc'
        self.assertEqual(replay_metadata(e,b,day,cut),'wrongFormat')
        b['formatid']=FORMAT;b['log']=b['log'].replace('|win|Example A','')
        self.assertEqual(replay_metadata(e,b,day,cut),'missingOrAmbiguousResult')
if __name__=='__main__': unittest.main()
