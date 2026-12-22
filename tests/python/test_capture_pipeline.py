"""Short-message retention, independent sampling, bounded memory and pause races."""
from pathlib import Path
from threading import Event
import tempfile
import time
import unittest

from kirlia.live import LiveMonitor, AndroidCapture, GameFocusLost, CaptureTransportError

ROOT=Path(__file__).resolve().parents[2]


class Capture:
    def __init__(self, fail_after=None):self.count=0;self.fail_after=fail_after
    def connect(self, serial):return {'serial':'test'}
    def capture(self):
        self.count+=1
        if self.fail_after and self.count>self.fail_after:raise ValueError('Game lost focus')
        return str(self.count).encode(),1000,500


class OCR:
    def __init__(self,capture=None):
        self.capture=capture;self.sampled_during_analysis=0
        self.analysis_completed=Event()
    def recognize_events(self,frames,directory):
        return [{'text':'brief message' if frame['png']==b'4' else '', 'lines':[], 'width':1000,'height':500} for frame in frames]
    def recognize(self,path):
        before=self.capture.count if self.capture else 0
        time.sleep(.18)
        if self.capture:self.sampled_during_analysis=max(self.sampled_during_analysis,self.capture.count-before)
        self.analysis_completed.set()
        return {'text':'decision','width':1000,'height':500,'lines':[]}


class Observer:
    def __init__(self):self.messages=[]
    def observe_events(self,message):
        if message['text']:self.messages.append(message['text'])
        return bool(message['text'])
    def observe_stream(self,ocr,path):return {'phase':'battle','suggestions':['current'],'warnings':[]}


