"""Mode-independent observation and decision references on the manual dashboard."""
import hashlib
import gzip
import json
import unittest
from concurrent.futures import Future
from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.error import HTTPError
from urllib.request import urlopen

from kirlia.advisor import LiveAdvisor
from kirlia.live import LiveMonitor
from kirlia.md_live import MDAdvisor
from kirlia.server import LiveService, create_server, practice_sheet
from kirlia.autoplay import MATCH_FOLDER
from kirlia.match_recording import Journal, result_outcome

ROOT=Path(__file__).resolve().parents[2]


def screen(rows):
    return dict(width=2200,height=1000,text=' '.join(r[0] for r in rows),lines=[
        dict(text=t,words=[dict(text=t,x=2200*x,y=1000*y,width=100,height=28)]) for t,x,y in rows])


class Manual(unittest.TestCase):
    def test_completed_trace_has_per_match_counts_and_explicit_outcome(self):
        self.assertEqual(result_outcome({'text':'Win 10 battles! You defeated Ariamas!'}),'win')
        self.assertEqual(result_outcome({'text':'Ranked Battles VP Earned'}),'review_required')
        with TemporaryDirectory() as directory:
            journal=Journal.manual(Path(directory))
            journal.add('match_start')
            for i in range(1001):
                journal.add('frame',captured_at=f'2026-12-21T08:{i//60:02}:{i%60:02}+00:00')
            journal.add('engine_observation')
            journal.add('result_screen',ocr={'text':'Use supereffective moves 20 times! You lost to '})
            journal.add('match_end',status='completed_manual',telemetry={'captured':5000})
            with gzip.open(journal.close(),'rt',encoding='utf8') as stream:
                rows=list(map(json.loads,stream))
            self.assertEqual(rows[-2]['outcome'],'loss')
            self.assertEqual(rows[-1]['outcome'],'loss')
            counts=rows[-1]['telemetry']
            self.assertEqual(counts['records'],len(rows))
            self.assertEqual((counts['captured'],counts['analyses'],counts['capture_hz']),(1001,1,1.0))
            self.assertEqual(rows[-1]['connection_telemetry']['captured'],5000)

    def test_download_latest_completed_recording_after_reconnect(self):
        with TemporaryDirectory() as directory, ExitStack() as recordings:
            root = Path(directory)
            def archive(name, state, finalize=True, compress=True):
                journal = Journal(root / name)
                recordings.callback(journal.close)
                journal.add('match_end', status=state)
                if finalize:
                    trace = journal.close() if compress else journal.log_path
                    if not compress:
                        journal.log.close()
                    journal.write('session.json', dict(session=name, state=state, trace=trace.name))

            service = LiveService.__new__(LiveService)
            service.monitor = LiveMonitor(directory=root / 'dashboard')
            service.monitor.manual_archive_root = root
            server, _ = create_server(0, service)
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            endpoint = f'http://127.0.0.1:{server.server_port}/api/live/log/latest'
            try:
                with self.assertRaises(HTTPError) as failure:
                    urlopen(endpoint, timeout=5)
                with failure.exception as response:
                    self.assertEqual(response.code, 404)
                archive('md-ranked-20261221T080001Z-000001', 'completed')
                older = 'manual-20261221T080002Z-000002'
                archive(older, 'completed_manual')
                archive('md-ranked-20261221T080004Z-000004', 'left_match')
                archive('manual-20261221T080005Z-000005', 'recording', finalize=False)
                with urlopen(endpoint, timeout=5) as response:
                    self.assertEqual(response.headers['Content-Disposition'], f'attachment; filename="{older}.jsonl.gz"')
                    self.assertEqual(json.loads(gzip.decompress(response.read()))['status'], 'completed_manual')
                latest = 'md-ranked-20261221T080003Z-000003'
                archive(latest, 'completed', compress=False)
                with urlopen(endpoint, timeout=5) as response:
                    self.assertEqual(response.headers['Content-Disposition'], f'attachment; filename="{latest}.jsonl"')
                    self.assertEqual(json.loads(response.read())['status'], 'completed')
            finally:
                server.shutdown()
                server.server_close()
                thread.join(timeout=3)

    def test_lock_in_every_mode_and_close_at_result(self):
        with TemporaryDirectory() as directory:
            m=LiveMonitor(directory=directory)
            m.manual_archive_root=Path(directory)
            packet=dict(png=b'frame',digest=hashlib.sha256(b'frame').hexdigest(),captured_at='test')
            def see(phase,kind,**fields):
                m.record_observation(packet,{},dict(phase=phase,ranked_controls=dict(kind=kind),**fields))
                return m.snapshot().get('manual_match')
            for i,mode in enumerate(['Casual Doubles','Private Singles','Competition','Manual','Ranked Doubles'],1):
                roster=[dict(species='salamence')]
                a=see('preview','wrong_format',preview_mode=mode,own_team=roster)
                self.assertEqual(a['id'],i)
                self.assertEqual(a['mode'],mode)
                self.assertTrue(m.latest['manual_recording'])
                self.assertTrue(MATCH_FOLDER.fullmatch(m.latest['manual_session']))
                self.assertEqual(see('preview','unsupported_layout')['id'],i)
                for phase in ('battle_animation','move_selection','outside_match','target_selection','switch_selection'):
                    b=see(phase,'wrong_format')
                    self.assertEqual(b['id'],i)
                    self.assertEqual(b['own_team'],roster)
                self.assertIsNone(see('result','wrong_format'))
                self.assertFalse(m.latest['manual_recording'])
                meta=json.loads((Path(directory)/m.latest['manual_session']/'session.json').read_bytes())
                self.assertEqual(meta['format'],mode)
                self.assertEqual(meta['state'],'completed_manual')

    def test_lock_without_archive_and_missed_result(self):
        m=LiveMonitor()
        def see(phase):
            m.record_observation({'captured_at':'t'}, {}, {'phase':phase})
        see('preview')
        see('move_selection')
        m.latest['status']='paused'
        self.assertEqual(m.snapshot()['manual_match']['id'],1)
        self.assertNotIn('observation',m.snapshot())
        see('preview')
        self.assertEqual(m.snapshot()['manual_match']['id'],2)
        m.record_observation({}, {}, {'ranked_controls':{'kind':'ranked_lobby'}})
        self.assertNotIn('manual_match',m.snapshot())

    def test_practice_sheet(self):
        sheet=practice_sheet()
        self.assertEqual(len(sheet['sets']),6)
        for row in sheet['sets']:
            self.assertEqual(len(row['moves']),4)
            self.assertEqual(sum(row['points']),66)
            self.assertTrue(all(0<=n<=32 for n in row['points']))
            self.assertEqual(len(row['stats']),6)
        self.assertEqual(sheet['sets'][0]['mega']['stats'][-1],189)
        self.assertEqual(sheet['sets'][-1]['name'],'Sneasler')


