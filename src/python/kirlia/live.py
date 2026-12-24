"""Read-only Android USB capture and local Windows OCR. No game inputs are sent."""
from collections import deque
from concurrent.futures import ThreadPoolExecutor, wait
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import gzip
from io import BytesIO
import json
import logging
import math
import os
from pathlib import Path
import shutil
import struct
import subprocess
from threading import Event, RLock, Thread
from queue import Queue, Empty
import time
import zlib

GAME_PACKAGE = 'jp.pokemon.pokemonchampions'
CREATE_NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)

class CaptureTransportError(ValueError):
    """An Android command or its returned frame failed transport validation."""


class GameFocusLost(ValueError):
    """Capture must stop until Champions owns the visible window again."""


def run(args, timeout=15):
    try:
        result = subprocess.run(args, capture_output=True, timeout=timeout, creationflags=CREATE_NO_WINDOW)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise CaptureTransportError(str(error)) from error
    if result.returncode:
        raise CaptureTransportError(result.stderr.decode('utf-8', errors='replace').strip() or 'Device command failed')
    return result.stdout


class AndroidCapture:
    def __init__(self, adb=None, transport='png'):
        self.adb = adb or os.environ.get('KIRLIA_ADB') or shutil.which('adb')
        self.serial = None
        self.transport = transport

    def devices(self):
        if not self.adb:
            raise ValueError('ADB is missing. Install Android SDK Platform Tools and enable USB debugging.')
        rows = []
        for line in run([self.adb, 'devices', '-l']).decode().splitlines()[1:]:
            fields = line.split()
            if len(fields) >= 2:
                rows.append({'serial': fields[0], 'status': fields[1], 'details': ' '.join(fields[2:]),
                             'usb': any(value.startswith('usb:') for value in fields[2:]) or (':' not in fields[0] and not fields[0].startswith('emulator-'))})
        return rows

    def connect(self, serial=None):
        rows = self.devices()
        candidates = [row for row in rows if row['status'] == 'device' and row['usb'] and (serial is None or row['serial'] == serial)]
        if len(candidates) != 1:
            if any(row['status'] == 'unauthorized' for row in rows):
                raise ValueError('Unlock your phone and accept its USB debugging authorization prompt.')
            raise ValueError('Connect one authorized Android USB device, or select its serial explicitly.')
        self.serial = candidates[0]['serial']
        return candidates[0]

    def capture(self):
        if not self.serial:
            raise CaptureTransportError('Connect a phone first')
        prefix = [self.adb, '-s', self.serial]
        if self.transport == 'guarded':
            return self._guarded_capture(prefix)
        activities = run(prefix + ['shell', 'dumpsys', 'activity', 'activities']).decode('utf-8', errors='replace')
        resumed = [line for line in activities.splitlines() if 'topResumedActivity=' in line or 'mResumedActivity:' in line]
        if not any(GAME_PACKAGE + '/' in line for line in resumed):
            raise GameFocusLost('Pokémon Champions is not in the foreground. Screen capture is paused.')
        self._check_window(prefix)
        if self.transport == 'gzip':
            try:
                frame = run(prefix + ['exec-out','screencap | gzip -1'])
            except CaptureTransportError:
                self.transport = 'raw'
                return self.capture()
        else:
            frame = run(prefix + ['exec-out', 'screencap'] + ([] if self.transport=='raw' else ['-p']))
        # Android can keep the game resumed underneath the notification shade.
        # Discard a frame if focus changed while the screenshot was taken.
        self._check_window(prefix)
        if self.transport=='gzip':
            try:
                frame = gzip.decompress(frame)
                if not frame:
                    raise EOFError('Empty compressed capture')
            except (OSError, EOFError, zlib.error):
                self.transport='raw'
                return self.capture()
        if self.transport in ('gzip','raw'):
            try:
                png = self.raw_png(frame)
            except (ImportError, NotImplementedError):
                self.transport='png'
                return self.capture()
        else:
            png = frame
        if len(png) < 24 or not png.startswith(b'\x89PNG\r\n\x1a\n'):
            raise CaptureTransportError('The phone did not return a PNG screen capture')
        width, height = struct.unpack('>II', png[16:24])
        if width < 100 or height < 100:
            raise CaptureTransportError('Invalid screen size')
        return png, width, height

    def _guarded_capture(self, prefix):
        # A single USB round trip. Check the foreground before screencap
        # and require an explicit focus confirmation after the last byte.
        package = GAME_PACKAGE.replace('.', '[.]') + '/'
        command = f"""
focused() {{
    focus=$(dumpsys window displays | grep mCurrentFocus=)
    if [ -z "$focus" ]; then
        focus=$(dumpsys window | grep mCurrentFocus=)
    fi
    [ -n "$focus" ] && ! echo "$focus" | grep -qv '{package}'
}}
if ! dumpsys activity activities | grep -E 'topResumedActivity=|mResumedActivity:' | grep -q '{package}'; then
    echo BACKGROUND
elif focused; then
    screencap | gzip -1
    if focused; then echo VERIFIED; else echo COVERED; fi
else
    echo COVERED
fi"""
        frame = run(prefix + ['exec-out', command])
        if frame == b'BACKGROUND\n':
            raise GameFocusLost('Pokémon Champions is not in the foreground. Screen capture is paused.')
        marker = b'VERIFIED\n'
        if not frame.endswith(marker):
            raise GameFocusLost('Another Android window is covering Champions. Screen capture is paused.')
        try:
            raw = gzip.decompress(frame[:-len(marker)])
            if not raw:
                raise EOFError('Missing screenshot')
            png = self.raw_png(raw, compression=0)
        except (OSError, EOFError, zlib.error, ImportError, NotImplementedError):
            self.transport = 'raw'
            return self.capture()
        return png, *struct.unpack('<II',raw[:8])

    @staticmethod
    def raw_png(frame, compression=1):
        """Lossless host encoding avoids the phone's slow PNG compressor."""
        from PIL import Image
        if len(frame)<16:raise CaptureTransportError('Truncated raw Android screenshot')
        width,height,format_id=struct.unpack('<III',frame[:12])
        if not 100<=width<=8192 or not 100<=height<=8192:raise CaptureTransportError('Invalid raw screen size')
        if format_id not in (1,2):raise NotImplementedError('Unsupported Android pixel format; use PNG')
        header=len(frame)-width*height*4
        if header not in (12,16):raise CaptureTransportError('Raw Android screenshot payload size mismatch')
        picture=Image.frombytes('RGB',(width,height),frame[header:],'raw','RGBX')
        output=BytesIO();picture.save(output,format='PNG',compress_level=compression)
        return output.getvalue()

    @staticmethod
    def _check_window(prefix):
        windows = run(prefix + ['shell', 'dumpsys', 'window', 'displays']).decode('utf-8', errors='replace')
        focused = [line for line in windows.splitlines() if 'mCurrentFocus=' in line]
        if not focused:
            windows = run(prefix + ['shell', 'dumpsys', 'window']).decode('utf-8', errors='replace')
            focused = [line for line in windows.splitlines() if 'mCurrentFocus=' in line]
        if not focused or any(GAME_PACKAGE + '/' not in line for line in focused):
            raise GameFocusLost('Another Android window is covering Champions. Screen capture is paused.')


