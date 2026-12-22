"""Leakage, format, censorship and deployment-gate checks for replay learning."""
from copy import deepcopy
import unittest

from kirlia.metagame import Metagame
from kirlia.replay_learning import examples, train, ReplayMoveModel
from kirlia.simulator import FORMAT


CATALOG = {'species': {'primarina': {'learnset':['hypervoice','protect'],'baseSpecies':'Primarina'},
    'scizor': {'learnset':['bulletpunch','protect'],'baseSpecies':'Scizor'},
    'scizormega': {'learnset':['bulletpunch','protect'],'baseSpecies':'Scizor'},
    'venusaur': {'learnset':['sleeppowder','protect'],'baseSpecies':'Venusaur'}},
    'moves':dict.fromkeys(['hypervoice','protect','bulletpunch','sleeppowder'],{})}


def replay(index=1):
    return {'id':FORMAT+'-'+str(index),'uploadtime':100+index,'private':0,'log':
        '|gametype|doubles\n|tier|[Gen 9 Champions] VGC 2026 Reg M-C\n'
        '|switch|p1a: Prima|Primarina, F|100/100\n|switch|p2a: Venu|Venusaur, M|100/100\n'
        f'|turn|{index}\n|move|p1a: Prima|Hyper Voice|p2a: Venu\n|move|p2a: Venu|Sleep Powder|p1a: Prima\n'
        '|-status|p1a: Prima|slp\n|turn|99\n|move|p2a: Venu|Protect|p2a: Venu\n'}


class TestReplayLearning(unittest.TestCase):
    def test_features_are_frozen_before_current_turn_actions(self):
        rows=examples(replay(),CATALOG['species'])
        self.assertIsNone(rows[0]['status'])
        self.assertEqual(rows[0]['opponents'],['venusaur'])
        self.assertNotIn('hypervoice',rows[0]['context'])

    def test_wrong_format_and_private_replays_are_rejected(self):
        wrong=replay();wrong['id']='gen9vgc2026regf-1'
        with self.assertRaises(ValueError):examples(wrong,CATALOG['species'])
        private=replay();private['private']=True
        with self.assertRaises(ValueError):examples(private,CATALOG['species'])

    def test_called_moves_and_illegal_moves_are_not_action_labels(self):
        data=replay();data['log']+='|move|p1a: Prima|Protect|p1a: Prima|[from] move: Sleep Talk\n|move|p1a: Prima|X-Scissor|p2a: Venu\n'
        rows=examples(data,CATALOG['species'])
        self.assertFalse(any(row['species']=='primarina' and row['move']!='hypervoice' for row in rows))

    def test_mega_change_does_not_drop_legal_pre_turn_species_action(self):
        data=replay();data['log']=data['log'].replace('Primarina','Scizor').replace('Hyper Voice','Bullet Punch').replace('|move|p1a: Prima|Bullet Punch',
            '|detailschange|p1a: Prima|Scizor-Mega, M\n|move|p1a: Prima|Bullet Punch')
        rows=examples(data,CATALOG['species'])
        self.assertTrue(any(row['species']=='scizor' and row['move']=='bulletpunch' for row in rows))

    def test_split_keeps_battles_together_and_duplicates_do_not_cross_split(self):
        data=[replay(i) for i in range(1,11)];data.append(deepcopy(data[0]))
        model=train(data,CATALOG,Metagame())
        self.assertEqual(model['training_replays'],8)
        self.assertEqual(model['test_replays'],2)
        training={row['id'] for row in model['source_manifest'] if row['split']=='train'}
        testing={row['id'] for row in model['source_manifest'] if row['split']=='test'}
        self.assertFalse(training & testing)
        self.assertFalse(model['deployment_eligible'])

    def test_sparse_prediction_is_normalized_with_prior_smoothing(self):
        model=ReplayMoveModel({'species_counts':{'primarina':{'hypervoice':10}},'context_counts':{}})
        probabilities=model.distribution('primarina','unseen',['hypervoice','protect'],{'hypervoice':.8,'protect':.8})
        self.assertAlmostEqual(sum(probabilities.values()),1)
        self.assertGreater(probabilities['hypervoice'],probabilities['protect'])
        self.assertGreater(probabilities['protect'],0)


if __name__=='__main__':unittest.main()
