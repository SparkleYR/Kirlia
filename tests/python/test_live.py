"""USB isolation, actual OCR regression, advice boundaries and stale-state tests."""
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import struct
import tempfile
from threading import Event
import time
import unittest
from unittest.mock import patch

from kirlia.advisor import LiveAdvisor
from kirlia.data import build_database
from kirlia.icons import sprite_id
from kirlia.live import AndroidCapture, LiveMonitor, GAME_PACKAGE

ROOT = Path(__file__).resolve().parents[2]
READY = (ROOT/'out/showdown/simulator/kirlia-runtime.json').is_file()


def ocr_lines(rows):
    return {'width': 1000, 'height': 500, 'text': ' '.join(text for text, _, _ in rows),
            'lines': [{'text': text, 'words': [{'text': text, 'x': x*1000, 'y': y*500, 'width': 80, 'height': 16}]} for text, x, y in rows]}


class TestUSBCapture(unittest.TestCase):
    def test_guarded_transport_requires_confirmation_after_screenshot(self):
        import gzip
        capture = AndroidCapture('adb', transport='guarded')
        capture.serial = 'ABC'
        raw = struct.pack('<IIII',100,100,1,0)+bytes([4,80,250,255])*10000
        frame = gzip.compress(raw)
        with patch('kirlia.live.run',side_effect=[frame+b'VERIFIED\n',frame+b'COVERED\n',frame,b'BACKGROUND\n']) as command:
            png,w,h = capture.capture()
            self.assertEqual((w,h),(100,100))
            self.assertTrue(png.startswith(b'\x89PNG'))
            script = command.call_args.args[0][-1]
            self.assertLess(script.index('elif focused'),script.index('screencap'))
            self.assertLess(script.index('screencap'),script.index('if focused; then echo VERIFIED'))
            for reason in ('covering','covering','foreground'):
                with self.assertRaisesRegex(ValueError,reason):
                    capture.capture()

    def test_compressed_capture_preserves_pixels_and_falls_back_on_missing_codec(self):
        import gzip
        from io import BytesIO
        from PIL import Image
        capture = AndroidCapture('adb',transport='gzip')
        capture.serial = 'ABC'
        raw = struct.pack('<IIII',100,100,1,0)+bytes([4,80,250,255])*10000
        resumed = f'topResumedActivity={GAME_PACKAGE}/Activity'.encode()
        focus = f'mCurrentFocus=Window{{abc u0 {GAME_PACKAGE}/Activity}}'.encode()
        for first in (gzip.compress(raw), b''):
            replies = [resumed,focus,first,focus]
            if not first:
                replies += [resumed,focus,raw,focus]
            with patch('kirlia.live.run',side_effect=replies):
                png,w,h = capture.capture()
                self.assertEqual((w,h),(100,100))
                self.assertEqual(Image.open(BytesIO(png)).getpixel((0,0)),(4,80,250))
        self.assertEqual(capture.transport,'raw')

    def test_selects_only_authorized_usb_device(self):
        with patch('kirlia.live.run', return_value=b'List of devices attached\nABC device model:Pixel\n192.168.1.4:5555 device model:Other\n'):
            self.assertEqual(AndroidCapture('adb').connect()['serial'], 'ABC')

    def test_unauthorized_device_explains_phone_prompt(self):
        with patch('kirlia.live.run', return_value=b'List of devices attached\nABC unauthorized\n'):
            with self.assertRaisesRegex(ValueError, 'authorization'):
                AndroidCapture('adb').connect()

    def test_other_apps_are_never_screen_captured(self):
        capture = AndroidCapture('adb'); capture.serial = 'ABC'
        with patch('kirlia.live.run', return_value=b'topResumedActivity=other.app/Activity') as command:
            with self.assertRaisesRegex(ValueError, 'foreground'):
                capture.capture()
            self.assertEqual(command.call_count, 1)
            self.assertNotIn('screencap', command.call_args.args[0])

    def test_png_capture_has_no_device_input_commands(self):
        capture = AndroidCapture('adb'); capture.serial = 'ABC'
        png = b'\x89PNG\r\n\x1a\n'+b'\x00'*8+struct.pack('>II', 2800, 1272)
        focus = f'mCurrentFocus=Window{{abc u0 {GAME_PACKAGE}/Activity}}'.encode()
        with patch('kirlia.live.run', side_effect=[f'topResumedActivity={GAME_PACKAGE}/Activity'.encode(), focus, png, focus]) as command:
            self.assertEqual(capture.capture(), (png, 2800, 1272))
            self.assertEqual(command.call_args_list[2].args[0][-3:], ['exec-out', 'screencap', '-p'])

    def test_notification_shade_is_not_captured_over_resumed_game(self):
        capture = AndroidCapture('adb'); capture.serial = 'ABC'
        activity = f'topResumedActivity={GAME_PACKAGE}/Activity'.encode()
        with patch('kirlia.live.run', side_effect=[activity, b'mCurrentFocus=Window{abc u0 NotificationShade}']) as command:
            with self.assertRaisesRegex(ValueError, 'covering'):
                capture.capture()
            self.assertFalse(any('screencap' in call.args[0] for call in command.call_args_list))

    def test_raw_rgba_transport_preserves_pixels_and_checks_focus_twice(self):
        try:
            from PIL import Image
        except ImportError:self.skipTest('Live Pillow extra is unavailable')
        from io import BytesIO
        capture=AndroidCapture('adb',transport='raw');capture.serial='ABC'
        raw=struct.pack('<IIII',100,100,1,0)+bytes([240,20,50,255])*10000
        focus=f'mCurrentFocus=Window{{abc u0 {GAME_PACKAGE}/Activity}}'.encode()
        with patch('kirlia.live.run',side_effect=[f'topResumedActivity={GAME_PACKAGE}/Activity'.encode(),focus,raw,focus]) as command:
            png,width,height=capture.capture()
            self.assertEqual((width,height),(100,100))
            self.assertEqual(Image.open(BytesIO(png)).getpixel((50,50)),(240,20,50))
            self.assertEqual(command.call_args_list[2].args[0][-2:],['exec-out','screencap'])
            self.assertEqual(command.call_count,4)

    def test_malformed_raw_payload_is_rejected_and_rgbx_ignores_alpha(self):
        try:import PIL
        except ImportError:self.skipTest('Live Pillow extra is unavailable')
        from PIL import Image
        from io import BytesIO
        raw=struct.pack('<III',100,100,2)+bytes([10,80,200,0])*10000
        self.assertEqual(Image.open(BytesIO(AndroidCapture.raw_png(raw))).getpixel((1,1)),(10,80,200))
        with self.assertRaisesRegex(ValueError,'size mismatch'):AndroidCapture.raw_png(raw[:-1])

    def test_frame_is_discarded_if_focus_changes_during_capture(self):
        capture = AndroidCapture('adb'); capture.serial = 'ABC'
        activity = f'topResumedActivity={GAME_PACKAGE}/Activity'.encode()
        focus = f'mCurrentFocus=Window{{abc u0 {GAME_PACKAGE}/Activity}}'.encode()
        with patch('kirlia.live.run', side_effect=[activity, focus, b'private frame', b'mCurrentFocus=null']):
            with self.assertRaisesRegex(ValueError, 'covering'):
                capture.capture()

    def test_capture_failure_removes_previous_advice_and_frame(self):
        class Capture:
            def connect(self, serial): return {'serial': 'test'}
            def capture(self): raise ValueError('Phone disconnected')
        (ROOT/'out').mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ROOT/'out') as directory:
            monitor = LiveMonitor(directory=directory, capture=Capture())
            monitor.latest.update(observation={'suggestions': ['stale']}, ocr={'text': 'stale'})
            monitor.png = b'old'
            try:
                monitor.start()
                deadline = time.monotonic()+2
                while monitor.snapshot()['status'] == 'reading' and time.monotonic() < deadline:
                    time.sleep(.01)
                result = monitor.snapshot()
                self.assertEqual(result['status'], 'paused')
                self.assertNotIn('observation', result)
                self.assertIsNone(monitor.frame())
            finally:
                monitor.close()

    def test_sprite_form_ids_are_not_collapsed_to_base_species(self):
        self.assertEqual(sprite_id('scharizard-omega_y-s.png'), 'charizardmegay')
        self.assertEqual(sprite_id('sgarchomp-omega_z.png'), 'garchompmegaz')
        self.assertEqual(sprite_id('szoroark-ohisui.png'), 'zoroarkhisui')
        self.assertEqual(sprite_id('srotom-owash-s.png'), 'rotomwash')
        self.assertEqual(sprite_id('stauros-opaldea_blaze.png'), 'taurospaldeablaze')
        self.assertEqual(sprite_id('statsugiri-ocurly_mega.png'), 'tatsugiricurlymega')

    def test_overlay_withholds_stale_or_disconnected_suggestions(self):
        try:
            from kirlia.overlay import display_model
        except ImportError:
            self.skipTest('Tkinter is not installed')
        now = datetime.now(timezone.utc)
        state = {'status': 'live', 'captured_at': now.isoformat(), 'observation': {'suggestions': ['current']}}
        self.assertEqual(display_model(state, now)['suggestions'], ['current'])
        self.assertEqual(display_model(state, now+timedelta(seconds=9))['suggestions'], [])
        state['status'] = 'paused'
        self.assertEqual(display_model(state, now)['suggestions'], [])