class WindowsOCR:
    def __init__(self):
        self.process = None
        self.responses = Queue()
        self.serial = 0
        self.lock = RLock()

    def _start(self):
        self.process = subprocess.Popen(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',
            str(Path(__file__).with_name('ocr.ps1')),'-Server'], stdin=subprocess.PIPE,stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,text=True,encoding='utf-8',bufsize=1,creationflags=CREATE_NO_WINDOW)
        process, responses = self.process, self.responses
        def read():
            try:
                for line in process.stdout:
                    responses.put(line)
            finally:
                responses.put(None)
        Thread(target=read,daemon=True,name='kirlia-ocr-pipe').start()

    def _recognize(self, image):
        if os.name != 'nt':
            raise ValueError('Live OCR currently requires Windows with the English OCR language pack')
        with self.lock:
            if self.process is None or self.process.poll() is not None:
                self.responses = Queue()
                self._start()
            self.serial += 1
            try:
                # WinRT StorageFile can retain a sharing handle after recognition.
                # Send bytes to an in-memory stream so future PNG writes cannot
                # conflict with a cached Windows file object.
                self.process.stdin.write(json.dumps({'id':self.serial,'path':str(Path(image).resolve())})+'\n')
                self.process.stdin.flush()
                raw = self.responses.get(timeout=25)
                if raw is None:
                    raise ValueError('Windows OCR worker exited')
                response = json.loads(raw.lstrip('\ufeff'))
                if response.get('id') != self.serial or not response.get('ok'):
                    raise ValueError(response.get('error','Windows OCR protocol mismatch'))
                result = response['result']
                self.restore_word_positions(result)
                return result
            except (Empty, OSError, ValueError):
                self.close()
                raise

    @staticmethod
    def restore_word_positions(result):
        """Map WinRT's deskewed word rectangles back to screenshot pixels."""
        angle=math.radians(result.get('angle') or 0)
        if not angle:
            return
        cosine,sine=math.cos(angle),math.sin(angle)
        cx,cy=result['width']/2,result['height']/2
        for line in result['lines']:
            for word in line['words']:
                w,h=word['width'],word['height']
                x,y=word['x']+w/2-cx,word['y']+h/2-cy
                width,height=abs(w*cosine)+abs(h*sine),abs(w*sine)+abs(h*cosine)
                word.update(x=cx+x*cosine-y*sine-width/2,y=cy+x*sine+y*cosine-height/2,
                            width=width,height=height)

    def close(self):
        if self.process is not None:
            if self.process.poll() is None:self.process.kill()
            self.process.wait(timeout=5)
            self.process.stdin.close()
            self.process.stdout.close()
            self.process = None

    def recognize_events(self, frames, directory):
        """Batch consecutive message crops in one OCR call, mapping to phone pixels."""
        from PIL import Image
        crops, mapping, offset = [], [], 0
        for frame in frames:
            original = Image.open(BytesIO(frame['png'])).convert('RGB')
            width,height = original.size
            bounds = (round(.03*width),round(.50*height),round(.97*width),round(.87*height))
            crop = original.crop(bounds)
            scale = min(1,1280/crop.width)
            crop = crop.resize((round(crop.width*scale),round(crop.height*scale)))
            crops.append(crop)
            mapping.append((offset,offset+crop.height,bounds,scale))
            offset += crop.height+12
        canvas = Image.new('RGB',(max(crop.width for crop in crops),offset),'black')
        for crop,(top,_,_,_) in zip(crops,mapping):canvas.paste(crop,(0,top))
        path = Path(directory)/'event-montage.png'
        canvas.save(path)
        combined = self._recognize(path)
        results = [{'width':frame['width'],'height':frame['height'],'text':'','lines':[]} for frame in frames]
        for line in combined.get('lines',[]):
            words = line.get('words',[])
            if not words:continue
            middle = sum(word['y']+word['height']/2 for word in words)/len(words)
            index = next((i for i,(top,bottom,_,_) in enumerate(mapping) if top <= middle < bottom),None)
            if index is None:continue
            top,_,bounds,scale = mapping[index]
            for word in words:
                word.update(x=word['x']/scale+bounds[0],y=(word['y']-top)/scale+bounds[1],
                    width=word['width']/scale,height=word['height']/scale)
            results[index]['lines'].append(line)
        for result in results:result['text']=' '.join(line['text'] for line in result['lines'])
        return results

    def recognize(self, image):
        result = self._recognize(image)
        # Read portraits/nameplates independently so OCR cannot join adjacent
        # nicknames or assign both health values to the left Pokémon.
        # Map every word back into the original screenshot coordinates.
        try:
            from PIL import Image, ImageOps
        except ImportError:
            return result
        original = Image.open(image).convert('RGB')
        width, height = original.size
        regions = [(.08,.87,.222,1,1.8), (.255,.87,.405,1,1.8),
                   (.62,.018,.78,.16,1.8), (.792,.018,.95,.16,1.8)]
        if any(token in result.get('text','').lower() for token in ('move time','move info','battle info')):
            regions.extend([(.75,.45,.95,.92,1.45), (.56,.80,.70,.95,1.6)])
        words = result.get('text','').lower()
        # Keep the four left party cards apart from the opponent's percentages.
        # A switch confirmation popup can obscure just one of the four names.
        if 'moves & more' in words or ('held item' in words and 'battle info' in words):
            for slot in range(4):
                top=.221+.117*slot
                regions.append((.136,top,.337,top+.092,1.6))
        if 'move time' in words or 'view lo' in words or 'fight' in words:
            for left in (.692,.859):
                regions.append((left,.098,left+.066,.145,2.2))
        if 'close' in words and ('effective' in words or 'battle info' in words):
            # The countdown overlays the center of this modal. Isolate each
            # card label and move banner from the timer and animated background.
            for left in (.37,.58):
                for top in (.278,.609):
                    regions.append((left,top,left+.105,top+.049,2))
            regions.extend([(.345,.476,.474,.528,2),(.556,.476,.687,.528,2)])
        if 'Box Menu' in result.get('text','') and 'Check summary' in result.get('text',''):
            regions.extend([(.904,.245,.929,.515,4),(.805,.245,.835,.515,3)])
        pieces = []
        for x1, y1, x2, y2, scale in regions:
            bounds = (round(x1*width), round(y1*height), round(x2*width), round(y2*height))
            crop = original.crop(bounds)
            crop = crop.resize((round(crop.width*scale), round(crop.height*scale)))
            crop = ImageOps.autocontrast(ImageOps.grayscale(crop)).convert('RGB')
            pieces.append((crop, bounds, scale))
        canvas = Image.new('RGB', (max(piece[0].width for piece in pieces), sum(piece[0].height+30 for piece in pieces)), 'black')
        offset, mapping = 0, []
        for crop, bounds, scale in pieces:
            canvas.paste(crop, (0, offset))
            mapping.append((offset, offset+crop.height, bounds, scale))
            offset += crop.height+30
        path = Path(image).with_name('hud.png')
        canvas.save(path)
        enhanced = self._recognize(path)
        extra = []
        for line in enhanced.get('lines', []):
            words = line.get('words', [])
            if not words:
                continue
            middle = sum(word['y']+word['height']/2 for word in words)/len(words)
            region = next((row for row in mapping if row[0] <= middle < row[1]), None)
            if region is None:
                continue
            top, _, bounds, scale = region
            for word in words:
                word.update(x=word['x']/scale+bounds[0], y=(word['y']-top)/scale+bounds[1],
                            width=word['width']/scale, height=word['height']/scale)
            extra.append(line)
        # Retain the full-image reading as a fallback; observer deduplicates IDs.
        result['lines'] = extra+result.get('lines', [])
        result['text'] += ' '+' '.join(line['text'] for line in extra)
        return result


