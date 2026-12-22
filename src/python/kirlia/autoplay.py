"""One explicitly started Ranked Doubles match, driven by visible controls."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
from tempfile import TemporaryDirectory
from threading import Event, RLock, Thread
import time

from .live import WindowsOCR, run
from .match_recording import Journal, trace_path
from .ranked_layout import FIGHT, MEGA, MOVE_Y, PARTY, PARTY_Y, SLOT_Y, is_ranked_lobby

MATCH_FOLDER = re.compile(r"(?:md-ranked-01|(?:md-ranked|manual)-\d{8}T\d{6}Z-[a-f0-9]{6})\Z")


def fresh(snapshot, now):
    stamp = snapshot.get("captured_at")
    return snapshot.get("status") == "live" and stamp and 0 <= (
        now - datetime.fromisoformat(stamp)).total_seconds() <= 4


def row_value(mapping, row):
    return mapping.get(row, mapping.get(str(row)))


def tap(label, point):
    return {"label": label, "point": point}


class MatchPilot:
    """Plan a single tap per newly analyzed screen. Await the observed transition."""
    def __init__(self, roster):
        self.roster = set(roster)
        self.bring = []
        self.locked_preview = False
        self.ranked_preview = False
        self.order = []
        self.issued_picks = []
        self.live_board = None
        self.board_marker = None
        self.commands = {}
        self.completed = set()
        self.mega_requested = set()
        self.pending = None
        self.pending_reads = 0
        self.replacement = None
        self.party_target = None
        self.waiting_for_turn = False
        self.last_menu = None
        self.preview_rows = {}
        self.unconfirmed_frames = 0

    def preview(self, screen, view):
        self.ranked_preview = self.ranked_preview or screen.get("ranked_doubles",False)
        if not self.ranked_preview:
            return None, "Reading the Ranked Doubles preview header"
        if self.locked_preview:
            return None, "Waiting for the battle to begin"
        current = screen["rows"]
        if self.preview_rows and any(self.preview_rows.get(i) != mon for i,mon in current.items()):
            raise ValueError("The registered preview rows changed")
        rows = self.preview_rows or current
        if len(rows) != 6:
            return None, "Reading all six registered Pokémon"
        if set(rows.values()) != self.roster:
            raise ValueError("The registered team differs from the imported six")
        self.preview_rows = dict(rows)
        if not self.order:
            if screen["picked"]:
                raise ValueError("Team preview already has manual selections")
            command = view.get("preview_engine", {}).get("recommended", {}).get("command", [])
            indexes = {member:int(index) for index,member in rows.items()}
            if len(command)!=4 or len(set(command))!=4 or any(member not in indexes for member in command):
                return None, "Waiting for the M-D preview recommendation"
            self.bring = command
            self.order = [indexes[member] for member in command]
        expected = set(self.issued_picks)
        picked = set(screen["picked"])
        count = screen.get("count")
        if count is not None and count != len(picked):
            return None, "Confirming the visible selection count"
        if picked - expected:
            raise ValueError("The game's preview selections changed outside autoplay")
        if expected != picked:
            if (self.issued_picks and count == len(picked) and picked == set(self.issued_picks[:-1])
                    and self.issued_picks[-1] in map(int,current)):
                self.unconfirmed_frames += 1
                if self.unconfirmed_frames >= 2:
                    self.unconfirmed_frames = 0
                    return tap(f"Select {self.bring[len(picked)]}", (.23,SLOT_Y[self.issued_picks[-1]])), "Retrying the unregistered selection"
            return None, "Waiting for the last preview selection to register"
        self.unconfirmed_frames = 0
        if len(expected)==4:
            if not screen["done_visible"]:
                return None, "Waiting for Done"
            self.locked_preview = True
            return tap("Confirm the selected four", (.272,.878)), "Submitting the selected four"
        index = self.order[len(expected)]
        self.issued_picks.append(index)
        return tap(f"Select {self.bring[len(expected)]}", (.23,SLOT_Y[index])), "Choosing four Pokémon"

    @staticmethod
    def marker(view):
        active = view.get("active", {})
        state = view.get("battle_state", {})
        return (state.get("turn"), tuple((side, row["species"], row.get("hp"))
                for side in ("own", "opponent") for row in active.get(side, [])))

    def accept_command(self, view, actor):
        active = {row["species"] for row in view.get("active",{}).get("own",[]) if row.get("hp") != 0}
        if not active or actor not in active:
            return False
        if len(active)==1:
            records = view.get("battle_state",{}).get("pokemon",{}).get("own",{})
            knocked_out = {name.split('mega')[0] if name.endswith(('mega','megax','megay','megaz')) else name
                           for name,member in records.items() if member.get("fainted")}
            if len(knocked_out)<3:
                return False
        rows = view.get("suggestions", [])
        if not rows or rows[0].get("plan_kind") != "joint":
            return False
        commands = rows[0].get("actions", [])
        if {command.get("actor") for command in commands} != active or any(
                command.get("kind")!="switch" and not command.get("move") for command in commands):
            return False
        self.commands = {item["actor"]:item for item in commands}
        self.live_board = view["active"]
        self.board_marker = self.marker(view)
        self.completed.clear()
        self.mega_requested.clear()
        self.waiting_for_turn = False
        return True

    def target(self, screen, command):
        if screen.get("actor") != command["actor"] or command["move"] not in screen.get("moves", []):
            return None, "Waiting for the selected move and actor on the target screen"
        cards = screen["cards"]
        foe = [(key,mon) for key,mon in cards.items() if key.startswith("foe")]
        if command.get("spread"):
            if not foe:
                return None, "Reading a valid opposing target for the spread move"
            key = sorted(foe)[0][0]
        else:
            target = command.get("target") or command["actor"]
            side = "own" if command.get("target_side")=="ally" or not command.get("target") else "foe"
            keys = [key for key,mon in cards.items() if key.startswith(side) and mon==target]
            if len(keys)!=1:
                return None, f"Reading the target card for {target}"
            key = keys[0]
        self.pending = ("target_selection", command["actor"])
        return tap(f"Confirm {command['move']} on {key}", ((.394,.605)[int(key[-1])], .337 if key.startswith("foe") else .665)), "Confirming the visible target"

    def party(self, screen, command):
        active = {mon["species"].removesuffix("mega") for mon in (self.live_board or {}).get("own",[])}
        if command and command.get("kind")=="switch":
            expected = command.get("switch_to")
        else:
            if screen["back"]:
                return None, "A party menu is open without a planned switch"
            eligible = [row_value(screen["rows"], i) for i in range(6)
                        if (row_value(screen["hp"],i) or 0)>0 and row_value(screen["rows"],i) in self.bring
                        and row_value(screen["rows"],i) not in active]
            expected = self.replacement or next((name for name in self.bring if name in eligible), None)
            if expected:
                self.replacement = expected
        if not expected:
            return None, "Waiting for a readable, healthy reserve"
        if self.party_target:
            name,slot = self.party_target
            if row_value(screen["hp"],slot)==0 or row_value(screen["rows"],slot) not in (None,name):
                self.party_target = None
                self.replacement = None
        indexes = [int(index) for index,name in screen["rows"].items() if name==expected and (row_value(screen["hp"],int(index)) or 0)>0]
        if not indexes and self.party_target and self.party_target[0]==expected:
            slot = self.party_target[1]
            if (screen['selected']==slot and row_value(screen['hp'],slot) is None and
                    row_value(screen['rows'],slot) == expected):
                # Highlighting the row changes its contrast. Its verified HP
                # cannot change while this same reserve is being confirmed.
                indexes = [slot]
        if screen["switch"] and self.party_target and self.party_target[0]==expected and not indexes:
            # The popup can obscure the selected name but leaves its row position.
            previous = self.party_target[1]
            if row_value(screen["rows"],previous) in (None,expected) and (row_value(screen["hp"],previous) or 0)>0:
                indexes = [previous]
        if len(indexes)!=1:
            return None, f"Reading {expected} in the party menu"
        slot = indexes[0]
        if screen["switch"]:
            if self.party_target != (expected,slot) or screen["selected"] != slot:
                return None, "Waiting for a switch confirmation with the correct reserve highlighted"
            self.pending = ("switch_selection", command.get("actor") if command else None)
            return tap(f"Confirm switch to {expected}", screen["switch"]), "Submitting the switch"
        self.party_target = expected,slot
        return tap(f"Select reserve {expected}", (.23,PARTY_Y[slot])), "Selecting a reserve"

    def advance(self, view):
        screen = view.get("ranked_controls", {})
        current = screen.get("kind","waiting")
        actor = screen.get("actor")
        if current == "preview":
            return self.preview(screen,view)
        if current in {"ranked_lobby","result","unsupported_layout"}:
            return None, "Waiting for the confirmed Ranked Doubles game screen"
        if current=="waiting":
            return None, "Waiting for a readable battle screen"
        turn = view.get('battle_state',{}).get('turn')
        if (current in ('fight_or_switch','move_selection') and self.board_marker and turn is not None
                and self.board_marker[0] is not None and turn>self.board_marker[0]):
            self.commands.clear()
            self.completed.clear()
            self.pending = self.party_target = self.replacement = None
            self.waiting_for_turn = False
            self.board_marker = None
        if self.pending:
            previous, sent_actor = self.pending
            if previous == current and sent_actor == actor and current in ('move_selection','target_selection'):
                self.pending_reads += 1
                if self.pending_reads < 2:
                    return None, "Waiting for the submitted control to change screens"
            self.pending_reads = 0
            if previous == "move_selection" and current == "target_selection":
                self.pending = None
            elif previous != current or (actor and sent_actor and actor != sent_actor):
                if previous=="switch_selection":
                    self.party_target = None
                if sent_actor:
                    self.completed.add(sent_actor)
                elif self.replacement:
                    self.commands.clear()
                    self.completed.clear()
                    self.replacement = None
                    self.waiting_for_turn = False
                self.pending = None
                if self.commands and self.completed == set(self.commands):
                    self.waiting_for_turn = True
            elif current=="target_selection" and sent_actor in self.commands:
                return self.target(screen,self.commands[sent_actor])
        if current=="resolving":
            if self.waiting_for_turn:
                self.commands.clear()
                self.completed.clear()
            return None, "Waiting for the next decision screen"
        if not self.locked_preview:
            return None, "Waiting for preview to confirm the registered team"
        if current=="switch_selection":
            command = self.commands.get(self.last_menu)
            return self.party(screen,command if command and command["actor"] not in self.completed else None)
        if current=="target_selection" and not actor:
            return None, "Waiting for the selected Pokémon on the target screen"
        if not actor:
            return None, "Reading the highlighted Pokémon"
        if self.waiting_for_turn:
            if self.board_marker == self.marker(view):
                return None, "Waiting for evidence that the next turn began"
            self.commands.clear()
        if not self.commands and (current not in ("fight_or_switch","move_selection") or not self.accept_command(view,actor)):
            return None, "Waiting for a fully readable engine plan"
        command = self.commands.get(actor)
        if command is None or actor in self.completed:
            return None, "Waiting for the next actor in the recorded plan"
        self.last_menu = actor
        if current=="fight_or_switch":
            return (tap(f"Open {actor}'s party menu", PARTY), "Opening party") if command.get("kind")=="switch" else (
                tap(f"Open {actor}'s Fight menu", FIGHT), "Opening Fight")
        if current=="target_selection":
            return self.target(screen,command)
        if current!="move_selection":
            return None, "Waiting for an expected battle control"
        if command.get("kind")=="switch":
            if screen.get("back_visible"):
                return tap("Return to Fight or Pokémon",(.870,.961)), "Returning to the party control"
            return None, "Reading the Back button for the planned switch"
        moves = [int(slot) for slot,move in screen["moves"].items() if move==command["move"]]
        if len(moves)!=1:
            return None, f"Reading {command['move']} in the current menu"
        if command.get("mega") and not screen["mega_armed"]:
            if not screen["mega_available"]:
                return None, "Waiting for a visible Mega Evolution control"
            if actor in self.mega_requested:
                return None, "Waiting for the Mega Evolution toggle to be confirmed"
            self.mega_requested.add(actor)
            return tap(f"Arm Mega Evolution for {actor}",MEGA), "Arming Mega Evolution"
        if not command.get("mega") and screen["mega_armed"]:
            raise ValueError("Mega Evolution was selected outside the current plan")
        slot = moves[0]
        if screen["highlighted_move"]==slot:
            self.pending = ("move_selection", actor)
        return tap(f"{'Confirm' if screen['highlighted_move']==slot else 'Highlight'} {actor}'s {command['move']}",
                   (.830,MOVE_Y[slot])), "Selecting the move shown on screen"


class RankedAutoplay:
    def __init__(self, monitor, advisor, directory):
        self.monitor, self.advisor = monitor, advisor
        self.directory = Path(directory).resolve()
        self.lock = RLock()
        self.cancel = Event()
        self.end_capture = Event()
        self.worker = None
        self.status = {"state":"idle","message":"Connect the phone and open the Ranked Doubles lobby."}
        latest = next((path.name for path in sorted(self.directory.glob('md-ranked-*'),reverse=True)
                       if MATCH_FOLDER.fullmatch(path.name) and path.name!='md-ranked-01' and trace_path(path).is_file()),None)
        if latest:
            self.status['session'] = latest

    def expected_roster(self):
        with self.advisor.lock:
            return {name:sheet for name,sheet in self.advisor.imported_team.items()
                    if len(sheet.get("moves",[]))==4 and sheet.get("ability") and sheet.get("nature") and "evs" in sheet and "item" in sheet}

    def summary(self):
        with self.lock:
            info = dict(self.status)
            info["active"] = self.worker is not None and self.worker.is_alive()
        snapshot = self.monitor.snapshot()
        if snapshot.get('manual_session') and not info['active']:
            info['session'] = snapshot['manual_session']
            info['manual_recording'] = snapshot.get('manual_recording',False)
            info['manual_mode'] = snapshot.get('manual_match',{}).get('mode')
        if info.get('session'):
            info['trace'] = trace_path(self.directory / info['session']).name
        info["ready"] = (fresh(snapshot,datetime.now(timezone.utc)) and
                         snapshot.get("observation",{}).get("ranked_controls",{}).get("kind")=="ranked_lobby") or False
        # Reading the registered-set count must never delay a Stop request
        # while the advisor is running a counterfactual search.
        info["has_team"] = len(self.advisor.imported_team)==6
        return info

    def start(self):
        with self.advisor.lock:
            roster = self.expected_roster()
        with self.lock:
            if self.worker is not None and self.worker.is_alive():
                raise ValueError("Autoplay is already running")
            if len(roster)!=6:
                raise ValueError("Import the complete set for each of the six registered Pokémon")
            proof = self.monitor.snapshot()
            if not fresh(proof,datetime.now(timezone.utc)) or proof.get("observation",{}).get("ranked_controls",{}).get("kind")!="ranked_lobby":
                raise ValueError("Open the Ranked Doubles lobby and wait for a fresh capture")
            journal = Journal.ranked(self.directory)
            run_id = journal.directory.name
            self.cancel.clear()
            self.end_capture.clear()
            self.status = {"state":"queuing","message":"Starting one Ranked Doubles match", "session":run_id}
            self.worker = Thread(target=self.play,args=(journal,roster,proof),name="kirlia-ranked-autoplay",daemon=True)
            self.worker.start()
        return self.summary()

    def stop(self, wait=False):
        if wait or self.status.get('state') == 'recording':
            self.end_capture.set()
        self.cancel.set()
        worker = self.worker
        if wait and worker:
            worker.join(timeout=8)

    def update(self,state,message):
        with self.lock:
            self.status.update(state=state,message=message)

    def record_takeover(self,journal,deadline,reason):
        self.update("recording",reason+" Recording continues until the result or Stop recording.")
        journal.add("manual_takeover",reason=reason)
        while not self.end_capture.wait(.20) and time.monotonic()<deadline:
            snapshot = self.monitor.snapshot()
            if snapshot.get('archive_error') or not snapshot.get('connected'):
                break
            if snapshot.get('observation',{}).get('ranked_controls',{}).get('kind')=='result':
                journal.add('result_screen',frame=snapshot.get('frame_sha256'),ocr=snapshot.get('ocr',{}))
                return True
        return False

    def send(self, instruction, snapshot, journal):
        with self.lock:
            if self.cancel.is_set():
                return
            capture = self.monitor.capture
            if not capture.serial:
                raise ValueError("The USB device disconnected")
            if not fresh(snapshot,datetime.now(timezone.utc)):
                raise ValueError("The approved screen became stale")
            prefix = [capture.adb, "-s", capture.serial]
            capture._check_window(prefix)
            if self.cancel.is_set():
                return
            x,y = instruction["point"]
            point = [round(x*snapshot["width"]),round(y*snapshot["height"])]
            journal.add("tap_attempt", instruction=instruction, point=point, frame=snapshot.get("frame_sha256"),
                        captured_at=snapshot["captured_at"], source="autoplay", label_status="submission_unverified",
                        frame_age_ms=round(1000*(datetime.now(timezone.utc)-datetime.fromisoformat(snapshot["captured_at"])).total_seconds()),
                        move_seconds=snapshot.get("observation",{}).get("controls",{}).get("seconds_remaining"))
            run(prefix+["shell","input","tap",*map(str,point)],timeout=4)
            journal.add("tap_sent", instruction=instruction, frame=snapshot.get("frame_sha256"))
            # A phone transition can still show the old menu immediately after
            # input returns. A second move tap can dismiss the new target modal.
            return datetime.now(timezone.utc)

    def check_lobby(self, journal, proof):
        png,width,height = self.monitor.capture.capture()
        if not 2.15 < width/height < 2.25:
            raise ValueError("The phone display is outside the calibrated landscape layout")
        stamp = datetime.now(timezone.utc).isoformat()
        with TemporaryDirectory(dir=journal.directory) as staging:
            path = Path(staging)/"ranked-lobby.png"
            path.write_bytes(png)
            ocr = WindowsOCR()
            try:
                reading = ocr.recognize(path)
            finally:
                ocr.close()
        if not is_ranked_lobby(self.advisor.lines(reading)):
            raise ValueError("The phone is no longer on the verified Ranked Doubles lobby")
        digest = journal.frame(png)
        journal.add("lobby_confirmation", captured_at=stamp, frame=digest, ocr=reading)
        return dict(proof,status="live",captured_at=stamp,frame_sha256=digest,width=width,height=height)

    def play(self,journal,roster,proof):
        pilot = MatchPilot(roster)
        result, reason = "stopped", "Autoplay stopped. The phone remains available for manual play."
        taps = {}
        previous_surface = None
        missed_decision = False
        last_plan = None
        deadline = time.monotonic()+1250
        saw_match = False
        try:
            self.monitor.set_archive(journal)
            journal.add("match_start", format="Ranked Doubles", regulation="M-D",
                        model_id=self.advisor.model["model_id"], expected_team=roster,
                        lobby_ocr=proof.get("ocr",{}),
                        label_policy="Tap attempts, visible execution and unknown submissions remain distinct.")
            proof = self.check_lobby(journal,proof)
            after = self.send(tap("Begin one Ranked Doubles match", (.685,.866)),proof,journal)
            last_seen = proof["captured_at"]
            since = time.monotonic()
            transport_gap = None
            submitted_surface = None
            while not self.cancel.wait(.10) and time.monotonic()<deadline:
                snap = self.monitor.snapshot()
                if snap.get("archive_error"):
                    result,reason = "paused","Training archive write failed. Autoplay handed control back."
                    break
                if snap.get('status')=='paused' and snap.get('capture_issue')=='transport' and snap.get('connected'):
                    if transport_gap is None:
                        transport_gap = time.monotonic()
                    if time.monotonic()-transport_gap < 5:
                        self.update('playing','USB interrupted. Waiting for a fresh game frame.')
                        continue
                if not snap.get("connected") or snap.get("status")=="paused":
                    result, reason = "paused", snap.get("message") or "USB capture paused"
                    break
                transport_gap = None
                if not fresh(snap,datetime.now(timezone.utc)) or snap["captured_at"]==last_seen:
                    continue
                last_seen = snap["captured_at"]
                if after and datetime.fromisoformat(last_seen)<=after:
                    continue
                view = snap.get("observation", {})
                screen = view.get("ranked_controls", {})
                kind = screen.get("kind")
                # Frames are timestamped before USB capture. Consume the first
                # post-tap frame that proves the UI advanced. Only an unchanged
                # control needs a settling interval before retry.
                surface_read = (kind,screen.get('actor'),screen.get('highlighted_move'),screen.get('selected'),
                                bool(screen.get('switch')),tuple(screen.get('picked',())),screen.get('mega_armed'))
                if after and surface_read==submitted_surface and datetime.fromisoformat(last_seen)<after+timedelta(seconds=.75):
                    continue
                if kind in {"wrong_format","unsupported_layout"}:
                    result,reason = "paused","The phone screen does not match the ranked landscape layout."
                    break
                if view.get("controls",{}).get("server_selected_move"):
                    if not missed_decision:
                        journal.add("server_selected_move", frame=snap.get("frame_sha256"), submission_label="censored")
                    missed_decision = True
                    self.update('playing','The server filled a move. Waiting for the next decision.')
                    continue
                if missed_decision and kind in ('fight_or_switch','switch_selection','move_selection') and pilot.locked_preview:
                    bring = pilot.bring
                    pilot = MatchPilot(roster)
                    pilot.bring, pilot.locked_preview = bring, True
                    missed_decision = False
                    last_plan = None
                    taps.clear()
                    with self.lock:
                        self.status.pop('committed',None)
                if missed_decision and kind!='result':
                    continue
                if kind=="result" and saw_match:
                    result,reason = "completed","Ranked Doubles result reached. Training trace saved."
                    journal.add("result_screen", frame=snap.get("frame_sha256"), ocr=snap.get("ocr",{}))
                    break
                if kind=="preview":
                    saw_match = True
                if not saw_match:
                    self.update("queuing","Waiting for Ranked Doubles team preview")
                    if time.monotonic()-since>125:
                        result,reason = "paused","No match preview appeared. Check matchmaking on the phone."
                        break
                    continue
                if not pilot.locked_preview and kind in {"fight_or_switch","move_selection","target_selection","switch_selection"}:
                    result,reason = "paused","The battle began before the preview could be confirmed. Take over on the phone."
                    break
                seconds = view.get("controls",{}).get("seconds_remaining")
                age = (datetime.now(timezone.utc)-datetime.fromisoformat(last_seen)).total_seconds()
                if seconds is not None and seconds-age<=1:
                    self.update('playing','Move clock too low. Waiting for the next decision.')
                    continue
                if kind in ('fight_or_switch','move_selection','target_selection','switch_selection','resolving'):
                    surface = (kind,screen.get('actor'),view.get('battle_state',{}).get('turn'))
                    if surface != previous_surface:
                        taps.clear()
                        previous_surface = surface
                instruction, message = pilot.advance(view)
                if self.status['message'] != message:
                    journal.add("control_decision", screen=kind, message=message, frame=snap.get("frame_sha256"))
                self.update("playing",message)
                if not pilot.commands:
                    last_plan = None
                    with self.lock:
                        self.status.pop('committed',None)
                if pilot.commands and (pilot.board_marker,pilot.commands) != last_plan:
                    journal.add("plan", frame=snap.get("frame_sha256"), round=view.get("battle_state",{}).get("turn"),
                                commands=pilot.commands, rank=1, alternatives=view.get("suggestions",[])[:3],
                                evidence="engine recommendation")
                    with self.lock:
                        self.status['committed'] = {'turn':pilot.board_marker[0], 'rows':view.get('suggestions',[])[:3]}
                    last_plan = pilot.board_marker,dict(pilot.commands)
                if not instruction:
                    continue
                fingerprint = (str(pilot.board_marker),surface_read,instruction["label"],tuple(instruction["point"]))
                attempts,last_tap = taps.get(fingerprint,(0,0))
                if attempts>=2 and time.monotonic()-last_tap<2:
                    self.update('playing','Rechecking the visible control before retrying.')
                    continue
                if attempts>=2:
                    journal.add('control_retry',frame=snap.get('frame_sha256'),instruction=instruction,attempt=attempts+1)
                after = self.send(instruction,snap,journal)
                submitted_surface = surface_read
                taps[fingerprint] = (attempts+1,time.monotonic())
            else:
                if not self.cancel.is_set():
                    result,reason = "paused","The session reached its time limit"
        except Exception as error:
            result, reason = "error", str(error)
        finally:
            try:
                if (saw_match and result in {"paused","stopped"} and not self.end_capture.is_set() and
                        self.monitor.snapshot().get('observation',{}).get('ranked_controls',{}).get('kind') not in {"wrong_format","unsupported_layout"} and
                        self.record_takeover(journal,deadline,reason)):
                    result,reason = "completed_manual","Ranked Doubles result recorded after manual takeover."
            except OSError as error:
                result,reason = "error",f"The takeover could not be recorded: {error}"
            self.monitor.set_archive(None)
            try:
                journal.add("match_end", status=result, reason=reason, telemetry=self.monitor.snapshot()["telemetry"])
                trace = journal.close()
                journal.write("session.json", {"session":journal.directory.name,"format":"Ranked Doubles","state":result,
                                               "message":reason,"trace":trace.name})
            except OSError as error:
                result,reason = "error",f"The training archive could not be finalized: {error}"
            finally:
                journal.close()
                self.update(result,reason)