class TestCapturePipeline(unittest.TestCase):
    def test_ordered_usb_reads_archive_one_focus_gap_and_recovery(self):
        from concurrent.futures import Future
        from datetime import datetime, timezone
        from unittest.mock import Mock
        monitor=LiveMonitor(capture=Capture(),capture_interval=.02)
        monitor.metrics=dict(captured=0,max_backlog=0,dropped_frames=0)
        monitor.archive=Mock()
        def samples():
            # _samples yields completed futures in submission order. Use known
            # captures here to verify recovery separately from worker timing.
            for n in range(1,7):
                sample=Future()
                if n in (3,4,5):
                    sample.set_exception(GameFocusLost('covered'))
                else:
                    sample.set_result((str(n).encode(),1000,500))
                yield time.monotonic(), datetime.now(timezone.utc).isoformat(), sample
        monitor._samples=samples
        monitor._capture_loop()
        records=monitor.archive.add.call_args_list
        self.assertEqual([c.args[0] for c in records],['frame','frame','capture_gap','frame','capture_resumed'])
        self.assertEqual([c.args[0] for c in monitor.archive.frame.call_args_list],[b'1',b'2',b'6'])
        self.assertEqual([p['png'] for p in monitor.frames],[b'6'])
        self.assertNotIn('capture_issue',monitor.latest)

    def test_ordered_usb_reads_with_same_monotonic_tick(self):
        # Windows can complete queued captures on the same monotonic clock
        # tick. The entire existing focus-gap sequence must still be archived.
        from unittest.mock import patch
        with patch('kirlia.live.time.monotonic',return_value=100.0):
            self.test_ordered_usb_reads_archive_one_focus_gap_and_recovery()

    def capture_fixture(self, values, capture=None):
        from concurrent.futures import Future
        from unittest.mock import Mock
        monitor = LiveMonitor(capture=capture or Capture(), capture_interval=.02)
        monitor.metrics = dict(captured=0,max_backlog=0,dropped_frames=0)
        monitor.latest.update(connected=True,status='reading',observation={'suggestions':['old']},ocr={'text':'old'})
        monitor.png = b'old'
        monitor.archive = Mock()
        def samples():
            for i,value in enumerate(values):
                sample = Future()
                if isinstance(value, Exception):
                    sample.set_exception(value)
                else:
                    sample.set_result(value)
                yield 90.+i, '2026-01-01T00:00:00Z', sample
        monitor._samples = samples
        return monitor

    def assert_internal_failure(self, monitor, phase):
        state=monitor.snapshot()
        self.assertEqual(state['status'],'paused')
        self.assertEqual(state['capture_issue'],'internal')
        self.assertEqual(state['last_capture_error']['phase'],phase)
        self.assertEqual(state['telemetry']['capture_internal_errors'],1)
        self.assertNotIn('observation',state)
        self.assertNotIn('ocr',state)
        self.assertIsNone(monitor.frame())
        self.assertFalse(monitor.frames)
        self.assertEqual(monitor.buffer_bytes,0)
        self.assertTrue(monitor.stop_event.is_set())

    def test_typed_transport_failure_recovers_without_internal_error(self):
        from unittest.mock import patch
        monitor=self.capture_fixture([(b'1',1000,500),CaptureTransportError('USB timeout'),
                                      (b'2',1000,500)],AndroidCapture('adb'))
        with patch('kirlia.live.time.monotonic',side_effect=[100.,101.]):
            monitor._capture_loop()
        records=monitor.archive.add.call_args_list
        self.assertEqual([c.args[0] for c in records],['frame','capture_gap','frame','capture_resumed'])
        self.assertEqual(records[1].kwargs['issue'],'transport')
        self.assertNotIn('capture_issue',monitor.latest)
        self.assertNotIn('last_capture_error',monitor.latest)
        self.assertFalse(monitor.stop_event.is_set())
        self.assertEqual([p['png'] for p in monitor.frames],[b'2'])

    def test_unexpected_builtin_capture_exception_is_not_transport(self):
        for error in (RuntimeError('internal crash'), ValueError('broken encoder invariant')):
            with self.subTest(error=type(error).__name__):
                monitor=self.capture_fixture([error],AndroidCapture('adb'))
                with self.assertLogs('kirlia.live',level='ERROR'):
                    monitor._capture_loop()
                self.assert_internal_failure(monitor,'sample')
                self.assertEqual([c.args[0] for c in monitor.archive.add.call_args_list],['capture_internal_error'])
                self.assertEqual(monitor.latest['last_capture_error']['error_type'],type(error).__name__)

    def test_malformed_provider_return_is_a_processing_error_not_transport(self):
        monitor=self.capture_fixture([(b'only-two-values',1000)])
        with self.assertLogs('kirlia.live',level='ERROR'):
            monitor._capture_loop()
        self.assert_internal_failure(monitor,'processing')
        self.assertEqual([c.args[0] for c in monitor.archive.add.call_args_list],['capture_internal_error'])

    def test_fps_arithmetic_exception_is_not_transport(self):
        from unittest.mock import patch
        monitor=self.capture_fixture([(b'1',1000,500),(b'2',1000,500)])
        with (patch('kirlia.live.time.monotonic',side_effect=[100.,101.]),
              patch('kirlia.live.round',create=True,side_effect=ArithmeticError('rate calculation failed')),
              self.assertLogs('kirlia.live',level='ERROR')):
            monitor._capture_loop()
        self.assert_internal_failure(monitor,'fps')
        self.assertEqual([c.args[0] for c in monitor.archive.add.call_args_list],['frame','capture_internal_error'])

    def test_unexpected_archive_failure_is_not_transport_or_retried(self):
        monitor=self.capture_fixture([(b'1',1000,500)])
        archive=monitor.archive
        archive.add.side_effect=RuntimeError('broken archive schema')
        with self.assertLogs('kirlia.live',level='ERROR'):
            monitor._capture_loop()
        self.assert_internal_failure(monitor,'archive')
        self.assertEqual(monitor.latest['archive_error'],'broken archive schema')
        self.assertIsNone(monitor.archive)
        self.assertEqual([c.args[0] for c in archive.add.call_args_list],['frame'])

    def test_expected_archive_io_failure_remains_separate_from_capture_status(self):
        monitor=self.capture_fixture([(b'1',1000,500),(b'2',1000,500)])
        archive=monitor.archive
        archive.add.side_effect=OSError('disk full')
        monitor._capture_loop()
        self.assertEqual(monitor.latest['archive_error'],'disk full')
        self.assertNotIn('capture_issue',monitor.latest)
        self.assertFalse(monitor.stop_event.is_set())
        self.assertEqual(monitor.frame(),b'2')
        self.assertEqual([c.args[0] for c in archive.add.call_args_list],['frame'])

    def test_archive_io_error_while_journalling_real_gap_does_not_abort_recovery(self):
        monitor=self.capture_fixture([GameFocusLost('covered'),(b'2',1000,500)])
        archive=monitor.archive
        archive.add.side_effect=OSError('disk full')
        monitor._capture_loop()
        self.assertEqual(monitor.latest['archive_error'],'disk full')
        self.assertNotIn('capture_issue',monitor.latest)
        self.assertFalse(monitor.stop_event.is_set())
        self.assertEqual(monitor.frame(),b'2')
        self.assertEqual([c.args[0] for c in archive.add.call_args_list],['capture_gap'])

    def test_unexpected_sampler_failure_is_reported_and_not_a_gap(self):
        monitor=self.capture_fixture([])
        def samples():
            raise RuntimeError('sampler state failed')
            yield  # generator initialization
        monitor._samples=samples
        with self.assertLogs('kirlia.live',level='ERROR'):
            monitor._capture_loop()
        self.assert_internal_failure(monitor,'sampling')
        self.assertEqual([c.args[0] for c in monitor.archive.add.call_args_list],['capture_internal_error'])

    def test_android_command_and_malformed_png_are_typed_transport_failures(self):
        import subprocess
        from unittest.mock import patch
        from kirlia.live import run, GAME_PACKAGE
        for error in (OSError('USB command failed'), subprocess.TimeoutExpired('adb',15)):
            with patch('kirlia.live.subprocess.run',side_effect=error):
                with self.assertRaises(CaptureTransportError):
                    run(['adb'])
        capture=AndroidCapture('adb')
        capture.serial='test'
        activity=f'topResumedActivity={GAME_PACKAGE}/Activity'.encode()
        focus=f'mCurrentFocus=Window{{abc u0 {GAME_PACKAGE}/Activity}}'.encode()
        with patch('kirlia.live.run',side_effect=[activity,focus,b'invalid PNG',focus]):
            with self.assertRaises(CaptureTransportError):
                capture.capture()

    def test_guarded_sampler_starts_another_read_before_the_first_finishes(self):
        from threading import Event, Lock
        started, second = Event(), Event()
        gate = Lock()
        class Device(AndroidCapture):
            def capture(self):
                with gate:
                    first = not started.is_set()
                    started.set()
                if first:
                    if not second.wait(3):
                        raise TimeoutError('No overlapping capture started')
                    return b'first', 1000, 500
                second.set()
                return b'later', 1000, 500
        monitor=LiveMonitor(capture=Device('adb',transport='guarded'),capture_interval=.05)
        samples=monitor._samples()
        try:
            self.assertEqual(next(samples)[2].result()[0],b'first')
            self.assertEqual(next(samples)[2].result()[0],b'later')
        finally:
            monitor.stop_event.set()
            samples.close()

    def test_manual_dispatch_skips_automated_archive(self):
        from unittest.mock import Mock
        class DualObserver(Observer):
            def observe_manual(self,ocr,path):
                return {'phase':'battle','suggestions':['manual'],'warnings':[]}

        for mode in ('preview','manual','automated'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory(dir=ROOT/'out') as directory:
                monitor=LiveMonitor(DualObserver(),directory,Capture(),OCR(),capture_interval=.08)
                if mode!='preview':
                    monitor.set_archive(Mock())
                if mode=='manual':
                    monitor.manual_journal=monitor.archive
                try:
                    monitor.start()
                    deadline=time.monotonic()+3
                    while not monitor.snapshot().get('observation',{}).get('suggestions') and time.monotonic()<deadline:
                        time.sleep(.02)
                    expected='current' if mode=='automated' else 'manual'
                    self.assertEqual(monitor.snapshot()['observation']['suggestions'],[expected])
                finally:
                    monitor.close()

    def test_sampling_and_message_queue_continue_during_slow_analysis(self):
        with tempfile.TemporaryDirectory(dir=ROOT/'out') as directory:
            capture,observer=Capture(),Observer()
            ocr=OCR(capture)
            monitor=LiveMonitor(observer,directory,capture,ocr,capture_interval=.02)
            try:
                monitor.start()
                deadline=time.monotonic()+3
                # Message recognition may complete before the deliberately
                # slow full OCR finishes measuring overlap. Wait for both.
                while (not observer.messages or not ocr.analysis_completed.is_set()) and time.monotonic()<deadline:time.sleep(.01)
                self.assertIn('brief message',observer.messages)
                self.assertGreaterEqual(ocr.sampled_during_analysis,3)
                self.assertGreaterEqual(monitor.snapshot()['telemetry']['max_backlog'],3)
                self.assertEqual(monitor.snapshot()['telemetry']['dropped_frames'],0)
            finally:monitor.close()

    def test_backpressure_is_bounded_and_reported(self):
        with tempfile.TemporaryDirectory(dir=ROOT/'out') as directory:
            monitor=LiveMonitor(Observer(),directory,Capture(),OCR(),capture_interval=.02,max_frames=2,max_bytes=100)
            try:
                monitor.start();time.sleep(.4)
                telemetry=monitor.snapshot()['telemetry']
                self.assertGreater(telemetry['dropped_frames'],0)
                self.assertLessEqual(telemetry['backlog'],2)
                self.assertLessEqual(telemetry['buffer_bytes'],100)
            finally:monitor.close()

    def test_late_recognition_cannot_restore_advice_after_focus_loss(self):
        with tempfile.TemporaryDirectory(dir=ROOT/'out') as directory:
            monitor=LiveMonitor(Observer(),directory,Capture(fail_after=2),OCR(),capture_interval=.02)
            try:
                monitor.start();time.sleep(.35)
                snapshot=monitor.snapshot()
                self.assertEqual(snapshot['status'],'paused')
                self.assertNotIn('observation',snapshot)
                self.assertIsNone(monitor.frame())
            finally:monitor.close()
