"""The phone-practice launch flag is not proof of the match on screen."""
from contextlib import redirect_stderr
from io import BytesIO, StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import RLock, Thread
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest import TestCase, skipUnless
from unittest.mock import Mock, patch
import json
import time

from kirlia.cli import main
from kirlia.live_planner import LivePlanner
from kirlia.md_live import MDAdvisor
from kirlia.phone_practice import PhonePracticeAdvisor, PRIVATE
from kirlia.server import LiveService, create_server
from test_manual_session import screen

ROOT=Path(__file__).resolve().parents[2]
MODELS=ROOT/'models/md-live'

def picker(n,mode='Private Battle Double Battle',x=.45,epoch=(1,0,0)):
    rows=[(mode,x,.035),('Select 4 for battle',.42,.24),('Show Summary',.7,.94)]
    return dict(screen(rows),capture=(n,'frame'+str(n)),guard_epoch=epoch)

def fight(n=4,epoch=(1,0,0)):
    return dict(screen([('Fight',.91,.65),('View Log',.15,.34),('Battle Info',.58,.94)]),
                capture=(n,'fight'+str(n)),guard_epoch=epoch)

class PrivateScope(TestCase):
    def setUp(self):
        self.a=PhonePracticeAdvisor.__new__(PhonePracticeAdvisor)
        self.a.lock=RLock()
        self.a.profile=None
        self.a.reset()
        mock_advice=patch.object(MDAdvisor,'observe_manual',
            side_effect=lambda o,i:dict(phase='preview' if 'Select 4' in o['text'] else 'battle',suggestions=['test']))
        self.advice=mock_advice.start()
        self.addCleanup(mock_advice.stop)

    def unlock(self):
        self.assertFalse(self.a.observe_manual(picker(1))['suggestions'])
        self.assertEqual(self.a.observe_manual(picker(2))['practice_context'],PRIVATE)

    def test_detached_images_and_nonmanual_stream_never_unlock(self):
        for unused in range(2):
            self.assertFalse(self.a.observe(picker(1))['suggestions'])
            self.assertFalse(self.a.observe_stream(picker(2))['suggestions'])
        self.assertFalse(self.a.observe_events(fight()))
        self.assertIsNone(self.a.practice_context)

    def test_positive_header_and_two_captures_only(self):
        for header,x in [('Ranked Battle Double Battle',.45),('Casual Battle Double Battle',.45),
                         ('Private Battle Single Battle',.45),('Online Competition Double Battle',.45),
                         ('Private Battle Double Battle',.18),('Private Battle Double Battle Ranked Battle',.45),
                         ('Not Private Battle Double Battle',.45),('',.45)]:
            for n in (1,2):
                self.assertFalse(self.a.observe_manual(picker(n,header,x))['suggestions'])
        self.assertFalse(self.a.observe_manual(fight())['suggestions'])
        self.assertFalse(self.a.observe_manual(picker(1))['suggestions'])
        self.assertFalse(self.a.observe_manual(picker(1))['suggestions'])
        self.assertFalse(self.a.observe_manual(dict(picker(2),capture=(2,'frame1')))['suggestions'])
        self.advice.assert_not_called()
        self.assertEqual(self.a.observe_manual(picker(2))['practice_context'],PRIVATE)
        self.assertTrue(self.a.observe_manual(fight())['suggestions'])

    def test_declared_mode_and_transitions_cannot_retain_earlier_recommendation(self):
        for boundary in [picker(5,'Ranked Battle Double Battle'),picker(5,''),
                         dict(fight(5),text='Enter Competition'),dict(fight(5),text='You won!'),
                         fight(5,(1,1,0)),dict(fight(5),capture=None),dict(fight(5),width=1600)]:
            self.a.reset();self.unlock()
            self.a.observe_manual(fight())
            future=Mock()
            self.a.pending_search=('old',future)
            self.a.decision_plan=('old',)
            result=self.a.observe_manual(boundary)
            self.assertFalse(result['suggestions'])
            self.assertIsNone(self.a.decision_plan)
            self.assertIsNone(self.a.pending_search)
            future.cancel.assert_called_once()
            self.assertFalse(self.a.observe_manual(fight(6))['suggestions'])

    def test_picker_transition_and_capture_discontinuity(self):
        self.unlock()
        transitional=dict(fight(3),text='Preparing for battle')
        self.assertFalse(self.a.observe_manual(transitional)['suggestions'])
        self.assertTrue(self.a.observe_manual(fight())['suggestions'])
        self.assertTrue(self.a.observe_manual_events(fight(5,(1,0,1))))
        self.assertFalse(self.a.observe_manual(fight(6,(1,0,1)))['suggestions'])
        self.a.reset()
        self.a.observe_manual(picker(1))
        self.assertFalse(self.a.observe_manual(picker(2,epoch=(2,0,0)))['suggestions'])

    def test_cropped_result_or_competition_immediately_blocks_then_finalizes_on_full_result(self):
        for signal in ('Tournament Battle','You won!'):
            self.a.reset();self.unlock()
            self.a.observe_manual(fight())
            event=dict(fight(5),text=signal)
            self.assertTrue(self.a.observe_manual_events(event))
            self.assertIsNone(self.a.practice_context)
            self.assertEqual(self.a.observe_manual(event)['phase'],'result' if signal=='You won!' else 'practice_waiting')
            self.assertFalse(self.a.observe_manual(fight(6))['suggestions'])

    def test_planner_request_ignores_ambient_review_without_proof(self):
        p=LivePlanner.__new__(LivePlanner)
        p.client=Mock(live_md=True)
        with patch.dict('os.environ',{'KIRLIA_LIVE_REVIEW':'broader'}):
            for joint in (True,False):
                p.evaluate_position([],{},joint)
                sent=p.client.request.call_args.kwargs
                self.assertNotIn('practice_context',sent);self.assertNotIn('review',sent)
                p.evaluate_position([],{},joint,practice_context=PRIVATE,review='survival')
                sent=p.client.request.call_args.kwargs
                self.assertEqual(sent['practice_context'],PRIVATE)
                self.assertEqual(sent.get('review'),'survival' if joint else None)

    def test_cli_routes_private_mode_and_rejects_legacy(self):
        with patch('kirlia.server.serve') as run:
            main(['serve','--phone-practice','--connect','--practice-review','switch-entry'])
            self.assertTrue(run.call_args.kwargs['phone_practice'])
            self.assertTrue(run.call_args.kwargs['connect'])
            self.assertEqual(run.call_args.kwargs['practice_review'],'switch-entry')
        for argv in (['serve','--legacy-mc','--phone-practice'],['serve','--practice-review','broader']):
            with self.assertRaises(SystemExit), redirect_stderr(StringIO()):
                main(argv)


