"""Replay adapter boundaries without archived private data or model weights."""
import gzip
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

from tools.replay_phone_prefix import eligible, replay


def archived(turn, suggestions=None):
    return {'phase':'battle','battle_state':{'turn':turn},
            'controls':{'choice':'fight_or_switch'},
            'suggestions':suggestions or [],
            'active':{side:[{'hp':.5},{'hp':.9}] for side in ('own','opponent')}}


class FakeAdvisor:
    def __init__(self):
        self.calls=[]
        self._observe=lambda *_: None
        self.battle_advice=lambda *_: None
        self.preview_advice=lambda *_: None
        self.brought=[]

    def observe_manual_events(self,ocr):
        self.calls.append(('event',ocr['index']))

    def observe_manual(self,ocr):
        self.calls.append(('decision',ocr['index']))
        return archived(ocr['index'])


class PhonePrefixTests(unittest.TestCase):
    def test_phase_selector_ignores_already_served_or_unrecognized(self):
        self.assertTrue(eligible(archived(3),'fight_or_switch',3))
        self.assertFalse(eligible(archived(2),'fight_or_switch',3))
        self.assertFalse(eligible(archived(3,[{'title':'served'}]),'fight_or_switch',3))
        v=archived(3)
        v['active']['own'].pop()
        self.assertFalse(eligible(v,'fight_or_switch',3))

    def test_chronological_replay_stops_at_target_without_future_events(self):
        rows=[]
        for i in range(1,6):
            rows.extend([{'kind':'event_ocr','ocr':{'index':i}},
                         {'kind':'engine_observation','ocr':{'index':i},'observation':archived(i)}])
        with tempfile.TemporaryDirectory() as folder:
            trace=Path(folder)/'synthetic.gz'
            with gzip.open(trace,'wt',encoding='utf8') as f:
                for row in rows:f.write(json.dumps(row)+'\n')
            advisor=FakeAdvisor()
            prior=advisor.battle_advice
            result=replay(trace,advisor)
        self.assertEqual(advisor.calls,[(kind,i) for i in range(1,4) for kind in ('event','decision')])
        self.assertEqual(result['chronological_engine_observations'],3)
        self.assertEqual(result['turn'],3)
        self.assertEqual(result['recommendation_count'],0)
        self.assertEqual(advisor.battle_advice,prior)
        self.assertNotIn('ocr',result)


if __name__=='__main__':
    unittest.main()