@unittest.skipUnless(READY, 'Run tools/setup_simulator.py')
class TestVisibleAdvice(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory(dir=ROOT/'out')
        cls.database = ROOT/'out/champions.db'
        if not cls.database.is_file():
            cls.database = Path(cls.directory.name)/'champions.db'
            build_database(cls.database)

    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()

    def setUp(self):
        self.advisor = LiveAdvisor(self.database)

    def test_recorded_phone_move_menu_and_italic_nameplate(self):
        ocr = json.loads((ROOT/'tests/fixtures/champions-move-ocr.json').read_text(encoding='utf-8'))
        view = self.advisor.observe(ocr)
        self.assertEqual(view['phase'], 'move_selection')
        self.assertIn('corviknight', [row['species'] for row in view['active']['own']])
        self.assertIn('victreebel', [row['species'] for row in view['active']['opponent']])
        self.assertIn('bodypress', view['visible_moves'])
        self.assertIn('roost', view['visible_moves'])
        self.assertEqual(view['suggestions'], [])  # No engine was supplied to this observation-only test.
        self.assertTrue(any('simulator analysis' in row['text'] for row in view['warnings']))

    def test_slot_hp_is_not_assigned_to_its_partner(self):
        view = self.advisor.observe(ocr_lines([
            ('Communicating', .4, .5), ('K/eavor', .118, .90), ('Primarina', .284, .90),
            ('104/147', .16, .97), ('187/187', .328, .97), ('Victreebe/', .65, .05), ('Haw/ucha', .817, .05),
            ('14%', .715, .125), ('4%', .882, .125)]))
        self.assertEqual([row['health'] for row in view['active']['own']], ['104/147', '187/187'])
        self.assertEqual([row['health'] for row in view['active']['opponent']], ['14%', '4%'])

    def test_mirror_match_keeps_opponent_hidden_set_separate(self):
        self.advisor.configure({'own_team': [{'species': 'Scizor', 'moves': ['Bullet Punch'], 'item': 'Scizorite'}], 'opponent_team': ['Scizor']})
        self.assertEqual(self.advisor.describe('scizor')['moves'], ['Bullet Punch'])
        self.assertEqual(self.advisor.describe('scizor', 'opponent')['moves'], [])
        self.assertIsNone(self.advisor.describe('scizor', 'opponent')['item'])

    def test_invalid_correction_is_atomic_across_both_teams(self):
        self.advisor.configure({'own_team': ['Kleavor']})
        with self.assertRaises(ValueError):
            self.advisor.configure({'own_team': ['Primarina'], 'opponent_team': ['imaginary-mon']})
        self.assertEqual(self.advisor.own_team, ['kleavor'])

    def test_preview_shortlist_requires_six_readable_pokemon_per_side(self):
        self.advisor.configure({'own_team': ['Kleavor']})
        result = self.advisor.observe(ocr_lines([('Select 4 Pokemon to send into battle.', .4, .25)]))
        self.assertEqual(result['suggestions'], [])
        self.assertTrue(result['warnings'])

    def test_recorded_preview_reads_own_six_and_waits_for_confirmed_icons(self):
        ocr = json.loads((ROOT/'tests/fixtures/champions-preview-ocr.json').read_text(encoding='utf-8'))
        view = self.advisor.observe(ocr)
        self.assertEqual(view['phase'], 'preview')
        self.assertEqual([row['species'] for row in view['own_team']], ['kleavor', 'scizor', 'corviknight', 'meowscarada', 'dragonite', 'primarina'])
        self.assertEqual(view['opponent_team'], [])
        self.advisor.configure({'opponent_team': ['Lucario', 'Venusaur', 'Charizard', 'Gyarados', 'Raichu', 'Sylveon']})
        view = self.advisor.observe(ocr)
        self.assertTrue(view['suggestions'])
        self.assertIn('leads:', view['suggestions'][0]['title'])
        self.assertIn('unconfirmed', view['suggestions'][0]['why'])

    def test_new_match_does_not_reuse_revealed_enemy_moves(self):
        self.advisor.note('manectric', side='opponent', moves=['thunderbolt'])
        self.advisor.match_has_begun = True
        self.advisor.phase = 'outside_match'
        ocr = json.loads((ROOT/'tests/fixtures/champions-preview-ocr.json').read_text(encoding='utf-8'))
        self.advisor.observe(ocr)
        self.assertEqual(self.advisor.known['opponent'], {})

    def test_target_selection_retains_only_recent_hud_context(self):
        battle = ocr_lines([('Communicating', .4, .5), ('Kleavor', .118, .9), ('Primarina', .284, .9),
                            ('Victreebel', .65, .05), ('Hawlucha', .817, .05)])
        self.advisor.observe(battle)
        target = ocr_lines([('Battle Info', .7, .2), ('Super effective', .2, .3), ('Kleavor', .3, .5),
                           ('Hawlucha', .7, .4), ('Stone Axe', .4, .2)])
        view = self.advisor.observe(target)
        self.assertEqual(view['phase'], 'target_selection')
        self.assertEqual(len(view['active']['opponent']), 2)
        self.advisor.last_active_at -= 20
        view = self.advisor.observe(target)
        self.assertEqual(view['active']['opponent'], [])
        self.assertEqual(view['suggestions'], [])

    def test_ranked_preview_reorders_split_prompt_by_position(self):
        rows = [('Double Battle', .51, .03), ('to send intoGattl', .39, .25),
                ('Select Pokémo', .39, .21), ('Show Summary', .62, .93)]
        self.assertEqual(self.advisor.observe(ocr_lines(rows))['phase'], 'preview')

    def test_target_menu_uses_current_card_instead_of_previous_selector(self):
        self.advisor.configure({'own_team': ['Primarina', 'Dragonite'], 'opponent_team': ['Sneasler']})
        self.advisor.last_selecting = 'dragonite'
        self.advisor.last_active_at = time.monotonic()
        self.advisor.last_active = {'own': [dict(species='primarina', x=.1), dict(species='dragonite', x=.28)],
                                    'opponent': [dict(species='sneasler', x=.8)]}
        view = self.advisor.observe(ocr_lines([('Battle Info', .48, .93), ('Super effective', .34, .23),
            ('Sneasler', .59, .31), ('Hyper Voice', .36, .49), ('Primarina', .38, .62), ('Dragonite', .59, .62)]))
        self.assertEqual(view['selecting'], 'primarina')
        self.assertEqual(view['visible_moves'], ['hypervoice'])

    def test_ranked_timeout_marks_an_unknown_submission(self):
        view = self.advisor.observe(ocr_lines([('The server did not receive your input,', .37, .08),
             ('so a move was automatically chosen for you.', .37, .12)]))
        self.assertTrue(view['controls']['server_selected_move'])
        self.assertIsNone(view['controls']['choice'])

    def test_intimidate_message_tracks_both_foes(self):
        self.advisor.observe_events(ocr_lines([("The opposing Sneasler and the opposing Garchomp's Attack fell!", .23, .76)]))
        for mon in ['sneasler', 'garchomp']:
            self.assertEqual(self.advisor.ledger.mon('opponent', mon)['boosts'], {'atk': -1})

    def test_blank_animation_does_not_claim_match_has_ended(self):
        self.advisor.match_has_begun = True
        view = self.advisor.observe(ocr_lines([]))
        self.assertEqual(view['phase'], 'battle_animation')
        self.assertEqual(view['suggestions'], [])

    def test_typing_immunities_and_fourfold_weakness(self):
        self.assertEqual(self.advisor.effectiveness('Dragon', self.advisor.data['species']['primarina']), 0)
        self.assertEqual(self.advisor.effectiveness('Fire', self.advisor.data['species']['scizor']), 4)

    def test_observed_opponent_moves_generate_revealed_threats(self):
        self.advisor.note('manectric', side='opponent', moves=['thunderbolt'])
        result = {'warnings': []}
        self.advisor.threats(result, ['corviknight'], ['manectric'])
        self.assertTrue(any('Revealed Manectric Thunderbolt' in row['text'] for row in result['warnings']))
        self.assertFalse(any('confirmed' == row['text'] for row in result['warnings']))


if __name__ == '__main__':
    unittest.main()
