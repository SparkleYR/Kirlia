"""Short-message retention, independent sampling, bounded memory and pause races."""
from pathlib import Path
import tempfile
import time
import unittest

from kirlia.live import LiveMonitor, AndroidCapture, GameFocusLost

ROOT=Path(__file__).resolve().parents[2]


class Capture:
    def __init__(self, fail_after=None):self.count=0;self.fail_after=fail_after
    def connect(self, serial):return {'serial':'test'}
    def capture(self):
        self.count+=1
        if self.fail_after and self.count>self.fail_after:raise ValueError('Game lost focus')
        return str(self.count).encode(),1000,500


class OCR:
    def __init__(self,capture=None):self.capture=capture;self.sampled_during_analysis=0
    def recognize_events(self,frames,directory):
        return [{'text':'brief message' if frame['png']==b'4' else '', 'lines':[], 'width':1000,'height':500} for frame in frames]
    def recognize(self,path):
        before=self.capture.count if self.capture else 0
        time.sleep(.18)
        if self.capture:self.sampled_during_analysis=self.capture.count-before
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
                deadline=time.monotonic()+2
                while not observer.messages and time.monotonic()<deadline:time.sleep(.01)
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
