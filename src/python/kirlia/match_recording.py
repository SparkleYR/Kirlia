"""Append-only local evidence for a single phone match."""
from collections import Counter
from datetime import datetime, timezone
import gzip
import hashlib
import json
import logging
from pathlib import Path
import re
import shutil
from tempfile import NamedTemporaryFile
from threading import Lock
from uuid import uuid4

TRACE = 'trace.jsonl'
COMPRESSED_TRACE = TRACE + '.gz'
RECORDING_FOLDER = re.compile(r'(?:md-ranked|manual)-(\d{8}T\d{6}Z)-[a-f0-9]{6}')


def utc():
    return datetime.now(timezone.utc).isoformat()


def result_outcome(ocr):
    text = re.sub(r'\s+', ' ', ocr.get('text', '')).lower()
    markers = {'loss': r'\byou (?:lost|were defeated)\b',
               'win': r'\byou (?:won|defeated)\b',
               'draw': r"\b(?:it was a draw|the battle ended in a draw)\b"}
    hits = [label for label, pattern in markers.items() if re.search(pattern, text)]
    return hits[0] if len(hits) == 1 else 'review_required'


def trace_path(directory):
    live = directory / TRACE
    return live if live.is_file() else directory / COMPRESSED_TRACE


def latest_completed_trace(root):
    """Find a finalized recording on disk, independently of the live session."""
    root = root.resolve()
    if not root.is_dir():
        return None
    recordings = []
    for directory in root.iterdir():
        if match := RECORDING_FOLDER.fullmatch(directory.name):
            recordings.append((match[1], directory))
    for _, directory in sorted(recordings, reverse=True):
        try:
            metadata = (directory / 'session.json').resolve()
            if not metadata.is_relative_to(root):
                continue
            session = json.loads(metadata.read_bytes())
            if not isinstance(session, dict) or session.get('session') != directory.name:
                continue
            if session.get('state') not in ('completed', 'completed_manual'):
                continue
            filename = session.get('trace')
            if filename not in (TRACE, COMPRESSED_TRACE):
                continue
            trace = (directory / filename).resolve()
            if trace.is_relative_to(root) and trace.is_file():
                return directory.name, trace
        except (OSError, ValueError):
            continue
    return None


def open_trace(path, mode):
    options = {'encoding': 'utf-8'} if mode == 'rt' else {}
    if path.suffix == '.gz':
        return gzip.open(path, mode, **options)
    return path.open(mode, **options)


def compress_trace(path):
    """Publish a verified gzip copy before removing the original text."""
    destination = path.with_name(path.name + '.gz')
    with NamedTemporaryFile(dir=path.parent, suffix='.tmp', delete=False) as temporary:
        stage = Path(temporary.name)
    try:
        with path.open('rb') as source, gzip.open(stage, 'wb', compresslevel=6) as target:
            shutil.copyfileobj(source, target)
        with path.open('rb') as source, gzip.open(stage, 'rb') as restored:
            while block := source.read(65536):
                if block != restored.read(len(block)):
                    raise OSError(f'Archive verification failed for {path.name}')
            if restored.read(1):
                raise OSError(f'Archive has extra data for {path.name}')
        if destination.exists():
            with gzip.open(destination,'rb') as saved, gzip.open(stage,'rb') as restored:
                while True:
                    block = restored.read(65536)
                    if block != saved.read(65536):
                        raise OSError(f'Existing archive differs for {path.name}')
                    if not block:
                        break
        else:
            stage.replace(destination)
        path.unlink()
        return destination
    finally:
        stage.unlink(missing_ok=True)


class Journal:
    @classmethod
    def manual(cls, root):
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        return cls(root / f'manual-{stamp}-{uuid4().hex[:6]}')

    @classmethod
    def ranked(cls, root):
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        return cls(root / f'md-ranked-{stamp}-{uuid4().hex[:6]}')

    def __init__(self, directory):
        self.directory = directory
        directory.mkdir(parents=True)
        self.lock = Lock()
        self.counts = Counter()
        self.outcome = 'review_required'
        self.first_capture = self.last_capture = None
        self.log_path = directory / TRACE
        self.log = self.log_path.open("x", encoding="utf-8", buffering=1)

    def add(self, kind, **record):
        with self.lock:
            if self.log.closed:
                return
            if kind == 'frame':
                self.last_capture = record.get('captured_at')
                self.first_capture = self.first_capture or self.last_capture
            if kind == 'result_screen':
                self.outcome = result_outcome(record.get('ocr', {}))
                record['outcome'] = self.outcome
            if kind == 'match_end':
                # Monitor totals span the whole USB connection. Count exactly
                # the rows written for this battle, including this final row.
                monitor = record.get('telemetry', {})
                counts = self.counts
                telemetry = dict(captured=counts['frame'], event_frames=counts['event_ocr'],
                                 analyses=counts['engine_observation'], recognition_errors=counts['recognition_error'],
                                 capture_gaps=counts['capture_gap'], records=sum(counts.values())+1,
                                 transport=monitor.get('transport'), target_capture_hz=monitor.get('target_capture_hz'))
                if counts['frame'] > 1 and self.first_capture and self.last_capture:
                    duration = (datetime.fromisoformat(self.last_capture)-datetime.fromisoformat(self.first_capture)).total_seconds()
                    if duration > 0:
                        telemetry['capture_hz'] = round((counts['frame']-1)/duration, 3)
                record.update(telemetry=telemetry, connection_telemetry=monitor, outcome=self.outcome)
            self.log.write(json.dumps(dict(kind=kind, at=utc(), **record), ensure_ascii=False) + "\n")
            self.counts[kind] += 1

    @staticmethod
    def frame(png, digest=None):
        return digest or hashlib.sha256(png).hexdigest()

    def write(self, name, value):
        path = self.directory / name
        stage = path.with_suffix(".tmp")
        stage.write_text(json.dumps(value, indent=2, ensure_ascii=False), encoding="utf-8")
        stage.replace(path)

    def close(self):
        with self.lock:
            if self.log.closed:
                return trace_path(self.directory)
            self.log.close()
        try:
            return compress_trace(self.log_path)
        except OSError:
            logging.getLogger(__name__).exception('Keeping uncompressed match trace at %s', self.log_path)
            return self.log_path
