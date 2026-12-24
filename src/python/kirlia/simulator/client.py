"""Synchronous, bounded JSON RPC client for the local Node simulator process."""

from collections import deque
import json
import os
from pathlib import Path
from queue import Queue, Empty
import shutil
import subprocess
from threading import Lock, Thread

REVISION = "1242c1e2d9763ba5b85d33f13aecb89bae19ae3d"
FORMAT = "gen9championsvgc2026regmc"
MD_FORMAT = "gen9championsvgc2026regmd"
LIVE_MD_REVISION = "7aa073fb2e466ad984fa24619312f87e42543a46"
REVISIONS = {FORMAT: REVISION, MD_FORMAT: "362d3972f02ecc7a1cf69de7d4415e37754202df"}
PROJECT_ROOT = Path(__file__).resolve().parents[4]


class SimulatorError(RuntimeError):
    """An invalid game operation, unavailable backend, or failed RPC."""


class SimulatorClient:
    def __init__(self, path=None, *, timeout=60, format=FORMAT, live_md=False):
        if format not in REVISIONS:
            raise SimulatorError(f"Unsupported simulator format: {format}")
        location = "out/engine/md/upstream" if format == MD_FORMAT else "out/showdown/simulator"
        if live_md and format != MD_FORMAT:
            raise SimulatorError("Live M-D requires the M-D format")
        self.live_md = live_md
        if live_md:
            location = "out/engine/md-live/upstream"
        variable = "KIRLIA_LIVE_MD_PATH" if live_md else "KIRLIA_SHOWDOWN_PATH"
        self.path = Path(path or os.environ.get(variable, PROJECT_ROOT / location)).resolve()
        self.format = format
        node = shutil.which("node")
        if not node or not (self.path / "dist/sim/index.js").is_file():
            setup = " --regulation M-D-live" if live_md else " --regulation M-D" if format == MD_FORMAT else ""
            raise SimulatorError("Simulator unavailable. Install Node.js >=22.18, run npm ci, then python tools/setup_simulator.py" + setup)
        self.timeout = timeout
        self._responses = Queue()
        self._errors = deque(maxlen=30)
        self._lock = Lock()
        self._serial = 0
        self._process = subprocess.Popen(
            [node, str(Path(__file__).with_name("bridge.cjs")), str(self.path), self.format,
             "live-md" if live_md else "baseline"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", bufsize=1,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        Thread(target=self._read_output, daemon=True).start()
        Thread(target=self._read_errors, daemon=True).start()
        try:
            self.metadata = self.request("ping")
            revision = LIVE_MD_REVISION if live_md else REVISIONS[self.format]
            if self.metadata != {"revision": revision, "format": self.format}:
                raise SimulatorError("Unexpected simulator source revision")
        except Exception:
            self.close()
            raise

    def _read_output(self):
        try:
            for line in self._process.stdout:
                self._responses.put(line)
        finally:
            self._responses.put(None)

    def _read_errors(self):
        for line in self._process.stderr:
            self._errors.append(line.rstrip())

    def request(self, op, **payload):
        with self._lock:
            if self._process.poll() is not None:
                raise SimulatorError("Simulator exited: " + "\n".join(self._errors))
            self._serial += 1
            message = {"id": self._serial, "op": op, **payload}
            try:
                self._process.stdin.write(json.dumps(message, ensure_ascii=False) + "\n")
                self._process.stdin.flush()
                line = self._responses.get(timeout=self.timeout)
            except Empty as error:
                self._process.kill()
                self._process.wait(timeout=3)
                raise SimulatorError(f"Simulator {op} exceeded {self.timeout}s; restart the client") from error
            except (BrokenPipeError, OSError) as error:
                raise SimulatorError("Simulator pipe failed") from error
            if line is None:
                raise SimulatorError("Simulator exited: " + "\n".join(self._errors))
            try:
                response = json.loads(line)
            except json.JSONDecodeError as error:
                self._process.kill()
                raise SimulatorError("Simulator returned malformed JSON") from error
            if response.get("id") != self._serial:
                self._process.kill()
                raise SimulatorError("Simulator response ID mismatch")
            if not response.get("ok"):
                raise SimulatorError(response.get("error", "Unknown simulator failure"))
            return response["result"]

    @property
    def running(self):
        return self._process.poll() is None

    def validate(self, team, *, format=None):
        return self.request("validate", team=team, format=format or self.format)

    def create(self, teams, *, seed=(1, 2, 3, 4), format=None):
        return self.request("create", teams=teams, seed=list(seed), format=format or self.format)

    def state(self, session_id):
        """Trusted training state: includes each player's private request."""
        return self.request("state", session_id=session_id)

    def view(self, session_id, side=0):
        """Human/policy perspective, without opposing exact stats or private requests."""
        return self.request("view", session_id=session_id, side=side)

    def step(self, session_id, choices):
        return self.request("step", session_id=session_id, choices=list(choices))

    def close_battle(self, session_id):
        return self.request("close", session_id=session_id)

    def close(self):
        process = getattr(self, "_process", None)
        if process is None:
            return
        if process.stdin and not process.stdin.closed:
            process.stdin.close()
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=3)
        for pipe in (process.stdout, process.stderr):
            if pipe:
                pipe.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()
