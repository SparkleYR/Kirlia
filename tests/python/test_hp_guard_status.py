"""Missing current HUD HP is conditional; never treat cached HP as a current observation."""
from copy import deepcopy
from pathlib import Path
from unittest import TestCase, skipUnless
from unittest.mock import patch

from kirlia.advisor import LiveAdvisor
from kirlia.live_planner import LivePlanner
from kirlia.simulator.client import MD_FORMAT, SimulatorClient

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT/'out/champions-md.db'


@skipUnless(DB.is_file() and (ROOT/'out/engine/md/upstream/dist/sim/index.js').is_file(),
            'Pinned M-D catalog and simulator required')
class CurrentOwnHpGuard(TestCase):
    def test_missing_hp_remains_conditional_and_readable_control_gets_joint_plan(self):
        scenario = {
            'own': [{'species':'heatran','moves':['heatwave','protect']},
                    {'species':'garchomp','moves':['dragonclaw','protect']}],
            'opponent': [{'species':'arcanine','moves':['flamethrower','protect']},
                         {'species':'rillaboom','moves':['woodhammer','protect']}],
        }
        advisor = LiveAdvisor(DB)
        advisor.configure(dict(own_team=scenario['own'],opponent_team=scenario['opponent']))
        advisor.manual_policy = True
        advisor.ledger.advance(3,'fixture')
        advisor.ledger.mon('own','heatran')['hp'] = .6
        advisor.ledger.mon('own','garchomp')['hp'] = .8

        def frame(hp):
            return dict(phase='battle',selecting=None,visible_moves=[],warnings=[],suggestions=[],
                        controls={'choice':'fight_or_switch','seconds_remaining':15},
                        battle_state=advisor.ledger.snapshot(),
                        active={'own':[dict(species='heatran',hp=hp),dict(species='garchomp',hp=.8)],
                                'opponent':[dict(species='arcanine',hp=1),dict(species='rillaboom',hp=1)]})

        with SimulatorClient(format=MD_FORMAT) as client:
            planner=LivePlanner(client,advisor.meta)
            # Freeze same legal scenario on both calls. Only current HUD HP
            # changes; actual production simulator and adapter execute.
            with patch.object(planner,'scenarios',side_effect=lambda *_: ([deepcopy(scenario)],set())), \
                 patch.object(planner,'evaluate_position',wraps=planner.evaluate_position) as evaluate:
                missing=frame(None)
                planner.analyze(advisor,missing)
                self.assertFalse(evaluate.call_args.args[2])
                self.assertEqual(missing['analysis']['status'],'conditional')
                self.assertEqual(missing['analysis']['reason_code'],'own_hp_unread')
                self.assertEqual(missing['analysis']['top_recommendations'],[])
                self.assertEqual(missing['suggestions'],[])
                self.assertTrue(missing['damage_estimates'])
                self.assertTrue(missing['speed_estimates'])
                self.assertEqual(advisor.ledger.mon('own','heatran')['hp'],.6)

                visible=frame(.6)
                planner.analyze(advisor,visible)
                self.assertTrue(evaluate.call_args.args[2])
                self.assertEqual(visible['analysis']['status'],'ready')
                self.assertNotIn('reason_code',visible['analysis'])
                self.assertTrue(visible['suggestions'])
                self.assertTrue(all(row['plan_kind']=='joint' for row in visible['suggestions']))
