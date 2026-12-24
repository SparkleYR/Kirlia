"""Loopback live-phone assistant, with simulator endpoints retained for research."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from datetime import datetime, timezone
import json
import hashlib
from os import fstat
from pathlib import Path
import random
import re
import subprocess
import sys
from threading import RLock
from urllib.parse import urlparse

from .simulator import SimulatorClient, SimulatorError
from .strategy import recommend
from .live import LiveMonitor
from .match_recording import latest_completed_trace, trace_path
from .advisor import LiveAdvisor

UI_ROOT = Path(__file__).with_name("ui")


def practice_sheet():
    return json.loads((UI_ROOT.parent/'resources/md-practice.json').read_bytes())


def retire_old_roster(advisor):
    """Drop the retired default and stale set cache without touching the collection."""
    profile = advisor.profile
    if not profile or profile.data['active_team']!='default':
        return
    slot = profile.team()
    active = set(slot['roster'])
    previous = {'dragonite','incineroar','rillaboom','heatran','primarina','terrakion'}
    if active != ((previous - {'dragonite','terrakion'}) | {'salamence','sneasler'}):
        return
    changed = False
    for mon in previous-active:
        if slot['sets'].pop(mon,None) is not None:
            changed=True
    if {m.get('species') for m in profile.data['review'] if isinstance(m,dict)}==previous:
        profile.data['review']=[]
        changed=True
    if changed:
        profile.save()


class LiveService:
    def __init__(self, database='out/champions.db', state_directory='out/live', *, md_models=None, phone_practice=False, practice_review='standard'):
        from .data import build_database
        self.state_directory = Path(state_directory) if state_directory is not None else None
        profile = self.state_directory/'player-profile.json' if self.state_directory else None
        self.phone_practice=phone_practice
        if phone_practice and md_models is None:
            raise ValueError('Android practice requires the M-D models')
        if practice_review!='standard' and md_models is None:
            raise ValueError('Additional review requires the M-D models')
        self.planner = None
        if md_models is not None:
            from .md_live import PRACTICE_REVIEWS
            from .phone_practice import PhonePracticeAdvisor
            from .simulator.client import MD_FORMAT
            if practice_review not in PRACTICE_REVIEWS:
                raise ValueError('Unknown Android practice review')
            client = SimulatorClient(timeout=15, format=MD_FORMAT, live_md=True)
            try:
                build_database(database, client=client)
                self.advisor=PhonePracticeAdvisor(database,client,md_models,profile_path=profile)
                self.advisor.practice_review=practice_review
                if phone_practice:
                    self.advisor.learning=None
                self.advisor.enable_background_search()
                self.planner = self.advisor.planner
            except Exception:
                client.close()
                raise
        else:
            if not Path(database).is_file():
                build_database(database)
            self.advisor = LiveAdvisor(database, profile_path=profile)
        if self.state_directory:
            try:
                self.advisor.configure(json.loads((self.state_directory/'own-team.json').read_text(encoding='utf-8')))
            except (OSError, ValueError, TypeError, KeyError):
                pass
        if self.planner is None:
            try:
                from .live_planner import LivePlanner
                self.planner = LivePlanner(SimulatorClient(timeout=15), self.advisor.meta)
                self.advisor.planner = self.planner
            except (SimulatorError, OSError, ValueError) as error:
                print(f'Champions live analysis unavailable: {error}', flush=True)
        # Preserve only fresh, validated visible team information across a local
        # development restart. A subsequent new preview clears match knowledge.
        try:
            prior = json.loads((self.state_directory/'current.json').read_text(encoding='utf-8')) if self.state_directory else {}
            age = (datetime.now(timezone.utc)-datetime.fromisoformat(prior['captured_at'])).total_seconds()
            view = prior.get('observation', {})
            if not md_models and self.advisor.profile and not self.advisor.profile.data['review']:
                self.advisor.profile.data['review']=view.get('own_team',[])
                self.advisor.profile.save()
            if not phone_practice and prior.get('status') == 'live' and 0 <= age < 20 and view.get('phase') in ('battle', 'move_selection', 'target_selection'):
                self.advisor.configure({'own_team':[row['species'] for row in view.get('own_team',[])],
                    'opponent_team':view.get('opponent_team',[])},persist_team=False)
                self.advisor.phase = view['phase']
                self.advisor.match_has_begun = True
        except (OSError, ValueError, KeyError, TypeError):
            pass
        if md_models:
            retire_old_roster(self.advisor)
        try:
            from .icons import IconRecognizer
            registration = ({key for key,row in self.advisor.catalog.species.items() if row['registration']}
                            if md_models else None)
            self.advisor.icons = IconRecognizer(self.advisor.data['species'],registration=registration)
        except (ImportError, ValueError) as error:
            print(f'Preview icon recognition unavailable: {error}', flush=True)
        self.monitor = LiveMonitor(self.advisor, directory=self.state_directory or 'out/live')
        self.autoplay = None
        if phone_practice:
            self.monitor.manual_archive_root=self.monitor.directory/'recordings'
        elif md_models is not None:
            from .autoplay import RankedAutoplay
            self.autoplay = RankedAutoplay(self.monitor, self.advisor, 'out/live')
            self.monitor.manual_archive_root = self.autoplay.directory
        self.lock = RLock()
        self.overlay = None
        from .team_builder import TeamBuilder
        self.builder=TeamBuilder(self.advisor.data,self.advisor.meta)

    def target(self,payload):
        action=payload.get('action','save')
        if action not in ('save','confirm_built'):raise ValueError('Choose save or confirm_built')
        if action=='confirm_built' and payload.get('built_exactly') is not True:
            raise ValueError('Confirm that you have built these exact six sets before using them as your current team')
        with self.advisor.lock:profile_data=self.advisor.profile.summary(self.advisor.data)
        mode=payload.get('mode','box')
        if mode not in ('box','meta'):raise ValueError('Save a box or meta target')
        result=self.builder.build(profile_data,mode=mode,budget_vp=payload.get('budget_vp'),opponent_team=payload.get('opponent_team'),core=payload.get('core'))
        if not result['plans']:raise ValueError(result['message'])
        plan=next((row for row in result['plans'] if row['id']==payload.get('plan_id')),result['plans'][0])
        if payload.get('plan_id') and plan['id']!=payload['plan_id']:raise ValueError('The box or recommendation changed. Refresh and review the new team first.')
        if not self.planner:raise ValueError('Champions validator unavailable')
        validated=self.planner.client.validate(plan['export_text'])
        if not validated['valid']:raise ValueError('; '.join(validated['problems']))
        with self.advisor.lock:
            profile=self.advisor.profile
            profile.data['target_team']={'id':plan['id'],'name':plan['name'],'team':plan['team'],
                'status':'user_confirmed_built' if action=='confirm_built' else 'planned',
                'at':datetime.now(timezone.utc).isoformat(),'source':'box-constrained recommendation' if mode=='box' else 'public meta recommendation','mode':mode}
            profile.save()
            if action=='confirm_built':
                profile.select_team(plan['id'])
                self.advisor.reset()
                self.configure({'own_team_text':plan['export_text']})
            return {'status':profile.data['target_team']['status'],'target_team':profile.data['target_team']}

    def open_overlay(self, port):
        if self.overlay is None or self.overlay.poll() is not None:
            executable = Path(sys.executable)
            windowed = executable.with_name('pythonw.exe')
            self.overlay = subprocess.Popen([str(windowed if windowed.exists() else executable), '-m', 'kirlia', 'overlay', '--port', str(port)],
                                             creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        return {'opened': True}

    def check_openings(self, payload):
        from .live_planner import LivePlanner
        with SimulatorClient(timeout=30) as client:
            checked = client.validate(payload['own_team_text'])
            if not checked['valid']:
                raise ValueError(', '.join(checked['problems']))
            if len(checked['team']) != 6:
                raise ValueError('Supply a complete team of six')
            opponent, plans, commands = self.builder.opening_inputs(checked['team'],payload['opponent_team'])
            cells = client.request('opening-check',teams=[checked['team'],opponent],lineups=commands)
        for cell in cells:
            for field in ('actions','adverse_reply'):
                cell[field] = [LivePlanner.action_title(self.advisor,a) for a in cell[field]]
        # The actual opposing leads become visible before the player chooses a turn.
        def score(i):
            outcomes = [c['score'] for c in cells if c['own']==i]
            return .5*min(outcomes)+.5*sum(outcomes)/len(outcomes)
        return {'format':self.builder.library['format'], 'recommended':max(range(2),key=score),
                'own_plans':plans[0], 'opponent_plans':plans[1], 'cells':cells,
                'assumed_opponent':opponent}

    def configure(self, payload):
        if 'own_team_text' in payload:
            if not self.planner:
                raise ValueError('Champions validator unavailable; install the simulator before importing team text')
            if not isinstance(payload['own_team_text'], str):
                raise ValueError('Supply Showdown team text')
            validated = self.planner.client.validate(payload['own_team_text'])
            if not validated['valid']:
                raise ValueError('; '.join(validated['problems']))
            payload = {**payload, 'own_team': validated['team']}
        result = self.advisor.configure(payload)
        if hasattr(self.advisor,'manual_policy') and 'own_team' in payload:
            retire_old_roster(self.advisor)
        if self.state_directory and ('own_team_text' in payload or any(isinstance(entry, dict) and 'moves' in entry for entry in payload.get('own_team', [])) or payload.get('own_team') == []):
            self.state_directory.mkdir(parents=True, exist_ok=True)
            staging = self.state_directory/'own-team.json.tmp'
            staging.write_text(json.dumps({'own_team':list(self.advisor.imported_team.values())}), encoding='utf-8')
            staging.replace(self.state_directory/'own-team.json')
        return result

    def close(self):
        if self.autoplay:
            self.autoplay.stop(wait=True)
        self.monitor.close()
        if hasattr(self.advisor,'close_search'):
            self.advisor.close_search()
        if self.planner:
            self.planner.close()


class StudyService:
    def __init__(self, client=None):
        self.client = client or SimulatorClient()
        self.rng = {}
        self.lock = RLock()

    def create(self, teams, seed=1):
        if not isinstance(seed, int) or isinstance(seed, bool):
            raise ValueError("Seed must be an integer")
        with self.lock:
            if len(self.rng) >= 64:
                raise ValueError("Close a study battle before creating another")
            rng = random.Random(seed)
            state = self.client.create(teams, seed=[rng.randrange(65536) for _ in range(4)])
            session = state["session_id"]
            self.rng[session] = rng
            return self.client.view(session)

    def view(self, session):
        with self.lock:
            return self.client.view(session)

    def step(self, session, choice):
        with self.lock:
            if session not in self.rng:
                raise ValueError("Unknown study battle")
            state = self.client.state(session)
            if state["ended"]:
                raise ValueError("Battle has ended")
            own, other = state["players"]
            if own["choices"] and choice not in own["choices"]:
                raise ValueError("Select one of the currently legal joint actions")
            if not own["choices"] and choice is not None:
                raise ValueError("Your side is waiting; no action is required")
            rng = self.rng[session]
            rng_state = rng.getstate()
            try:
                opponent = rng.choice(other["choices"]) if other["choices"] else None
                self.client.step(session, [choice, opponent])
            except Exception:
                rng.setstate(rng_state)
                raise
            return self.client.view(session)

    def analyze(self, session, **budget):
        with self.lock:
            return recommend(self.client, session, **budget)

    def close_battle(self, session):
        with self.lock:
            self.client.close_battle(session)
            self.rng.pop(session, None)

    def close(self):
        self.client.close()


def handler_for(service):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def respond(self, status, data):
            raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(raw)

        def download_trace(self, ident, trace):
            with trace.open('rb') as file:
                size = fstat(file.fileno()).st_size
                compressed = trace.suffix == '.gz'
                extension = 'jsonl.gz' if compressed else 'jsonl'
                self.send_response(200)
                self.send_header('Content-Type', 'application/gzip' if compressed else 'application/x-ndjson')
                self.send_header('Content-Length', str(size))
                self.send_header('Content-Disposition', f'attachment; filename="{ident}.{extension}"')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('X-Content-Type-Options', 'nosniff')
                self.end_headers()
                while size:
                    chunk = file.read(min(size, 65536))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    size -= len(chunk)

        def do_GET(self):
            try:
                parsed = urlparse(self.path)
                if parsed.path == "/health":
                    self.respond(200, {'mode': 'live-phone', 'capture': 'android-adb', 'read_only': True} if isinstance(service, LiveService) else service.client.metadata)
                elif parsed.path == '/api/live' and isinstance(service, LiveService):
                    state = service.monitor.snapshot()
                    if service.autoplay:
                        state['autoplay'] = service.autoplay.summary()
                        state['loaded_six'] = [service.advisor.data['species'][mon]['name']
                                               for mon in list(service.advisor.imported_team)]
                    self.respond(200, state)
                elif parsed.path == '/api/live/log/latest' and isinstance(service, LiveService):
                    root = service.monitor.manual_archive_root or service.monitor.directory
                    recording = latest_completed_trace(root)
                    if recording is None:
                        self.respond(404, {'error': 'No completed battle log is available yet.'})
                        return
                    self.download_trace(*recording)
                elif parsed.path.startswith('/api/autoplay/log/') and isinstance(service, LiveService) and not getattr(service,'phone_practice',False):
                    from .autoplay import MATCH_FOLDER
                    ident = parsed.path.rsplit('/',1)[-1]
                    root = Path('out/live').resolve()
                    trace = trace_path(root/ident).resolve()
                    if not MATCH_FOLDER.fullmatch(ident) or not trace.is_relative_to(root) or not trace.is_file():
                        self.respond(404, {'error':'Training log unavailable'})
                        return
                    try:
                        self.download_trace(ident, trace)
                    except FileNotFoundError:
                        # A match may have finalized during the request.
                        trace = trace_path(root/ident).resolve()
                        if not trace.is_relative_to(root):
                            self.respond(404, {'error':'Training log unavailable'})
                            return
                        self.download_trace(ident, trace)
                elif parsed.path == '/api/live/practice' and isinstance(service, LiveService):
                    self.respond(200, practice_sheet() if service.autoplay or service.phone_practice else {})
                elif parsed.path == '/api/live/model' and isinstance(service, LiveService):
                    self.respond(200, {'backend':'Pokemon Showdown Champions' if service.planner else 'unavailable',
                        'meta':service.advisor.meta.metadata(), 'opponent_model':service.advisor.meta.replay_report,
                        'execution_model_id':getattr(service.advisor, 'model', {}).get('model_id'),
                        'simulator':service.planner.client.metadata if service.planner else None,
                        'learning':service.advisor.learning.status() if getattr(service.advisor,'learning',None) else None,
                        'manual_policies':getattr(service.advisor,'policy_status',None),
                        'live_policy':dict(mode='android-private-practice' if getattr(service,'phone_practice',False) else 'md-live',
                                           requires='Doubles preview or battle screen',
                                           max_personal_guards=1,review=getattr(service.advisor,'practice_review','standard'),
                                           verified=bool(getattr(service.advisor,'practice_context',None)),
                                           phone_input=bool(getattr(service,'autoplay',None)))
                                      if getattr(service.advisor,'live_md',False) else None,
                        'loaded_replay_model':bool(service.planner and service.planner.replay.model),
                        'tournament_model':service.planner.tournaments.metadata() if service.planner else {},
                        'loaded_tournament_model':bool(service.planner and service.planner.tournaments.model)})
                elif parsed.path=='/api/player' and isinstance(service,LiveService):
                    with service.advisor.lock:self.respond(200,service.advisor.profile.summary(service.advisor.data) if service.advisor.profile else {})
                elif parsed.path=='/api/player/catalog' and isinstance(service,LiveService):
                    self.respond(200,{kind:[{'id':row['id'],'name':row['name']} for row in service.advisor.data[kind].values()
                        if kind!='species' or row['format_legal'] and not row.get('isMega')] for kind in ('species','items','moves','abilities')})
                elif parsed.path == '/api/live/frame' and isinstance(service, LiveService):
                    raw = service.monitor.frame()
                    if not raw:
                        self.respond(503, {'error': 'No current Champions frame'})
                        return
                    self.send_response(200)
                    self.send_header('Content-Type', 'image/png')
                    self.send_header('Content-Length', str(len(raw)))
                    self.send_header('Cache-Control', 'no-store')
                    self.send_header('X-Content-Type-Options', 'nosniff')
                    self.end_headers()
                    self.wfile.write(raw)
                elif parsed.path == "/api/example":
                    self.respond(200, json.loads((UI_ROOT / "example-teams.json").read_text(encoding="utf-8-sig")))
                elif parsed.path == "/":
                    raw = (UI_ROOT / "index.html").read_bytes().replace(b'</body>', b'<script src="/live-ui.js"></script><script src="/player-ui.js"></script></body>')
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(raw)))
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.end_headers()
                    self.wfile.write(raw)
                elif parsed.path in ('/live-ui.js','/player-ui.js'):
                    raw = (UI_ROOT/parsed.path.lstrip('/')).read_bytes()
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/javascript; charset=utf-8')
                    self.send_header('Content-Length', str(len(raw)))
                    self.send_header('Cache-Control', 'no-store')
                    self.send_header('X-Content-Type-Options', 'nosniff')
                    self.end_headers()
                    self.wfile.write(raw)
                else:
                    if isinstance(service, LiveService):
                        self.respond(404, {'error': 'Unknown route'})
                        return
                    match = re.fullmatch(r"/api/battles/(battle-\d+)", parsed.path)
                    if not match:
                        self.respond(404, {"error": "Unknown route"})
                    else:
                        self.respond(200, service.view(match[1]))
            except (ValueError, SimulatorError) as error:
                self.respond(400, {"error": str(error)})

        def do_POST(self):
            try:
                # Local browser calls must come from this loopback application.
                origin = self.headers.get("Origin")
                port = self.server.server_address[1]
                if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                    self.respond(415, {"error": "Send application/json"})
                    return
                size = int(self.headers.get("Content-Length", "0"))
                if size < 1 or size > 1_048_576:
                    self.respond(413, {"error": "Invalid request size"})
                    return
                raw = self.rfile.read(size)
                if origin and origin not in (f"http://127.0.0.1:{port}", f"http://localhost:{port}"):
                    self.respond(403, {"error": "Cross-origin requests are not allowed"})
                    return
                payload = json.loads(raw)
                if not isinstance(payload, dict):
                    raise ValueError("Request body must be an object")
                if isinstance(service, LiveService):
                    if self.path == '/api/autoplay/stop':
                        if not service.autoplay:
                            raise ValueError('Autoplay is unavailable in this format')
                        service.autoplay.stop()
                        self.respond(200, service.autoplay.summary())
                        return
                    with service.lock:
                        autoplay = service.autoplay
                        running = autoplay and autoplay.summary()['active']
                        if running and self.path in ('/api/player/team','/api/player/scanning','/api/player/target',
                                                      '/api/live/connect','/api/live/configure','/api/live/reset',
                                                      '/api/autoplay/load-tested-team'):
                            raise ValueError('Stop autoplay before changing the team or capture state')
                        if self.path=='/api/player/inventory':
                            if not service.advisor.profile:raise ValueError('Player profile storage is unavailable')
                            source='user supplied inventory'
                            frame_id=payload.get('evidence_frame')
                            if frame_id is not None:
                                if not isinstance(frame_id,str) or not re.fullmatch('[a-f0-9]{16}',frame_id) or service.state_directory is None:raise ValueError('Use a captured account-frame identifier')
                                frame=service.state_directory.parent/'inventory-capture'/(frame_id+'.png')
                                if not frame.is_file() or frame.stat().st_size>16*1024*1024:raise ValueError('Account evidence frame is unavailable')
                                source='reviewed USB screenshot '+hashlib.sha256(frame.read_bytes()).hexdigest()[:16]
                            with service.advisor.lock:result=service.advisor.profile.inventory(payload,service.advisor.data,source)
                        elif self.path=='/api/player/team':
                            with service.advisor.lock:
                                service.advisor.profile.select_team(payload.get('team','default'))
                                service.advisor.reset();result=service.advisor.profile.summary(service.advisor.data)
                        elif self.path=='/api/team-builder':
                            with service.advisor.lock:profile=service.advisor.profile.summary(service.advisor.data)
                            result=service.builder.build(profile,mode=payload.get('mode','box'),budget_vp=payload.get('budget_vp'),include_trial=payload.get('include_trial',False),opponent_team=payload.get('opponent_team'),core=payload.get('core'))
                        elif self.path=='/api/player/target':
                            result=service.target(payload)
                        elif self.path=='/api/team-builder/openings':
                            result=service.check_openings(payload)
                        elif self.path=='/api/player/scanning':
                            if type(payload.get('enabled'))!=bool:raise ValueError('Supply enabled as a boolean')
                            with service.advisor.lock:
                                service.advisor.profile.data['scan_inventory']=payload['enabled']
                                service.advisor.profile.save()
                            result={'enabled':payload['enabled']}
                        elif self.path == '/api/live/connect':
                            result = service.monitor.start(payload.get('serial'))
                        elif self.path == '/api/live/disconnect':
                            if autoplay:
                                autoplay.stop(wait=True)
                            service.monitor.stop()
                            result = service.monitor.snapshot()
                        elif self.path == '/api/autoplay/start':
                            if not autoplay:
                                raise ValueError('Start the dashboard with the M-D model bundle to enable autoplay')
                            result = autoplay.start()
                        elif self.path == '/api/autoplay/load-tested-team':
                            if not autoplay and not service.phone_practice:
                                raise ValueError('Load the M-D dashboard first')
                            if service.monitor.snapshot().get('manual_match'):
                                raise ValueError('Finish the current game before replacing its six.')
                            result = service.configure({'own_team_text':practice_sheet()['paste']})
                        elif self.path == '/api/live/configure':
                            result = service.configure(payload)
                        elif self.path == '/api/live/reset':
                            service.advisor.reset()
                            with service.monitor.lock:
                                service.monitor.finish_manual('manual_reset')
                                service.monitor.latest.pop('observation',None)
                            result = {'reset': True}
                        elif self.path == '/api/live/window':
                            result = service.open_overlay(port)
                        else:
                            self.respond(404, {'error': 'Unknown route'})
                            return
                elif self.path == "/api/battles":
                    result = service.create(payload["teams"], payload.get("seed", 1))
                else:
                    match = re.fullmatch(r"/api/battles/(battle-\d+)/(step|analyze|close)", self.path)
                    if not match:
                        self.respond(404, {"error": "Unknown route"})
                        return
                    session, operation = match.groups()
                    if operation == "step":
                        result = service.step(session, payload.get("choice"))
                    elif operation == "analyze":
                        allowed = {key: payload[key] for key in ("candidates", "screen", "samples", "horizon") if key in payload}
                        result = service.analyze(session, **allowed)
                    else:
                        service.close_battle(session)
                        result = {"closed": True}
                self.respond(200, result)
            except (ValueError, TypeError, KeyError, OSError, SimulatorError) as error:
                self.respond(400, {"error": str(error)})

    return Handler


def create_server(port=8765, service=None):
    service = service or LiveService()
    return ThreadingHTTPServer(("127.0.0.1", port), handler_for(service)), service


def serve(port=8765, connect=False, md_models=None, *, phone_practice=False, practice_review='standard'):
    if phone_practice and not md_models:
        raise ValueError('Android practice requires M-D')
    directory='out/live/android-practice' if phone_practice else 'out/live/md-dashboard'
    md_service = LiveService('out/champions-md-live.db', directory, md_models=md_models,
                             phone_practice=phone_practice,practice_review=practice_review) if md_models else None
    server, service = create_server(port, md_service)
    print(f"Kirlia live match assistant: http://127.0.0.1:{server.server_address[1]}", flush=True)
    if connect:
        try:
            service.monitor.start()
        except (ValueError, OSError) as error:
            print(f'USB connection: {error}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        service.close()
