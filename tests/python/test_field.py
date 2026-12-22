"""Check public-sheet priors independently of the old M-C model."""
from importlib.util import find_spec
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import sys
import unittest

from kirlia.engine.catalog import load_catalog, validate_set
from kirlia.engine.field import RESOURCE, apply_field, rank_sets, read_field, signature
from kirlia.engine.teams import set_candidates

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'tools'))
from collect_md import eligible
from fit_md import split, clean
from field_overlap import overlap


class FieldTests(unittest.TestCase):
    def test_partner_factor(self):
        a,b = ['a'], ['b']
        rows = [(a, ['fire','other'], 3), (b, ['water','grass'], 1)]
        self.assertEqual(rank_sets(rows, {'water','grass'}, 1)[0], ('a',))
        self.assertEqual(rank_sets(rows, {'water','grass'}, 2)[0], ('b',))

    @unittest.skipUnless(find_spec('numpy'), 'optional training dependency')
    def test_overlap(self):
        self.assertEqual(overlap(['abcdef'], ['abcxyz','abcdef'])[0].tolist(), [[3],[6]])

    def test_no_cross_event_leakage(self):
        def sheet(name):
            return [dict(species=name, ability='a', item='i', nature='n', moves=['b','a'])]
        rows = [('01','player',sheet('early')), ('02','different',sheet('clone')),
                ('02','other',sheet('unique')), ('03','player',sheet('clone'))]
        train,test,n = split(rows,'03')
        self.assertEqual((train,test,n), ([sheet('unique')],[sheet('clone')],2))

    def test_labels_and_dates(self):
        now = datetime(2026,12,17,tzinfo=timezone.utc)
        row = dict(id='a'*24,format='CUSTOM',game='VGC',name='Cup M-D',date='2026-12-05T02:00:00Z')
        self.assertTrue(eligible(row,now))
        for change in (dict(format='M-C'),dict(date='2026-12-02T01:00:00Z'),dict(name='Cup'),
                       dict(date='2026-12-17T02:00:00Z')):
            self.assertFalse(eligible(row|change,now))

    def test_aggregate_integrity(self):
        field = json.loads(gzip.decompress(RESOURCE.read_bytes()))
        report = json.loads((ROOT/'docs/md-field-20261217.json').read_bytes())
        self.assertEqual(len(report['sources']), report['used_events'])
        self.assertEqual(sum(s['accepted'] for s in report['sources']),field['teams'])
        self.assertEqual(sum(n for rows in field['sheets'].values() for _,_,n in rows),field['teams']*6)
        self.assertEqual(sum(field['teammates'].values()),field['teams']*15)
        self.assertEqual(sum(n for _,n in field['rosters']),field['teams'])
        self.assertEqual(field['catalog'],report['catalog'])
        self.assertEqual(field['factor'],report['factor'])
        self.assertGreater(report['test']['top4'][str(field['factor'])],report['test']['top4']['1'])
        self.assertNotIn('player',field)

    def test_priors_and_constraints(self):
        # The checked-in source manifest pins the same M-D catalog used by
        # the distributed public-sheet model; read_field checks its digest.
        path = ROOT/'tests/fixtures/engine/sources.json'
        cat = load_catalog(json.loads(path.read_bytes())['rules'],path)
        result = read_field(cat)
        model = apply_field(cat,result,['Rillaboom','Heatran','Primarina'])
        best = set_candidates(cat,'salamence',model,limit=1)[0]
        self.assertEqual(best['points_source'],'hypothesis')
        self.assertEqual(best['points'],dict(hp=2,spa=32,spe=32))
        self.assertEqual(best['item'],'salamencite')
        self.assertEqual(validate_set(cat,best).status,'legal')
        self.assertEqual(signature(best),model['field_sets']['salamence'][0])
        candidates = set_candidates(cat,'salamence',model,required={'item':'Sitrus Berry'})
        self.assertTrue(candidates)
        self.assertTrue(all(c['item']=='sitrusberry' for c in candidates))
        self.assertEqual(clean(cat,[])[1],'missing_six')
        with self.assertRaises(ValueError):
            apply_field(cat,result,['unknown'])


if __name__ == '__main__':
    unittest.main()