@skipUnless((ROOT/'out/engine/md-live/upstream/dist/sim/index.js').is_file(),'live M-D runtime')
class NativePracticeService(TestCase):
    def test_real_service_private_picker_and_input_disabled(self):
        with TemporaryDirectory() as temp:
            service=LiveService(Path(temp)/'md.db',temp,md_models=MODELS,phone_practice=True)
            self.addCleanup(service.close)
            server,_=create_server(0,service)
            thread=Thread(target=server.serve_forever,daemon=True)
            thread.start()
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)
            url='http://127.0.0.1:'+str(server.server_address[1])
            def get(path):
                with urlopen(url+path,timeout=5) as r:return json.load(r)
            def model():return get('/api/live/model')['live_policy']
            self.assertFalse(model()['verified'])
            self.assertFalse(model()['phone_input'])
            self.assertNotIn('autoplay',get('/api/live'))
            # Synthetic device + OCR only. The real capture queue, observer,
            # journal, HTTP dashboard, M-D runtime and service lifecycle run.
            from PIL import Image
            images={}
            for n in (1,2,3,4,5):
                stream=BytesIO()
                Image.new('RGB',(220,100),(n,0,0)).save(stream,'PNG')
                images[n]=stream.getvalue()
            class Device:
                active=1
                def connect(self,serial=None):return {'serial':'test-practice'}
                def capture(self):return images[self.active],220,100
            class OCR:
                def close(self):pass
                def recognize(self,path):
                    with Image.open(path) as img:n=img.getpixel((0,0))[0]
                    view=({1:picker(1),2:picker(2),3:fight(),
                           4:screen([('You won!',.45,.7)]),
                           5:picker(5,'Ranked Battle Double Battle')})[n]
                    # Only trusted monitor metadata, never fixture metadata,
                    # can attest a capture timestamp and continuity.
                    return {k:v for k,v in view.items() if k not in ('capture','guard_epoch')}
            device=Device()
            service.monitor.capture=device
            service.monitor.ocr=service.monitor.event_ocr=OCR()
            service.advisor.icons=None  # flat synthetic pixels do not encode any portraits
            def post(path):
                with urlopen(Request(url+path,data=b'{}',headers={'Content-Type':'application/json'}),timeout=10) as r:
                    return json.load(r)
            def decision(n,phase):
                device.active=n
                deadline=time.monotonic()+10
                last={}
                while time.monotonic()<deadline:
                    last=get('/api/live')
                    if last.get('observation',{}).get('phase')==phase:
                        return last
                    time.sleep(.025)
                self.fail(f"Expected {phase}; got {last.get('status')}, {last.get('last_recognition_error')}")
            post('/api/live/connect')
            self.assertFalse(decision(1,'practice_waiting')['observation']['suggestions'])
            view=decision(2,'preview')
            self.assertEqual(view['observation']['practice_context'],PRIVATE)
            self.assertTrue(view['manual_recording'])
            self.assertTrue(model()['verified'])
            with self.assertRaises(HTTPError) as denied:
                post('/api/autoplay/start')
            self.assertEqual(denied.exception.code,400)
            self.assertIsNone(service.autoplay)
            decision(3,'battle')
            self.assertFalse(decision(4,'result')['manual_recording'])
            self.assertFalse(decision(5,'practice_waiting')['observation']['suggestions'])
            self.assertFalse(model()['verified'])
            recordings=list((Path(temp)/'recordings').glob('manual-*/session.json'))
            self.assertEqual(len(recordings),1)
            archive=json.loads(recordings[0].read_bytes())
            self.assertEqual((archive['state'],archive['format'],archive['outcome']),
                             ('completed_manual','Private Doubles','win'))
            self.assertFalse(post('/api/live/disconnect')['connected'])
