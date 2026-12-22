"""Exercise the installed models through the same OCR and worker path as the dashboard."""
import json
from pathlib import Path
import unittest

from kirlia.md_live import MDAdvisor
from kirlia.server import practice_sheet
from kirlia.simulator.client import MD_FORMAT, SimulatorClient
from test_manual_session import screen

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT/'out/engine/md/audit-v2/validated/models'
FOES = ['Garchomp','Gholdengo','Dragonite','Rillaboom','Incineroar','Primarina']


def battle_views():
    with SimulatorClient(format=MD_FORMAT) as client:
        advisor = MDAdvisor(ROOT/'out/champions-md.db',client,MODELS)
        team = client.validate(practice_sheet()['paste'])['team']
        advisor.configure(dict(own_team=team,opponent_team=FOES))
        rows = [(m['species'],.19,.162+i*.1165) for i,m in enumerate(team)]
        preview = screen(rows+[('Show Summary',.7,.94),('Casual Battle Double Battle',.45,.03)])
        baseline = advisor.observe_stream(preview)
        learned = advisor.observe_manual(preview)
        fight = screen([('Fight',.91,.64),('Salamence',.118,.90),('Sneasler',.284,.90),
                        ('170/170',.16,.97),('155/155',.328,.97),('Garchomp',.65,.05),
                        ('Gholdengo',.817,.05),('100%',.715,.125),('100%',.882,.125)])
        advisor.enable_background_search()
        try:
            searching = advisor.observe_manual(fight)
            advisor.pending_search[1].result(timeout=30)
            moves = advisor.observe_manual(fight)
            target = advisor.observe_manual(screen([('Close',.68,.91),('Battle Info',.51,.91),('Effective',.42,.4)]))
            advisor.observe_stream(fight)
            advisor.pending_search[1].result(timeout=30)
            original = advisor.observe_stream(fight)
        finally:
            advisor.close_search()
        return dict(baseline=baseline,preview=learned,searching=searching,moves=moves,target=target,original=original)


@unittest.skipUnless((MODELS/'manifest.json').exists() and (ROOT/'out/champions-md.db').exists(),
                     'Requires the local M-D simulator and catalog')
class ManualPolicy(unittest.TestCase):
    def test_md_preview_covers_the_official_registration_list(self):
        from kirlia.icons import IconRecognizer
        if not (ROOT/'out/sprites/kirlia-icons.json').exists():
            self.skipTest('Optional Champions template installation')
        with SimulatorClient(format=MD_FORMAT) as client:
            advisor=MDAdvisor(ROOT/'out/champions-md.db',client,MODELS)
            registration={row['id'] for row in advisor.catalog.data['official']['pokemon']}
            self.assertEqual(len(registration),288)
            icons=IconRecognizer(advisor.data['species'],registration=registration)
            self.assertEqual(icons.missing,[])

    def test_uses_paired_models_only_for_manual_recommendations(self):
        views = battle_views()
        preview = views['preview']
        self.assertEqual(preview['preview_engine']['policy']['candidates'],90)
        self.assertEqual(len(set(preview['suggestions'][0]['command'])),4)
        self.assertNotEqual(preview['suggestions'][0]['command'],views['baseline']['suggestions'][0]['command'])
        self.assertEqual(views['searching']['analysis']['status'],'searching')
        moves = views['moves']
        self.assertTrue(moves['analysis']['policy']['active'])
        best = moves['suggestions'][0]
        self.assertGreater(best['actor_weight'],0)
        self.assertGreater(best['score'],best['search_score'])
        for row in moves['suggestions']:
            self.assertLessEqual(row['score']-row['search_score'],.100001)
        self.assertEqual(views['target']['decision_reference'][0],best)
        self.assertNotIn('policy',views['original']['analysis'])
        self.assertTrue(all('actor_weight' not in row for row in views['original']['suggestions']))

    def test_boosted_mimikyu_exposes_a_faster_ko_and_guard(self):
        with SimulatorClient(format=MD_FORMAT) as client:
            advisor=MDAdvisor(ROOT/'out/champions-md.db',client,MODELS)
            team=client.validate(practice_sheet()['paste'])['team']
            advisor.configure(dict(own_team=team,opponent_team=['Mimikyu','Metagross','Kingambit']))
            advisor.brought=['sneasler','primarina','incineroar','heatran']
            advisor.ledger.mon('opponent','regidrago').update(was_active=True,fainted=True,hp=0)
            advisor.ledger.advance(2,'test')
            advisor.note('mimikyu',side='opponent',moves=['swordsdance'])
            advisor.ledger.mon('opponent','mimikyu')['boosts']={'atk':2}
            fight=screen([('Fight',.91,.64),('Sneasler',.118,.90),('Primarina',.284,.90),
                          ('157/157',.16,.97),('187/187',.328,.97),('Mimikyu',.65,.05),
                          ('Metagross',.817,.05),('100%',.715,.125),('100%',.882,.125)])
            view=advisor.observe_manual(fight)
            hammer=next(d for d in view['damage_estimates'] if d['target']=='primarina' and d['move']=='woodhammer')
            self.assertGreater(hammer['max'],1.49)
            best=view['suggestions'][0]
            self.assertEqual(best['actions'][1]['move'],'protect')
            self.assertIn('Protect covers',best['why'])

    def test_partial_preview_and_missing_set_fall_back(self):
        with SimulatorClient(format=MD_FORMAT) as client:
            advisor = MDAdvisor(ROOT/'out/champions-md.db',client,MODELS)
            team = client.validate(practice_sheet()['paste'])['team']
            advisor.configure(dict(own_team=team,opponent_team=FOES[:5]))
            preview = screen([('Select 4 for battle',.42,.24)])
            for foes in (FOES[:5],FOES):
                advisor.configure(dict(opponent_team=foes))
                if len(foes)==6:
                    advisor.known['own']['salamence'].pop('nature')
                view = advisor.observe_manual(preview)
                self.assertTrue(view['suggestions'][0]['basis'].startswith('Preview fallback'))
                self.assertNotIn('policy',view['preview_engine'])
                self.assertFalse(advisor.manual_policy)
                self.assertFalse(advisor.brought)


if __name__=='__main__':
    print(json.dumps(battle_views()))