@unittest.skipUnless((ROOT/'out/champions-md.db').is_file(),'local Champions catalog')
class Menus(unittest.TestCase):
    def setUp(self):
        self.a=MDAdvisor.__new__(MDAdvisor)
        LiveAdvisor.__init__(self.a,ROOT/'out/champions-md.db')
        self.a.preview_advice=lambda view:None
        self.a.search_worker=None
        self.a.pending_search=None

    def test_headerless_picker_and_single_battle(self):
        names=['Salamence','Incineroar','Rillaboom','Heatran','Primarina','Sneasler']
        rows=[(name,.19,.162+i*.1165) for i,name in enumerate(names)]
        self.assertNotEqual(self.a.observe_stream(screen(rows+[('Auto Team Build',.2,.88)]))['phase'],'preview')
        v=self.a.observe_stream(screen(rows+[('Show Summary',.7,.94)]))
        self.assertEqual(v['phase'],'preview')
        self.assertEqual(len(v['own_team']),6)
        self.a.reset()
        v=self.a.observe_stream(screen([('Private Battle Single Battle',.41,.03),('Select 3 for battle',.42,.24)]))
        self.assertEqual(v['preview_mode'],'Private Singles')
        self.assertEqual(v['phase'],'preview')
        self.assertFalse(v['suggestions'])
        self.assertEqual(v['ranked_controls']['kind'],'wrong_format')

    def test_same_turn_reference_is_display_only(self):
        a=self.a
        a.ledger.turn=2
        plan=dict(suggestions=[dict(plan_kind='joint',title='first')],opponent_options=[dict(name='Heatran')])
        a.remember_plan(plan,a.position_key())
        for phase in ['battle_animation','move_selection','target_selection','battle']:
            view=dict(phase=phase,controls=dict(choice=phase),suggestions=[],ranked_controls=dict(kind='wrong_format'))
            a.menu_reference(view)
            self.assertEqual(view['decision_reference'][0]['title'],'first')
            self.assertEqual(view['reference_context']['opponent_options'][0]['name'],'Heatran')
            self.assertEqual(view['suggestions'],[])
        a.ledger.turn=3
        view=dict(phase='move_selection')
        a.menu_reference(view)
        self.assertNotIn('decision_reference',view)
        self.assertIsNone(a.decision_plan)
        a.remember_plan(plan,a.position_key())
        a.observe_events(screen([('The opposing Heatran used Protect!',.22,.72)]))
        self.assertIsNone(a.decision_plan)

    def test_fight_blank_move_and_target_stream(self):
        a=self.a
        def advise(v):
            if v['phase']=='battle':
                v['suggestions']=[dict(plan_kind='joint',title='Lead plan')]
        a.battle_advice=advise
        first=a.observe_stream(screen([('Fight',.91,.64),('Turn 2',.4,.22)]))
        self.assertTrue(first['suggestions'])
        gap=a.observe_stream(screen([]))
        self.assertTrue(gap['decision_reference'])
        move=a.observe_stream(screen([('Move Info',.7,.7),('Protect',.8,.61),('Tailwind',.8,.72)]))
        self.assertEqual(move['phase'],'move_selection')
        self.assertFalse(move['suggestions'])
        self.assertTrue(move['decision_reference'])
        target=a.observe_stream(screen([('Close',.68,.91),('Battle Info',.51,.91),('Effective',.42,.4)]))
        self.assertEqual(target['phase'],'target_selection')
        self.assertTrue(target['decision_reference'])
        a.observe_stream(screen([('The opposing Heatran used Protect!',.2,.72)]))
        self.assertIsNone(a.decision_plan)

    def test_late_search_enters_reference_only_for_matching_board(self):
        a=self.a
        a.search_worker=True
        a.threats=lambda *args:None
        a.pending_position=a.position_key()
        future=Future()
        future.set_result(dict(suggestions=[dict(plan_kind='joint',title='ready')]))
        a.pending_search=('old signature',future)
        view=dict(phase='move_selection',controls=dict(choice='move_selection'),selecting=None,
                  active=dict(own=[],opponent=[]),suggestions=[])
        a.battle_advice(view)
        a.menu_reference(view)
        self.assertEqual(view['decision_reference'][0]['title'],'ready')
        a.reset()
        a.battle_advice(view)
        self.assertIsNone(a.decision_plan)
