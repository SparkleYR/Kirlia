"""Replay the two local phone archives without connecting to Android."""
import json
import os
import shutil
import time
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from kirlia.autoplay import MatchPilot
from kirlia.icons import IconRecognizer
from kirlia.match_recording import open_trace, trace_path
from kirlia.md_live import MDAdvisor
from kirlia.ranked_layout import project
from kirlia.simulator.client import MD_FORMAT, SimulatorClient


ROOT = Path(__file__).resolve().parents[2]
FAILED = ROOT/'out/live/md-ranked-20261204T130608Z-feb913'
FIRST = ROOT/'out/live/md-ranked-01'
MODELS = ROOT/'out/engine/md/audit-v2/validated/models'
TIMEOUTS = ROOT/'out/live/md-ranked-20261204T194922Z-f1b0f3'
TIMED_TARGET = ROOT/'out/live/md-ranked-20261204T193928Z-beea14'


class RankedTargetReplay(unittest.TestCase):
    @unittest.skipUnless(trace_path(TIMEOUTS).is_file() and MODELS.is_dir(),'Ranked Corviknight trace required')
    def test_corviknight_endgame_uses_observed_boost_and_targets(self):
        from kirlia.advisor import identifier
        with open_trace(trace_path(TIMEOUTS),'rt') as source:
            rows = list(map(json.loads,source))
        plan = next(r for r in rows if r['kind']=='plan' and r['round']==10)
        view = next(r['observation'] for r in rows if r['kind']=='engine_observation' and r['frame']==plan['frame'])
        with SimulatorClient(format=MD_FORMAT) as client:
            advisor = MDAdvisor(ROOT/'out/champions-md.db',client,MODELS)
            advisor.configure({'own_team':list(rows[0]['expected_team'].values()),
                               'opponent_team':[m['species'] for m in view['opponent_team']]})
            state = view['battle_state']
            advisor.ledger.mons,advisor.ledger.turn = state['pokemon'],state['turn']
            advisor.ledger.field,advisor.ledger.sides,advisor.ledger.forms = state['field'],state['sides'],state['forms']
            for member in view['opponent_team']:
                advisor.note(member['species'],side='opponent',moves=[identifier(m) for m in member['moves']])
            # Replay only the two missed events into the archived decision state.
            for row in rows:
                if row is plan: break
                if row['kind'] in ('event_ocr','engine_observation') and any(fragment in row['ocr']['text'].lower() for fragment in
                        ("orviknight's defense rose sharply","out of its confusion")):
                    advisor.observe_events(row['ocr'])
            self.assertEqual(advisor.ledger.mon('opponent','corviknight')['boosts']['def'],2)
            self.assertNotIn('confusion',advisor.ledger.mon('own','rillaboom')['volatiles'])
            scenarios,_ = advisor.planner.scenarios(advisor,view['active'],view)
            self.assertTrue(all(len(set(m['moves']))==len(m['moves']) for s in scenarios for m in s['opponent']))
            view['suggestions'] = []
            advisor.planner.analyze(advisor,view)
            self.assertEqual({s['actions'][0]['move'] for s in view['suggestions']},{'woodhammer','grassyglide'})
            self.assertTrue(all(s['plan_kind']=='joint' for s in view['suggestions']))

    @unittest.skipUnless(os.name=='nt' and trace_path(TIMEOUTS).is_file() and (TIMEOUTS/'frames').is_dir(),
                         'Optional ranked timeout images and Windows OCR required')
    def test_ranked_timeout_screens_through_windows_ocr(self):
        from kirlia.advisor import LiveAdvisor
        from kirlia.live import WindowsOCR
        with open_trace(trace_path(TIMEOUTS),'rt') as source:
            rows = list(map(json.loads,source))
        worker = WindowsOCR()
        self.addCleanup(worker.close)
        advisor = LiveAdvisor(ROOT/'out/champions-md.db')
        pilot = MatchPilot(rows[0]['expected_team'])
        pilot.bring = ['incineroar','primarina','rillaboom','terrakion']
        pilot.locked_preview = True
        with TemporaryDirectory() as directory:
            path = Path(directory)/'analysis.png'
            def read(second):
                row = next(r for r in rows if r['kind']=='engine_observation' and r['at'][11:19]==second)
                shutil.copyfile(TIMEOUTS/'frames'/(row['frame']+'.png'),path)
                ocr = worker.recognize(path)
                observation = advisor.observe(ocr,path)
                return observation,project(advisor,ocr,path,observation)
            advisor.configure({'own_team':list(rows[0]['expected_team'].values()),
                               'opponent_team':['wyrdeer','abomasnow','corviknight','garchomp','ninetales','whimsicott']})
            board,screen = read('19:50:48')
            self.assertEqual([m.get('hp') for m in board['active']['own']],[1.0,1.0])
            self.assertEqual(screen['actor'],'incineroar')
            _,screen = read('19:51:03')
            self.assertEqual(set(screen['moves']),{0,1,2,3})
            self.assertTrue(screen['back_visible'])
            _,screen = read('19:51:26')
            self.assertEqual((screen['actor'],screen['moves']),('primarina',['moonblast']))
            self.assertEqual((screen['cards']['foe0'],screen['cards']['foe1']),('garchomp','abomasnow'))
            for sec in ('19:58:10','19:58:18'):
                _,screen = read(sec)
                self.assertIn('incineroar',pilot.party(screen,None)[0]['label'])
            _,screen = read('19:59:12')
            self.assertEqual((screen['kind'],screen['actor']),('fight_or_switch','rillaboom'))
            _,screen = read('20:03:19')
            self.assertEqual((screen['actor'],screen['moves'],screen['cards']['foe0']),
                             ('rillaboom',['highhorsepower'],'corviknight'))

    @unittest.skipUnless(os.name=='nt' and trace_path(TIMED_TARGET).is_file() and (TIMED_TARGET/'frames').is_dir(),
                         'Local timed target screen and Windows OCR required')
    def test_countdown_obscuring_close_combat(self):
        from kirlia.advisor import LiveAdvisor
        from kirlia.live import WindowsOCR
        session = TIMED_TARGET
        with open_trace(trace_path(session),'rt') as source:
            rows = list(map(json.loads,source))
        advisor = LiveAdvisor(ROOT/'out/champions-md.db')
        advisor.configure({'own_team':list(rows[0]['expected_team'].values()), 'opponent_team':['steelix','charizard']})
        board = next(r for r in rows if r['kind']=='engine_observation' and r['at'][11:19]=='19:43:42')
        advisor.last_active = board['observation']['active']
        worker = WindowsOCR()
        self.addCleanup(worker.close)
        with TemporaryDirectory() as directory:
            path = Path(directory)/'target.png'
            for second in ('19:43:43','19:43:44','19:43:45'):
                row = next(r for r in rows if r['kind']=='engine_observation' and r['at'][11:19]==second)
                shutil.copyfile(session/'frames'/(row['frame']+'.png'),path)
                ocr = worker.recognize(path)
                advisor.last_active_at = time.monotonic()
                view = advisor.observe(ocr,path)
                screen = project(advisor,ocr,path,view)
                self.assertEqual((screen['kind'],screen['actor'],screen['moves']),('target_selection','terrakion',['closecombat']))
                self.assertEqual(screen['cards']['foe0'],'steelix')