class LiveMonitor:
    """Independent USB sampling and chronological batched recognition."""
    def __init__(self, observer=None, directory='out/live', capture=None, ocr=None,
                 capture_interval=.25, max_frames=96, max_bytes=64*1024*1024):
        self.capture = capture or AndroidCapture(transport='guarded')
        self.ocr = ocr or WindowsOCR()
        self.event_ocr = WindowsOCR() if ocr is None else self.ocr
        self.observer = observer
        self.directory = Path(directory).resolve()
        self.lock = RLock()
        self.stop_event, self.frames_ready = Event(), Event()
        self.thread = self.capture_thread = None
        self.capture_interval = max(.02, float(capture_interval))
        self.max_frames, self.max_bytes = max_frames, max_bytes
        self.frames = deque()
        self.buffer_bytes = 0
        self.epoch = 0
        self.png = None
        self.history = deque(maxlen=80)
        self.metrics = {}
        self.archive = None
        self.manual_archive_root = None
        self.manual_journal = None
        self.manual_in_battle = False
        self.manual_match = None
        self.match_number = 0
        self.latest = {'connected': False, 'status': 'disconnected', 'message': 'Connect your Android phone to start reading Champions.'}

    def set_archive(self, archive):
        with self.lock:
            if self.manual_match or self.manual_journal:
                self.finish_manual('capture_changed')
            self.archive = archive
            if archive is not None:
                self.latest.pop('archive_error',None)
                self.latest.pop('manual_session',None)

    def finish_manual(self, state):
        journal = self.manual_journal
        mode = (self.manual_match or {}).get('mode','Manual')
        learning = getattr(self.observer, 'learning', None)
        learn = (learning and journal and state == 'completed_manual' and mode == 'Ranked Doubles'
                 and self.manual_in_battle and self.archive is journal)
        self.manual_match = None
        self.manual_in_battle = False
        self.latest.pop('manual_match',None)
        self.latest['manual_recording'] = False
        if journal is None:
            return
        self.manual_journal = self.archive = None
        try:
            journal.add('match_end',status=state,telemetry=self.metrics)
            trace = journal.close()
            journal.write('session.json',{'session':journal.directory.name,'state':state,'mode':'manual',
                          'format':mode,'trace':trace.name,'outcome':journal.outcome})
            if learn:
                # Preserve the original ranked history boundary. Reconstructed
                # evidence belongs to a closed recording, never the live policy.
                learning.complete(journal.directory.name, self.observer.match_reveals)
                self.latest['learning'] = learning.status()
        finally:
            journal.close()

    def record_observation(self, packet, ocr, observation):
        from .match_recording import Journal
        if (getattr(self.observer,'phone_practice',False) and self.manual_match and
                observation.get('phase')=='practice_waiting'):
            self.finish_manual('practice_scope_lost')
        screen = observation.get('ranked_controls',{})
        kind = screen.get('kind')
        phase = observation.get('phase')
        # Layout/format restrictions guard phone inputs only. Never start a
        # second observer inside an existing automated recording.
        preview = phase=='preview' or kind=='preview' and screen.get('ranked_doubles')
        result = kind=='result' or phase=='result'
        lobby = kind=='ranked_lobby' or (phase=='outside_match' and
                'beginmatchmaking' in ''.join(ocr.get('text','').lower().split()))
        if self.manual_match and (lobby or preview and self.manual_in_battle):
            self.finish_manual('left_match')
        if preview and not self.manual_match and not self.archive and not lobby and not result:
            self.match_number += 1
            mode = observation.get('preview_mode') or ('Ranked Doubles' if screen.get('ranked_doubles') else 'Manual')
            self.manual_match = {'id':self.match_number,'mode':mode,'started_at':packet['captured_at']}
            if getattr(self.observer,'learning',None):
                self.observer.match_reveals.clear()
            self.latest['manual_match'] = self.manual_match
            self.latest.pop('manual_session',None)
            if self.manual_archive_root:
                try:
                    journal = Journal.ranked(self.manual_archive_root) if mode=='Ranked Doubles' else Journal.manual(self.manual_archive_root)
                    self.manual_journal = self.archive = journal
                    self.latest.update(manual_session=journal.directory.name,manual_recording=True)
                    self.latest.pop('archive_error',None)
                    journal.add('match_start',format=mode,regulation='M-D' if mode=='Ranked Doubles' else 'unverified',source='manual',
                                simulator=getattr(getattr(getattr(self.observer,'planner',None),'client',None),'metadata',None),
                                model_id=getattr(self.observer,'model',{}).get('model_id'),
                                manual_policies=getattr(self.observer,'policy_status',None),
                                label_policy='Recommendations and observed executions are distinct. Manual inputs are unobserved.')
                except OSError as error:
                    self.latest['archive_error']=str(error)
        if self.manual_match:
            if observation.get('preview_mode') and phase=='preview':
                self.manual_match['mode']=observation['preview_mode']
            for key in ('own_team','opponent_team'):
                if observation.get(key):
                    self.manual_match[key] = deepcopy(observation[key])
            if observation.get('brought'):
                self.manual_match['brought'] = list(observation['brought'])
            if observation.get('battle_state'):
                self.manual_match['last_state']=deepcopy(observation['battle_state'])
            if (kind in ('fight_or_switch','move_selection','target_selection','switch_selection') or
                    observation.get('controls',{}).get('choice') in ('fight_or_switch','move_selection','target_selection','switch_selection')
                    or phase in ('move_selection','target_selection','switch_selection') or observation.get('battle_state',{}).get('turn')):
                self.manual_in_battle = True
            self.manual_match['playing'] = self.manual_in_battle
        self.record_packet('engine_observation', packet, ocr=ocr, observation=observation)
        if self.manual_match and result:
            if self.manual_journal:
                self.manual_journal.add('result_screen',frame=packet['digest'],ocr=ocr)
            self.finish_manual('completed_manual')

    def record_packet(self, kind, packet, **details):
        if self.archive is not None:
            try:
                digest = self.archive.frame(packet['png'], packet.get('digest'))
                self.archive.add(kind, frame=digest, captured_at=packet['captured_at'], **details)
            except OSError as error:
                self.latest['archive_error'] = str(error)
                self.archive = None

    def start(self, serial=None):
        self.stop()
        try:
            device = self.capture.connect(serial)
        except (ValueError, OSError) as error:
            with self.lock:self.latest.update(connected=False, status='disconnected', message=str(error))
            raise
        self.directory.mkdir(parents=True, exist_ok=True)
        with self.lock:
            self.epoch += 1
            self.frames.clear();self.buffer_bytes = 0
            self.metrics = {'captured':0,'event_frames':0,'analyses':0,'dropped_frames':0,'target_capture_hz':1/self.capture_interval,
                            'capture_hz':0.,'max_backlog':0,'ocr_seconds':0.,'last_event_latency_seconds':0.,'recognition_errors':0,'capture_internal_errors':0}
            self.latest = {'connected':True,'status':'reading','device':device,'message':'Waiting for a Champions frame'}
        self.stop_event.clear();self.frames_ready.clear()
        self.thread = Thread(target=self._loop,daemon=True,name='kirlia-recognition')
        self.capture_thread = Thread(target=self._capture_loop,daemon=True,name='kirlia-usb-capture')
        self.thread.start();self.capture_thread.start()
        return self.snapshot()

    def _samples(self):
        # A 2800×1272 transfer can take nearly a second. Start the next
        # focus-checked read while earlier frames are still crossing USB.
        # Always consume futures in request order, even on a focus error.
        parallel = isinstance(self.capture, AndroidCapture) and self.capture.transport == 'guarded'
        capacity = 4 if parallel else 1
        pending = deque()
        due = time.monotonic()
        with ThreadPoolExecutor(max_workers=capacity,thread_name_prefix='kirlia-usb') as pool:
            while not self.stop_event.is_set():
                now = time.monotonic()
                if len(pending)<capacity and now>=due:
                    stamp = datetime.now(timezone.utc).isoformat()
                    pending.append((now,stamp,pool.submit(self.capture.capture)))
                    due = now+self.capture_interval
                if not pending:
                    self.stop_event.wait(max(0,due-time.monotonic()))
                    continue
                oldest = pending[0][2]
                timeout = .2 if len(pending)==capacity else max(0,due-time.monotonic())
                if wait([oldest],timeout=timeout).done and not self.stop_event.is_set():
                    yield pending.popleft()

    def _capture_failure_issue(self, error):
        if isinstance(error, GameFocusLost):
            return 'focus'
        if isinstance(error, CaptureTransportError):
            return 'transport'
        # Injected/older capture providers used ValueError or OSError for
        # device failures. The built-in adapter has a stricter typed boundary.
        if not isinstance(self.capture, AndroidCapture) and isinstance(
                error, (ValueError, OSError, EOFError, subprocess.TimeoutExpired)):
            return 'transport'
        return None

    def _pause_capture(self, error, issue):
        # Call under the monitor lock. In-flight recognition must not publish
        # a result from the old epoch after either a device or internal pause.
        self.epoch += 1
        if getattr(self.observer,'phone_practice',False):
            self.observer.revoke()
        self.frames.clear();self.buffer_bytes = 0;self.png = None
        self.latest.pop('observation', None);self.latest.pop('ocr', None)
        self.latest.update(status='paused', message=str(error), capture_issue=issue)

    def _record_capture_event(self, kind, **details):
        # The same archive failure policy as ordinary frame records.
        if self.archive is not None:
            try:
                self.archive.add(kind, **details)
            except OSError as error:
                self.latest['archive_error'] = str(error)
                self.archive = None

    def _capture_internal_failure(self, error, phase):
        logging.getLogger(__name__).exception("Internal capture pipeline failure (%s)", phase)
        with self.lock:
            self._pause_capture(error, 'internal')
            self.metrics['capture_internal_errors'] = self.metrics.get('capture_internal_errors', 0)+1
            detail = {'phase':phase, 'error_type':type(error).__name__, 'message':str(error)}
            self.latest.update(message=f"Internal capture error ({phase}): {error}. Restart capture to retry.",
                               last_capture_error=detail)
            # An unexpected archive exception must not try writing to the
            # same failing archive again, or masquerade as a phone disconnect.
            if phase=='archive':
                self.latest['archive_error'] = str(error)
                self.archive = None
            else:
                try:
                    self._record_capture_event('capture_internal_error', **detail)
                except Exception as archive_error:
                    logging.getLogger(__name__).exception("Could not journal internal capture failure")
                    self.latest['archive_error'] = str(archive_error)
                    self.archive = None
        # Fatal unexpected pipeline failure: hide advice and stop both workers.
        # A new explicit start resets state rather than silently retrying a bug.
        self.stop_event.set();self.frames_ready.set()

    def _capture_loop(self):
        sequence, previous, previous_at = 0, None, 0
        gap_started = None
        continuity = 0
        times = deque(maxlen=20)
        phase = 'sampling'
        try:
            for started,stamp,sample in self._samples():
                # Only device errors arriving from the capture Future can make
                # a transport/focus gap. Do not include host processing here.
                phase = 'sample'
                try:
                    result = sample.result()
                except Exception as error:
                    issue = self._capture_failure_issue(error)
                    if issue is None:
                        raise
                    phase = 'capture_state'
                    with self.lock:
                        self._pause_capture(error, issue)
                        if gap_started is None:
                            continuity += 1
                            gap_started = started
                            phase = 'archive'
                            self._record_capture_event('capture_gap', error=str(error), issue=issue)
                    phase = 'sampling'
                    continue
                phase = 'processing'
                png,width,height = result
                moment = time.monotonic();times.append(moment)
                digest = hashlib.sha256(png).hexdigest()
                with self.lock:
                    self.metrics['captured'] += 1
                    self.metrics['transport'] = getattr(self.capture,'transport','test')
                    # Completed reads may share a monotonic clock tick. No
                    # elapsed interval means no rate estimate, not a gap.
                    phase = 'fps'
                    if len(times)>1 and times[-1]>times[0]:
                        self.metrics['capture_hz']=round((len(times)-1)/(times[-1]-times[0]),2)
                    self.png = png
                    self.latest.update(frame_captured_at=stamp,width=width,height=height)
                    phase = 'archive'
                    self.record_packet('frame', {'png':png,'digest':digest,'captured_at':stamp}, width=width, height=height)
                    if gap_started is not None:
                        phase = 'recovery_timing'
                        duration = round(moment-gap_started,3)
                        phase = 'archive'
                        self._record_capture_event('capture_resumed', duration_seconds=duration)
                        gap_started = None
                        previous = None
                        times.clear()
                        times.append(moment)
                        self.latest.pop('capture_issue', None)
                        self.latest.update(status='reading',message='Resuming Champions recognition')
                    phase = 'queue'
                    refresh = .55 if self.latest.get('observation',{}).get('phase') in (
                        'preview','move_selection','target_selection','battle') else 2
                    if digest != previous or moment-previous_at>=refresh:
                        sequence += 1
                        packet={'seq':sequence,'png':png,'digest':digest,'width':width,'height':height,'captured_at':stamp,
                                'mono':moment,'capture_start':started,'epoch':self.epoch,'continuity':continuity}
                        self.frames.append(packet);self.buffer_bytes += len(png)
                        while self.frames and (len(self.frames)>self.max_frames or self.buffer_bytes>self.max_bytes or moment-self.frames[0]['mono']>30):
                            self.buffer_bytes -= len(self.frames.popleft()['png']);self.metrics['dropped_frames'] += 1
                            if self.frames:
                                self.frames[0]['gap_before']=True
                        self.metrics['max_backlog']=max(self.metrics['max_backlog'],len(self.frames))
                        self.frames_ready.set();previous_at=moment
                    previous = digest
                phase = 'sampling'
        except Exception as error:
            self._capture_internal_failure(error, phase)

    def _valid(self, packet):
        return not self.stop_event.is_set() and packet['epoch']==self.epoch

    def _loop(self):
        with ThreadPoolExecutor(max_workers=1, thread_name_prefix='kirlia-screen-ocr') as pool:
            self._process_frames(pool)

    def _process_frames(self, pool):
        last_full = 0
        gaps = 0
        analysis_times = deque(maxlen=20)
        while not self.stop_event.is_set():
            self.frames_ready.wait(.2)
            with self.lock:
                batch=[]
                while self.frames and len(batch)<8:
                    packet=self.frames.popleft();self.buffer_bytes-=len(packet['png']);batch.append(packet)
                if not self.frames:self.frames_ready.clear()
            if not batch:continue
            for packet in batch:
                gaps += int(packet.get('gap_before',False))
                packet['guard_epoch']=(packet['epoch'],packet.get('continuity'),gaps)
            newest=batch[-1]
            path=self.directory/'analysis.png'
            full=None
            try:
                read_events=hasattr(self.event_ocr,'recognize_events') and hasattr(self.observer,'observe_events')
                cadence = .45 if self.manual_in_battle or self.archive is not None else .23
                if read_events and self.event_ocr is not self.ocr and newest['mono']-last_full >= cadence:
                    with self.lock:
                        ready=self._valid(newest) and len(self.frames)<=8
                    if ready:
                        path.write_bytes(newest['png'])
                        full=pool.submit(self.ocr.recognize,path)
                if read_events:
                    started=time.monotonic()
                    messages=self.event_ocr.recognize_events(batch,self.directory)
                    for packet, message in zip(batch,messages):
                        with self.lock:
                            if not self._valid(packet):continue
                            manual = self.archive is None or self.archive is self.manual_journal
                        read = getattr(self.observer,'observe_manual_events',None) if manual else None
                        if getattr(self.observer,'phone_practice',False) or getattr(self.observer,'live_md',False):
                            message_for_observer=dict(message,capture=(packet['captured_at'],packet['digest']),guard_epoch=packet['guard_epoch'])
                        else:
                            message_for_observer=message
                        changed=(read or self.observer.observe_events)(message_for_observer)
                        with self.lock:
                            self.metrics['event_frames']+=1
                            self.record_packet('event_ocr', packet, seq=packet['seq'], ocr=message)
                            self.metrics['last_event_latency_seconds']=round(time.monotonic()-packet['mono'],3)
                            if message.get('text'):
                                self.history.append({'captured_at':packet['captured_at'],'text':message['text'],'phase':'message-stream'})
                            if changed and getattr(self.observer,'phone_practice',False) and not self.observer.practice_context:
                                self.latest.pop('observation',None)
                            if changed and self.latest.get('observation'):
                                self.latest['observation']['suggestions']=[]
                                self.latest['observation'].pop('decision_reference',None)
                                self.latest['observation'].pop('reference_context',None)
                                self.latest['observation'].pop('ranked_controls',None)
                                self.latest['observation']['warnings']=[{'level':'info','text':'New battle events detected; refreshing the position before recommending actions.'}]
                    with self.lock:self.metrics['ocr_seconds']=round(time.monotonic()-started,3)
                with self.lock:
                    if not self._valid(newest):continue
                    backlog=len(self.frames)
                # Drain saved message frames before performing expensive planning.
                if backlog>8:continue
                if newest['mono']-last_full < cadence:continue
                if full is None:
                    path.write_bytes(newest['png'])
                    ocr=self.ocr.recognize(path)
                else:
                    ocr=full.result()
                with self.lock:
                    if not self._valid(newest):continue
                    manual = self.archive is None or self.archive is self.manual_journal
                observe = getattr(self.observer,'observe_manual',None) if manual else None
                observe = observe or getattr(self.observer,'observe_stream',None) or getattr(self.observer,'observe',None)
                full_ocr=(dict(ocr,capture=(newest['captured_at'],newest['digest']),guard_epoch=newest['guard_epoch'])
                          if getattr(self.observer,'phone_practice',False) or getattr(self.observer,'live_md',False) else ocr)
                observation=observe(full_ocr,path) if observe else {'phase':'reading','text':ocr['text']}
                with self.lock:
                    if not self._valid(newest):continue
                    self.latest.update(status='live',message='Reading Champions over USB',captured_at=newest['captured_at'],
                        ocr=ocr,observation=observation,frame_sha256=newest['digest'],processing_seconds=round(time.monotonic()-newest['mono'],2),
                        capture_seconds=round(newest['mono']-newest['capture_start'],2),
                        capture_to_advice_seconds=round(time.monotonic()-newest['capture_start'],2))
                    self.record_observation(newest, ocr, observation)
                    self.metrics['analyses']+=1
                    analysis_times.append(time.monotonic())
                    if len(analysis_times)>1:
                        self.metrics['analysis_hz']=round((len(analysis_times)-1)/(analysis_times[-1]-analysis_times[0]),2)
                    self.history.append({'captured_at':newest['captured_at'],'text':ocr['text'],'phase':observation.get('phase')})
                    (self.directory/'current.png').write_bytes(newest['png'])
                    phase=observation.get('phase')
                    if phase in ('preview','move_selection','battle'):
                        (self.directory/f'phase-{phase}.png').write_bytes(newest['png'])
                        (self.directory/f'phase-{phase}.json').write_text(json.dumps({'ocr':ocr,'observation':observation},ensure_ascii=False),encoding='utf-8')
                    temporary=self.directory/'current.json.tmp'
                    temporary.write_text(json.dumps(self.snapshot(),ensure_ascii=False),encoding='utf-8')
                    temporary.replace(self.directory/'current.json')
                    last_full=newest['mono']
            except Exception as error:
                with self.lock:
                    if self._valid(newest):
                        gaps += 1
                        if getattr(self.observer,'phone_practice',False):
                            self.observer.revoke()
                            self.latest.pop('observation',None)
                        self.metrics['recognition_errors']+=1
                        self.record_packet('recognition_error', newest, error=str(error))
                        self.latest.update(status='reading',message='Retrying recognition: '+str(error),
                            last_recognition_error={'message':str(error),'at':datetime.now(timezone.utc).isoformat()})
            finally:
                if full is not None and not full.done():
                    wait([full])  # Keep analysis.png stable until its reader finishes.

    def snapshot(self):
        with self.lock:
            result=deepcopy(self.latest);result['history']=list(self.history)
            result['telemetry']={**self.metrics,'backlog':len(self.frames),'buffer_bytes':self.buffer_bytes}
            if result.get('status')!='live':result.pop('observation',None);result.pop('ocr',None)
            if self.metrics.get('dropped_frames') and result.get('observation'):
                result['observation']['warnings'].insert(0,{'level':'warning','text':f"Capture backlog dropped {self.metrics['dropped_frames']} frames; event history may be incomplete."})
            return result

    def frame(self):
        with self.lock:return self.png if self.latest.get('status') in ('reading','live') else None

    def stop(self):
        self.stop_event.set();self.frames_ready.set()
        deadline=time.monotonic()+45
        for thread in (self.capture_thread,self.thread):
            if thread:
                thread.join(timeout=max(0,deadline-time.monotonic()))
                if thread.is_alive():raise ValueError('The previous capture operation is finishing. Retry shortly.')
        self.thread=self.capture_thread=None
        if getattr(self.observer,'phone_practice',False):
            self.observer.reset()
            with self.lock:self.latest.pop('observation',None)
        if hasattr(self.ocr,'close'):self.ocr.close()
        if self.event_ocr is not self.ocr:self.event_ocr.close()
        with self.lock:
            self.finish_manual('disconnected')
            self.epoch+=1;self.frames.clear();self.buffer_bytes=0;self.png=None
            self.latest.update(connected=False,status='disconnected',message='Capture stopped')

    close=stop
