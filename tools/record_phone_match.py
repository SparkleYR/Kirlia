"""Record one authorized Champions phone test with the frozen M-D engine."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src/python"))

from kirlia.data import build_database
from kirlia.icons import IconRecognizer
from kirlia.live import AndroidCapture, LiveMonitor, WindowsOCR, run
from kirlia.match_recording import Journal
from kirlia.md_live import MDAdvisor
from kirlia.simulator.client import MD_FORMAT, SimulatorClient


class Capture(AndroidCapture):
    def __init__(self, journal):
        super().__init__(transport="raw")
        self.journal = journal
        self.last = None

    def prefix(self):
        return [self.adb, "-s", self.serial]

    def capture(self):
        try:
            png, width, height = super().capture()
        except (OSError, ValueError, subprocess.TimeoutExpired) as error:
            self.journal.add("capture_gap", error=str(error))
            raise
        self.last = self.journal.frame(png)
        self.journal.add("frame", sha256=self.last, width=width, height=height)
        return png, width, height

    def tap(self, x, y, width, height):
        if type(x) is not int or type(y) is not int or not (0 <= x < width and 0 <= y < height):
            raise ValueError("Tap must be inside the observed phone display")
        self._check_window(self.prefix())
        run(self.prefix() + ["shell", "input", "tap", str(x), str(y)], timeout=5)


class RecordingOCR(WindowsOCR):
    def __init__(self, journal):
        super().__init__()
        self.journal = journal

    def recognize_events(self, frames, directory):
        messages = super().recognize_events(frames, directory)
        for packet, ocr in zip(frames, messages, strict=True):
            self.journal.add("event_ocr", seq=packet["seq"], capture_at=packet["captured_at"],
                             frame=hashlib.sha256(packet["png"]).hexdigest(), ocr=ocr)
        return messages


class RecordingAdvisor(MDAdvisor):
    def __init__(self, journal, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.journal = journal
        self.server_selection_turns = set()

    def observe_stream(self, ocr, image=None):
        observation = super().observe_stream(ocr, image)
        frame = hashlib.sha256(image.read_bytes()).hexdigest()
        self.journal.add("engine_observation", frame=frame, ocr=ocr, observation=observation)
        if observation.get("controls", {}).get("server_selected_move"):
            turn = observation["battle_state"]["turn"]
            if turn not in self.server_selection_turns:
                self.server_selection_turns.add(turn)
                self.journal.add("server_selected_move", frame=frame, inferred_turn=turn,
                                 submission_label="censored")
        return observation


def check_gesture(snapshot, gesture, now, after=None):
    """Return a reason to wait, a skip marker, or permission to submit a tap."""
    if snapshot.get("status") != "live" or not snapshot.get("captured_at"):
        return "Waiting for a live phone capture"
    captured = datetime.fromisoformat(snapshot["captured_at"])
    if after is not None and captured <= after:
        return "Waiting for a screen captured after the preceding tap"
    age = (now - captured).total_seconds()
    if not 0 <= age <= 4:
        return "The last analyzed screen is stale"
    observation = snapshot.get("observation", {})
    controls = observation.get("controls") or {}
    choice = controls.get("choice")
    if controls.get("server_selected_move"):
        return "The server already selected a move"
    if choice and choice == gesture.get("skip_if"):
        return "skip"
    if gesture.get("expect") and choice != gesture["expect"]:
        return f"Waiting for {gesture['expect']}; observed {choice or 'no choice screen'}"
    if gesture.get("actor") and observation.get("selecting") != gesture["actor"]:
        return "Waiting for the specified PokÃ©mon's menu"
    if gesture.get("move") and gesture["move"] not in observation.get("visible_moves", []):
        return "Waiting for the specified move to be visible"
    seconds = controls.get("seconds_remaining")
    if seconds is not None and seconds - age < 3:
        return "Too little time remains for a verified tap"
    return None


def submit_gesture(monitor, capture, journal, command, gesture, after):
    deadline = time.monotonic() + 3.5
    while True:
        latest = monitor.snapshot()
        wait = check_gesture(latest, gesture, datetime.now(timezone.utc), after)
        if wait is None:
            checked_at = latest["captured_at"]
            x, y = gesture["point"]
            capture.tap(x, y, latest["width"], latest["height"])
            journal.add("input", command=command, gesture=gesture, previous_frame=capture.last,
                        approved_screen=checked_at, label_status="input_sent")
            return datetime.now(timezone.utc)
        if wait == "skip":
            journal.add("input_skipped", command=command, gesture=gesture, previous_frame=capture.last)
            return after
        if time.monotonic() >= deadline or wait.startswith("Too little"):
            raise ValueError(wait)
        time.sleep(.08)


def session(directory, models, team):
    journal = Journal(directory)
    staging = TemporaryDirectory(dir=directory)
    capture = Capture(journal)
    monitor = None
    client = None
    last_control = None
    last_tap = None
    try:
        client = SimulatorClient(format=MD_FORMAT, timeout=12)
        database = ROOT / "out/champions-md.db"
        build_database(database, client=client)
        advisor = RecordingAdvisor(journal, database, client, models)
        advisor.icons = IconRecognizer(advisor.data["species"])
        with team.open(encoding="utf-8") as stream:
            expected = json.load(stream)
        configured = [dict(row, evs=row["points"]) for row in expected["own_six"]]
        advisor.configure({"own_team": configured})
        for record in advisor.imported_team.values():
            record["source"] = "expected match plan; screen confirmation pending"
        for record in advisor.known["own"].values():
            record["source"] = "expected match plan; screen confirmation pending"
        journal.add("configuration", simulator=client.metadata, model=advisor.model["model_id"], expected=expected,
                    screen_mode="closed", label_provenance="operator inputs plus player-visible evidence")
        monitor = LiveMonitor(advisor, directory=staging.name, capture=capture, ocr=RecordingOCR(journal))
        monitor.start()
        commands = directory / "control.json"
        until = time.monotonic() + 1250
        while time.monotonic() < until:
            try:
                control = json.loads(commands.read_text(encoding="utf-8-sig"))
            except (OSError, json.JSONDecodeError):
                time.sleep(.08)
                continue
            if control["id"] == last_control:
                time.sleep(.08)
                continue
            last_control = control["id"]
            status = {"id": last_control, "status": "ok"}
            try:
                op = control["op"]
                if op == "tap":
                    for gesture in control["taps"]:
                        if (monitor.snapshot().get("observation", {}).get("controls", {}).get("choice") in
                                {"fight_or_switch", "move_selection", "target_selection", "switch_selection"} and
                                not gesture.get("expect")):
                            raise ValueError("A battle tap requires an expected choice screen")
                        last_tap = submit_gesture(monitor, capture, journal, last_control, gesture, last_tap)
                        time.sleep(.24)
                elif op == "note":
                    journal.add("operator_note", data=control["data"])
                elif op == "stop":
                    journal.add("match_complete", data=control.get("data", {}), telemetry=monitor.snapshot()["telemetry"])
                    journal.write("control-result.json", status)
                    break
                else:
                    raise ValueError(f"Unknown operation: {op}")
            except (OSError, ValueError, subprocess.TimeoutExpired, KeyError) as error:
                status.update(status="error", error=str(error))
                journal.add("control_error", **status)
            journal.write("control-result.json", status)
        else:
            journal.add("session_timeout")
    finally:
        try:
            if monitor is not None:
                monitor.stop()
        finally:
            try:
                staging.cleanup()
                if client is not None:
                    client.close()
            finally:
                journal.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--models", type=Path, default=ROOT / "out/engine/md/audit-v2/validated/models")
    parser.add_argument("--team", type=Path, default=ROOT / "out/engine/md/box-team/heatran-team.json")
    args = parser.parse_args()
    directory = args.directory.resolve()
    if not directory.is_relative_to(ROOT / "out/live"):
        parser.error("Use a new directory under out/live")
    os.environ.setdefault("NODE_PATH", str(ROOT / "node_modules"))
    session(directory, args.models, args.team)


if __name__ == "__main__":
    main()
