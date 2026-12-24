"""Android practice mode starts OCR on any Doubles battle while keeping phone input disabled."""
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

    def test_all_doubles_modes_and_noisy_headers_start_immediately(self):
        for header,x in [('Private Battle Double Battle',.45),
                         ('Ranked Battle Double Battle',.45),
                         ('Ran Battle Double Battle',.45),
                         ('Casual Battle Double Battle',.45),
                         ('Online Competition Double Battle',.45),
                         ('Private Battle Double Battle',.18),
                         ('',.45)]:
            self.a.reset()
            result=self.a.observe_manual(picker(1,header,x))
            self.assertEqual(result['practice_context'],PRIVATE)
            self.assertTrue(result['suggestions'])
            self.assertTrue(self.a.ledger.practice_guards)
        self.a.reset()
        mid_battle=self.a.observe_manual(fight())
        self.assertEqual(mid_battle['practice_context'],PRIVATE)
        self.assertTrue(mid_battle['suggestions'])
        self.a.reset()
        wide=self.a.observe_manual(dict(fight(),width=1600,height=900))
        self.assertEqual(wide['practice_context'],PRIVATE)
        self.assertTrue(wide['suggestions'])

    def test_observe_stream_and_events_not_blocked(self):
        with patch.object(MDAdvisor,'observe',return_value=dict(phase='battle',suggestions=['ok'])) as obs, \
             patch.object(MDAdvisor,'observe_stream',return_value=dict(phase='preview',suggestions=['ok'])) as stream, \
             patch.object(MDAdvisor,'observe_events',return_value=True) as ev, \
             patch.object(MDAdvisor,'observe_manual_events',return_value=True) as mev:
            self.assertEqual(self.a.observe(picker(1))['practice_context'],PRIVATE)
            self.assertEqual(self.a.observe_stream(picker(2))['practice_context'],PRIVATE)
            self.assertTrue(self.a.observe_events(fight()))
            self.assertTrue(self.a.observe_manual_events(fight()))
            obs.assert_called_once()
            stream.assert_called_once()
            ev.assert_called_once()
            mev.assert_called_once()

    def test_singles_and_non_match_screens_clear_practice_scope(self):
        for phase in ('outside_match','collection','shop','item_inventory','result'):
            self.a.practice_context=PRIVATE
            self.a.ledger.practice_guards=True
            payload=dict(phase=phase,suggestions=[],**({'outcome':'win'} if phase=='result' else {}))
            with patch.object(MDAdvisor,'observe_manual',return_value=payload):
                out=self.a.observe_manual(fight())
            self.assertEqual(out['phase'],phase)
            self.assertIsNone(out['practice_context'])
            self.assertIsNone(self.a.practice_context)
            self.assertFalse(self.a.ledger.practice_guards)
            if phase=='result':
                self.assertEqual(out['outcome'],'win')
        self.a.singles=True
        out=self.a.observe_manual(picker(1,'Private Battle Single Battle'))
        self.assertIsNone(out['practice_context'])
        self.assertIsNone(self.a.practice_context)
        self.assertFalse(self.a.ledger.practice_guards)

    def test_capture_continuity_gap_does_not_lock_out_battle(self):
        self.assertEqual(self.a.observe_manual(fight(1,(1,0,0)))['practice_context'],PRIVATE)
        self.assertEqual(self.a.observe_manual(fight(2,(1,1,0)))['practice_context'],PRIVATE)
        self.assertEqual(self.a.observe_manual(dict(fight(3),capture=None,guard_epoch=None))['practice_context'],PRIVATE)

    def test_revoke_cancels_pending_search_and_allows_immediate_resume(self):
        self.a.observe_manual(fight())
        future=Mock()
        self.a.pending_search=('old',future)
        self.a.decision_plan=('old',)
        self.a.revoke()
        self.assertIsNone(self.a.decision_plan)
        self.assertIsNone(self.a.pending_search)
        self.assertIsNone(self.a.practice_context)
        future.cancel.assert_called_once()
        resumed=self.a.observe_manual(fight(6))
        self.assertEqual(resumed['practice_context'],PRIVATE)
        self.assertTrue(resumed['suggestions'])

    def test_battle_advice_sets_practice_scope_before_dispatch(self):
        seen={}
        def check(advisor,result):
            seen['context']=advisor.practice_context
            seen['guards']=advisor.ledger.practice_guards
        with patch.object(MDAdvisor,'battle_advice',autospec=True,side_effect=check):
            self.a.battle_advice({'phase':'battle'})
        self.assertEqual(seen,{'context':PRIVATE,'guards':True})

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
        with patch('kirlia.server.serve') as run:
            main(['serve','--connect','--practice-review','broader'])
            self.assertNotIn('phone_practice',run.call_args.kwargs)
            self.assertEqual(run.call_args.kwargs['practice_review'],'broader')
        for argv in (['serve','--legacy-mc','--phone-practice'],['serve','--legacy-mc','--practice-review','broader']):
            with self.assertRaises(SystemExit), redirect_stderr(StringIO()):
                main(argv)

    def test_default_md_service_uses_unified_pipeline_and_keeps_learning(self):
        with TemporaryDirectory() as temp:
            service=LiveService(Path(temp)/'md.db',temp,md_models=MODELS,practice_review='survival')
            self.addCleanup(service.close)
            self.assertIsInstance(service.advisor,PhonePracticeAdvisor)
            self.assertTrue(service.advisor.live_md)
            self.assertTrue(service.advisor.ledger.practice_guards)
            self.assertEqual(service.advisor.practice_review,'survival')
            self.assertIsNotNone(service.advisor.learning)
            self.assertEqual(service.advisor.learning.path,Path(temp)/'md-observations.json')
            server,_=create_server(0,service)
            thread=Thread(target=server.serve_forever,daemon=True)
            thread.start()
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)
            url='http://127.0.0.1:'+str(server.server_address[1])
            with urlopen(url+'/api/live/model',timeout=5) as r:
                policy=json.load(r)['live_policy']
            self.assertEqual(policy['mode'],'md-live')
            self.assertEqual(policy['review'],'survival')
            self.assertEqual(policy['max_personal_guards'],1)
            self.assertFalse(policy['verified'])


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
                    view=({1:picker(1),2:fight(),
                           3:screen([('You won!',.45,.7)]),
                           4:picker(4,'Casual Battle Double Battle'),
                           5:picker(5,'Ranked Battle Double Battle')})[n]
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
            view=decision(1,'preview')
            self.assertEqual(view['observation']['practice_context'],PRIVATE)
            self.assertTrue(view['manual_recording'])
            self.assertTrue(model()['verified'])
            with self.assertRaises(HTTPError) as denied:
                post('/api/autoplay/start')
            self.assertEqual(denied.exception.code,400)
            self.assertIsNone(service.autoplay)
            decision(2,'battle')
            self.assertFalse(decision(3,'result')['manual_recording'])
            self.assertFalse(model()['verified'])
            casual=decision(4,'preview')
            self.assertEqual(casual['observation']['practice_context'],PRIVATE)
            self.assertTrue(casual['manual_recording'])
            self.assertTrue(model()['verified'])
            recordings=list((Path(temp)/'recordings').glob('manual-*/session.json'))
            self.assertEqual(len(recordings),1)
            archive=json.loads(recordings[0].read_bytes())
            self.assertEqual((archive['state'],archive['format'],archive['outcome']),
                             ('completed_manual','Private Doubles','win'))
            self.assertFalse(post('/api/live/disconnect')['connected'])