@unittest.skipUnless(MODELS.is_dir(), 'Local M-D bundle required')
class RankedReplay(unittest.TestCase):
    @unittest.skipUnless(trace_path(FAILED).is_file() and (FAILED/'frames').is_dir(),'Optional ranked preview images required')
    def test_failed_preview_and_nicknamed_opponent_through_live_entrypoint(self):
        with open_trace(trace_path(FAILED),'rt') as source:
            trace = [json.loads(line) for line in source]
        with SimulatorClient(format=MD_FORMAT) as client:
            advisor = MDAdvisor(ROOT/'out/champions-md.db', client, MODELS)
            advisor.icons = IconRecognizer(advisor.data['species'])
            team = next(row['expected_team'] for row in trace if row['kind']=='match_start')
            advisor.configure({'own_team':list(team.values())})
            pilot = MatchPilot(team)
            advisor.enable_background_search()
            self.addCleanup(advisor.close_search)
            menu_count = decision_count = preview_count = 0
            for row in trace:
                if row['kind'] != 'engine_observation':
                    continue
                kind = row['observation']['ranked_controls']['kind']
                if kind not in ('preview','fight_or_switch','move_selection') or kind=='preview' and preview_count>=2:
                    continue
                path = FAILED/'frames'/(row['frame']+'.png')
                view = advisor.observe_stream(row['ocr'],path)
                if kind=='preview':
                    preview_count += 1
                    if preview_count==2:
                        self.assertEqual(advisor.opponent_team,['medicham','whimsicott','sinistcha','indeedeef','regigigas','staraptor'])
                        self.assertEqual(len(view['suggestions']),3)
                        command = view['suggestions'][0]['command']
                        self.assertIn(command[0],pilot.advance(view)[0]['label'])
                        self.assertEqual(pilot.bring,command)
                        partial = {'warnings':[],'suggestions':[]}
                        advisor.opponent_team.pop()
                        advisor.preview_advice(partial)
                        self.assertEqual(partial['preview_engine']['coverage']['opponent'],120)
                        advisor.opponent_team.append('staraptor')
                    continue
                self.assertEqual([m['species'] for m in view['active']['opponent']],['staraptor','medicham'])
                if advisor.pending_search:
                    advisor.pending_search[1].result(timeout=35)
                if kind=='move_selection':
                    menu_count += 1
                    self.assertTrue(view['suggestions'] or view.get('decision_reference'))
                elif view['suggestions'] and view['suggestions'][0]['plan_kind']=='joint':
                    decision_count += 1
                    self.assertEqual([s['rank'] for s in view['suggestions']],[1,2,3])
                    self.assertTrue(pilot.accept_command(view,view['ranked_controls']['actor']))
                    self.assertEqual(list(pilot.commands.values()),view['suggestions'][0]['actions'])
            self.assertEqual(menu_count,2)
            self.assertGreaterEqual(decision_count,4)
            self.assertEqual(advisor.foe_aliases.get('nirvana'),{'medicham'})
            advisor.close_search()

    @unittest.skipUnless((FIRST/'match.mp4').is_file(),'First ranked video required')
    def test_visible_numbered_tabs_for_all_four_selections(self):
        import cv2
        from kirlia.advisor import LiveAdvisor
        advisor = LiveAdvisor(ROOT/'out/champions-md.db')
        video = cv2.VideoCapture(str(FIRST/'match.mp4'))
        self.addCleanup(video.release)
        with TemporaryDirectory() as directory:
            path = Path(directory)/'preview.png'
            for seconds, expected in [(45,[]),(50,[1]),(55.6,[0,1]),(56,[0,1,3]),(56.32,[0,1,3,4])]:
                video.set(cv2.CAP_PROP_POS_MSEC,seconds*1000)
                ok, frame = video.read()
                self.assertTrue(ok)
                cv2.imwrite(str(path),frame)
                screen = project(advisor,{'width':1920,'height':872,'text':'','lines':[]},path,{'controls':{'choice':'preview'}})
                self.assertEqual(screen['picked'],expected)
