import unittest, csv, io
from study import summarize,SP_COLUMNS
class StudyTest(unittest.TestCase):
    def test_no_joint_or_complete_raw_replica(self):
        cols=['pokemon','column_position','category','rank','name','percentage',*SP_COLUMNS]
        f=io.StringIO();w=csv.DictWriter(f,fieldnames=cols);w.writeheader()
        def row(cat,r,name,p,sp=None):
            w.writerow(dict(pokemon='Garchomp',column_position=11,category=cat,rank=r,name=name,percentage=p,**(dict(zip(SP_COLUMNS,sp)) if sp else {})))
        row('held_item',1,'Garchompite Z','27.8%');row('held_item',2,'Choice Scarf','19.2%')
        row('move',1,'Earth Power','26%');row('move',2,'Protect','20%')
        row('stat_alignment',1,'Timid','5.8%');row('stat_points',1,'','15.2%',[2,0,0,32,0,32])
        row('teammate',1,'Rillaboom','')
        p=[dict(species='Garchomp',moves=['Protect'],item='Garchompite Z',nature='Jolly',ability='Rough Skin',count=5)]
        a=summarize(f.getvalue().encode(),dict(battleName='Garchomp',showdownId='garchomp',position=11),p,'example')
        self.assertEqual(a['coverage']['move']['absentNames'],['Earth Power'])
        self.assertEqual(a['coverage']['held_item']['absentNames'],['Choice Scarf'])
        self.assertEqual(a['statPointSupport']['speedPointValuesReported'],[32]);self.assertFalse(a['statPointSupport']['jointWithItemNatureMoves'])
        self.assertIsNone(a['populationN']);self.assertEqual(a['teammateRankRows']['numericPercentRows'],0)
        self.assertNotIn('teammateNames',a);self.assertNotIn('jointSets',a)
    def test_percentage_and_sp_do_not_impute(self):
        from study import ratio,points
        self.assertIsNone(ratio({'percentage':''}));self.assertIsNone(ratio({'percentage':'unknown'}));self.assertIsNone(points({}))
if __name__=='__main__':unittest.main()

class FrozenEvidenceTest(unittest.TestCase):
    def test_exact_scope_and_crosscheck(self):
        import json,pathlib
        base=pathlib.Path(__file__).resolve().parent
        a=json.loads((base/'gap-study.json').read_text());x=json.loads((base/'cross-check.json').read_text())
        self.assertEqual(len(a['records']),44);self.assertFalse(a['failures'])
        r=next(r for r in a['records'] if r['species']=='Rillaboom')
        self.assertEqual(r['coverage']['move']['leadingReported']['reportedPercent'],97.8)
        self.assertEqual(r['coverage']['held_item']['leadingReported']['reportedPercent'],78.6)
        self.assertIn({'name':'Terrain Extender','rank':10,'reportedPercent':0.2},r['coverage']['held_item']['largestGapExamples'])
        self.assertEqual(r['coverage']['stat_alignment']['leadingReported']['reportedPercent'],88.6)
        self.assertEqual(x['sources'][0]['rillaboom'],x['sources'][1]['rillaboom'])
        g=next(r for r in a['records'] if r['species']=='Garchomp')
        self.assertEqual(g['statPointSupport']['speedPointValuesReported'],[32])
        self.assertEqual({m['name']:m['reportedPercent'] for m in g['timingItems']},{'Garchompite Z':27.8,'Choice Scarf':19.2,'Garchompite':2.6})
        self.assertFalse(a['jointBuildEvidence']);self.assertIsNone(a['sampleSize'])
        self.assertTrue(all(s['datedRank']==s['indexRank'] for s in a['records']))
