"""Verify the distributed clock CSV evidence without running a simulator."""
import csv
import hashlib
import json
from pathlib import Path
from unittest import TestCase

ROOT=Path(__file__).resolve().parents[2]/'docs/evidence'

class PublicClockEvidence(TestCase):
    def test_literal_bytes_and_counts(self):
        expected={'README.md','decode_public_clock.py','validation.json'}
        for phase in ('5s','18s'):
            expected.update(f'{phase}/{name}' for name in (
                'contract.json','decisions-01.csv','decisions-02.csv','games.csv','identity.json'))
        actual={}
        for line in (ROOT/'SHA256SUMS').read_text(encoding='utf8').splitlines():
            digest,name=line.split('  ',1)
            self.assertIn(name,expected)
            self.assertNotIn(name,actual)
            actual[name]=digest
            raw=(ROOT/name).read_bytes()
            self.assertNotIn(b'\r',raw,name)
            self.assertEqual(hashlib.sha256(raw).hexdigest(),digest,name)
        self.assertEqual(set(actual),expected)
        checked=json.loads((ROOT/'validation.json').read_text(encoding='utf8'))
        for phase in ('5s','18s'):
            with (ROOT/phase/'games.csv').open(newline='',encoding='utf8') as f:
                self.assertEqual(sum(1 for _ in csv.DictReader(f)),60)
            n=0
            for filename in ('decisions-01.csv','decisions-02.csv'):
                with (ROOT/phase/filename).open(newline='',encoding='utf8') as f:
                    n+=sum(1 for _ in csv.DictReader(f))
            self.assertEqual(n,checked[phase]['decisions'])
            self.assertTrue(checked[phase]['full_summary_exact'])

    def test_factorial_literal_bytes_and_counts(self):
        folder=ROOT/'factorial'
        expected={'README.md','contract.json','summary.json','validation.json',
                  *(f'games-{i:02}.jsonl' for i in range(1,7))}
        seen=set()
        for line in (folder/'SHA256SUMS').read_text(encoding='utf8').splitlines():
            digest,name=line.split('  ',1)
            self.assertIn(name,expected)
            self.assertNotIn(name,seen)
            seen.add(name)
            data=(folder/name).read_bytes()
            self.assertNotIn(b'\r',data,name)
            self.assertEqual(hashlib.sha256(data).hexdigest(),digest,name)
        self.assertEqual(seen,expected)
        contract=ROOT.parents[1]/'tests/fixtures/competitive/md-strategy-factorial-v1.json'
        self.assertEqual((folder/'contract.json').read_bytes(),contract.read_bytes())
        rows=[json.loads(line) for p in sorted(folder.glob('games-*.jsonl'))
              for line in p.read_text(encoding='utf8').splitlines()]
        self.assertEqual(len(rows),48)
        self.assertEqual(len({(r['roster_id'],r['seed'],r['seat'],r['arm']) for r in rows}),48)
        self.assertEqual(sum(len(r['decisions']) for r in rows),455)
        self.assertEqual(sum(len(r['referenceDecisions']) for r in rows),455)
        self.assertEqual(sum(len(r['replacement_events']) for r in rows),145)
        self.assertEqual(json.loads((folder/'validation.json').read_text(encoding='utf8'))['reporter_roundtrip'],'exact')
