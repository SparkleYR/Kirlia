"""Apply the frozen M-D model to visible phone positions and simulator replies."""
from contextlib import closing
from collections import Counter
from functools import lru_cache
from concurrent.futures import ThreadPoolExecutor
from copy import copy, deepcopy
import json
import gzip
from pathlib import Path
import time

from .advisor import LiveAdvisor, identifier
from .form_identity import registered_source
from .battle_state import GUARDS
from .data import Catalog
from .engine.bundle import load_bundle
from .engine.corpus import execution_features
from .engine.field import read_field
from .engine.models import execution_logits, softmax
from .engine.teams import choose_four
from .live_planner import LivePlanner, rank_options
from .metagame import Metagame
from .ranked_layout import project
from .simulator import SimulatorError
from .simulator.client import MD_FORMAT, LIVE_MD_REVISION, REVISIONS
from .live_learning import MatchHistory, collect_reveals, plan_signals, team_modes
from . import manual_state
from .preview_validation import validate_preview


ACTIVE_PHASES = ('preview','battle','move_selection','target_selection','switch_selection','battle_animation')
PRACTICE_CONTEXT = 'verified-private-doubles'
PRACTICE_REVIEWS = ('standard','survival','switch-entry','winpath','broader')


class MDAdvisor(LiveAdvisor):
    manual_policy = False
    learning = None
    live_md = False
    preview_cache = None
    practice_context = None
    practice_review = 'standard'

    def __init__(self, database, client, models, icons=None, profile_path=None, *,
                 experimental_first_entry_coverage=False):
        with closing(Catalog(database)) as data:
            expected = (client.metadata["format"], client.metadata["revision"])
            export_sha = data.metadata["export_sha256"]
            if (data.metadata["format_id"], data.metadata["source_revision"]) != expected:
                raise ValueError("Live catalog and simulator use different formats or source revisions")
        super().__init__(database, icons=icons, profile_path=profile_path)
        self.catalog, self.model, _ = load_bundle(models)
        if self.catalog.rules.regulation != "M-D" or self.catalog.rules.sheet_mode != "closed":
            raise ValueError("Expected a closed-sheet M-D bundle")
        self.live_md = expected == (MD_FORMAT, LIVE_MD_REVISION)
        # The sorted static exports match between these two pins. Preserve the
        # historical bundle identity and require the audited live export.
        if self.live_md:
            if (self.catalog.revision != REVISIONS[MD_FORMAT] or
                    self.catalog.checksum != '53c44fdb452eb477e16ee832c21b708c4fd57da7ad0efdf41f66321dba077af3' or
                    export_sha != '55d07552e503ed22a190f6d567a721e24bde64770b79c73845227f7fca8d2085'):
                raise ValueError("Unsupported M-D live catalog and model combination")
        elif self.catalog.revision != client.metadata["revision"]:
            raise ValueError("M-D model and live simulator use different source revisions")
        # The previous season's usage and correlated sets have a distinct scope.
        self.meta = Metagame(format_id=client.format)
        self.planner = MDPlanner(client, self.meta, self.catalog, self.model,
                                 experimental_first_entry_coverage=experimental_first_entry_coverage)
        self.learning = MatchHistory(Path(profile_path).with_name('md-observations.json')) if self.live_md and profile_path else None
        self.meta.replay_report = {**self.planner.tournaments.metadata(), 'model_id':self.model['model_id'],
            'weights':'Relative reply weights from execution, registrations, revealed moves and board pressure'}
        self.policy_status = client.request("policy-status")
        self.search_worker = None
        self.pending_search = None
        self.match_generation = 0
        if self.live_md:
            self.ledger.practice_guards = True

    def reset(self):
        super().reset()
        self.practice_context = None
        if getattr(self,'live_md',False):
            self.ledger.practice_guards = True
        self.match_reveals = set()
        self.match_generation = getattr(self,'match_generation',0)+1

    def _apply_practice_scope(self, view):
        if getattr(self,'live_md',False) and view.get('phase') in ACTIVE_PHASES and not getattr(self,'singles',False):
            self.practice_context = PRACTICE_CONTEXT
            self.ledger.practice_guards = True
            view['practice_context'] = PRACTICE_CONTEXT
        else:
            self.practice_context = None
            self.ledger.practice_guards = False
            view['practice_context'] = None
        return view

    def enable_background_search(self):
        self.search_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix='ranked-search')

    def close_search(self):
        if self.search_worker:
            self.search_worker.shutdown(wait=True, cancel_futures=True)

    @staticmethod
    def decision_state(state):
        # Keep the numerical HP and remove only cosmetic OCR formatting.
        # "≈100% (bar)" -> "100%" must not restart a running search.
        return {**{k:v for k,v in state.items() if k!='effect_evidence'},'pokemon':{side:{name:{k:v for k,v in mon.items() if k!='health'}
                        for name,mon in mons.items()} for side,mons in state.get('pokemon',{}).items()}}

    def position_key(self):
        # Menu ownership, PP reads and target labels can change inside one
        # decision. Board changes, a fresh clock or a new match invalidate it.
        exhausted=sorted((mon,move) for mon,entry in self.known['own'].items()
                         for move,pp in entry.get('move_pp',{}).items() if pp==0)
        facts = [self.ledger.slots,self.decision_state(self.ledger.snapshot()),self.unresolved,exhausted]
        if self.live_md:
            facts.extend([self.opponent_team,self.brought,
                          [(side,mon,r.get('item'),r.get('ability'),r.get('moves'))
                           for side,records in self.known.items() for mon,r in sorted(records.items())]])
        return (self.manual_policy,self.match_generation,self.decision_epoch,self.ledger.turn,
                json.dumps(facts,sort_keys=True))

    def remember_plan(self, view, key):
        rows = view.get('suggestions',[])
        if rows and (rows[0].get('plan_kind')=='joint' or
                     rows[0].get('plan_kind')=='damage_only' and not self.decision_plan):
            self.decision_plan = (key,time.monotonic(),deepcopy(rows),
                {field:deepcopy(view[field]) for field in ('opponent_options','damage_estimates',
                 'speed_estimates','analysis','opponent_model') if field in view})

    def menu_reference(self, view):
        if self.live_md and view.get('controls',{}).get('seconds_remaining') == 0:
            self.decision_plan = None
            view['suggestions'] = []
            return
        phase = view.get('phase')
        if phase not in ('battle','move_selection','target_selection','battle_animation'):
            return
        key = self.position_key()
        choice = view.get('controls',{}).get('choice')
        if choice in ('fight_or_switch','move_selection','target_selection'):
            self.remember_plan(view,key)
        if not self.decision_plan:
            return
        saved,when,rows,context = self.decision_plan
        age = time.monotonic()-when
        if saved!=key or age>90 or any(r.get('moves_conflict') for r in self.known['own'].values()):
            self.decision_plan = None
            return
        if (self.ledger.resolving or view.get('controls',{}).get('server_selected_move')
                or view.get('ranked_controls',{}).get('kind')=='resolving' or
                (not choice and age>4 and not (self.manual_policy and self.ledger.turn and age<50))):
            return
        current = view.get('suggestions',[])
        if current and (current[0].get('plan_kind')=='joint' or rows[0].get('plan_kind')!='joint'):
            return
        if rows[0].get('plan_kind')=='damage_only' and view.get('selecting'):
            rows=[row for row in rows if any(action.get('actor')==view['selecting'] and (
                phase!='target_selection' or action.get('move') in view.get('visible_moves',[]))
                for action in row.get('actions',[]))]
            if not rows:
                return
        view['decision_reference'] = deepcopy(rows)
        if not current:
            view['reference_context'] = deepcopy(context)

    def battle_advice(self, result):
        if getattr(self,'live_md',False) and not getattr(self,'singles',False):
            self.practice_context = PRACTICE_CONTEXT
            self.ledger.practice_guards = True
        if self.manual_policy:
            manual_state.pending_slot(self,result)
            if result['phase']=='target_selection' and self.decision_plan:
                return
        if not self.search_worker:
            return super().battle_advice(result)
        active = result['active']
        self.threats(result, [m['species'] for m in active['own']], [m['species'] for m in active['opponent']])
        if self.pending_search:
            _, future = self.pending_search
            pending = getattr(self,'pending_position',None)
            if (pending is not None and pending==self.position_key() and future.done() and
                    not future.cancelled() and future.exception() is None and not self.decision_plan):
                self.remember_plan(future.result(),pending)
        if not all(active.values()) or (result['phase'] in ('target_selection','move_selection') and not result['selecting']):
            return
        if self.manual_policy and result['phase']=='target_selection':
            return
        target = result['phase']=='target_selection'
        # Positive PP readouts fluctuate on the animated menu. Recompute
        # only for a change in availability, not every recognized counter.
        def facts(record):
            return {k:(sorted(move for move,pp in v.items() if pp==0) if k=='move_pp' and self.manual_policy else v)
                    for k,v in record.items() if k in ('moves','ability','item','nature','evs','move_pp','moves_conflict')
                    and not (self.manual_policy and k=='move_pp' and all(v.values()))}
        state=self.decision_state(result['battle_state']) if self.manual_policy else result['battle_state']
        signature = json.dumps([self.manual_policy,self.match_generation,self.decision_epoch,state, self.brought,result.get('unknown_slot'),
            [[(m['species'],m.get('hp')) for m in side] for side in active.values()],
            [[(mon,facts(record))
              for mon,record in side.items()] for side in self.known.values()],
            self.opponent_team, result['selecting'] if target or any(len(s)<2 for s in active.values()) else None,
            result['visible_moves'] if target else None],sort_keys=True)
        if self.pending_search:
            key, future = self.pending_search
            if future.done() and key == signature:
                try:
                    computed = future.result()
                except Exception as error:
                    self.pending_search = None
                    result['analysis']={'status':'unavailable','error':str(error),'backend':'Pokémon Showdown Champions'}
                    result['warnings'].append({'level':'warning','text':f'Battle search failed: {error}'})
                    return
                for field in ('analysis','warnings','suggestions','opponent_options','opponent_model','limits','damage_estimates','speed_estimates'):
                    if field in computed:
                        result[field] = deepcopy(computed[field])
                return
            busy = not future.done()
        else:
            busy = False
        if not busy:
            frozen = copy(self)
            for key in ('ledger','known','brought','own_team','opponent_team'):
                setattr(frozen,key,deepcopy(getattr(self,key)))
            def search(position):
                self.planner.analyze(frozen,position)
                return position
            self.pending_position = self.position_key()
            self.pending_search = signature, self.search_worker.submit(search,deepcopy(result))
        result['analysis'] = {'status':'searching','backend':'Pokémon Showdown Champions'}

    def observe_manual_events(self,ocr):
        with self.lock:
            if self.ledger.practice_guards and 'guard_epoch' in ocr:
                self.ledger.observe_capture_epoch(ocr['guard_epoch'])
            changed = self.observe_events(ocr,manual=True)
            collect_reveals(self,ocr)
            return changed

    def observe_manual(self, ocr, image=None):
        with self.lock:
            if self.ledger.practice_guards and 'guard_epoch' in ocr:
                self.ledger.observe_capture_epoch(ocr['guard_epoch'])
            self.manual_policy = True
            try:
                view = self.observe_stream(ocr, image)
                collect_reveals(self,ocr)
                return view
            finally:
                self.manual_policy = False

    def observe_stream(self, ocr, image=None):
        with self.lock:
            observation = super().observe_stream(ocr, image)
            observation["ranked_controls"] = project(self, ocr, image, observation,
                manual_preview=self.manual_policy and not self.singles and observation['phase']=='preview')
            screen = observation['ranked_controls']
            if self.manual_policy and not self.singles and observation['phase']=='switch_selection':
                manual_state.switch_advice(self,observation,self.lines(ocr))
            elif observation['phase']!='battle_animation':
                self.party_rows = {}
            if screen['kind']=='preview' and len(screen['picked'])==4 and screen.get('count') in (4,None):
                rows = {**self.preview_own_slots, **screen['rows']}
                if all(i in rows for i in screen['picked']) and len({rows[i] for i in screen['picked']})==4:
                    self.brought = [rows[i] for i in screen['picked']]
                    if self.manual_policy:
                        for mon in self.brought:
                            self.ledger.mon('own',mon)
                elif self.manual_policy:
                    self.brought = []
            elif self.manual_policy and screen['kind']=='preview' and screen.get('count') in (0,1,2,3):
                self.brought = []
            self.menu_reference(observation)
            if self.live_md and not self.singles and observation['phase'] in ('battle','move_selection','switch_selection'):
                mons = [row['species'] for row in observation['active']['opponent'] if row.get('species')]
                if mons:
                    observation['team_reads'] = self.planner.team_reads(self,mons)
                    observation['team_modes'] = team_modes(observation['team_reads'])
            if self.manual_policy:
                observation['brought']=list(self.brought)
                # Keep alternatives for post-game review only.
                for field in ('suggestions','decision_reference'):
                    rows = observation.get(field,[])
                    if len(rows)>1:
                        observation.setdefault('analysis',{})['alternatives'] = rows[1:]
                        observation[field] = rows[:1]
                review=observation.get('analysis',{})
                if observation.get('suggestions'):
                    review['recommendations'] = [*observation['suggestions'], *review.get('alternatives',[])][:3]
                if observation.get('suggestions'):
                    observation.pop('decision_reference',None)
                if observation.get('reference_context'):
                    observation['opponent_model'] = observation['reference_context'].get('opponent_model',{})
            if self.manual_policy and observation.get('unknown_slot'):
                info=observation['unknown_slot']
                observation['active']['opponent'].insert(info['slot'],dict(
                    name=info['label']+' · unconfirmed',slot=info['slot'],species=None,
                    hp=info.get('hp'),types=[],source='unconfirmed nickname'))
            return self._apply_practice_scope(observation)

    def learned_preview(self, own, foe):
        if not self.policy_status['ready']:
            raise ValueError(self.policy_status['reason'])
        if len(set(foe)) != 6:
            raise ValueError('Waiting for six opposing species')
        if self.imported_team and set(own)!=set(self.imported_team):
            raise ValueError('Load the current team in Kirlia')
        sets = []
        for mon in own:
            record = self.known['own'].get(mon,{})
            if (len(record.get('moves',[]))!=4 or not record.get('ability') or
                    not record.get('nature') or 'evs' not in record or record.get('moves_conflict')):
                raise ValueError('Load all six sets with moves, abilities, natures and stat points')
            sets.append(dict(species=mon, **{k:record.get(k) for k in ('item','ability','nature','evs','moves')}))
        key = json.dumps([sets,foe],sort_keys=True)
        if not self.preview_cache or self.preview_cache[0]!=key:
            plan = self.planner.client.request('policy-preview',own=sets,foe=foe,include_all=True)
            plan = validate_preview(self,foe,plan)
            self.preview_cache = key,plan
        return deepcopy(self.preview_cache[1])

    def preview_advice(self, result):
        own = self.own_team
        foe = self.opponent_team
        if self.live_md and len(set(foe))==6:
            result['team_reads'] = self.planner.team_reads(self,foe)
            result['team_modes'] = team_modes(result['team_reads'])
        if self.manual_policy and not set(self.preview_own_slots.values()).issubset(own):
            result['warnings'].append({'level':'info','text':'Reading your six. A visible Pokémon differs from the loaded roster.'})
            return
        if len(set(own)) != 6 or len(set(foe)) < 4:
            if self.icons is None or getattr(self.icons,'missing',None):
                result['warnings'].append({'level':'warning','text':'Preview portraits are missing. Run python tools/setup_live.py and restart Kirlia.'})
                return
            missing = [str(i+1) for i in range(6) if self.preview_foe_slots.get(i,(None,0))[1]<2]
            detail = 'Checking opposing portraits in rows '+', '.join(missing)+'.' if missing else 'Checking your roster.'
            result["warnings"].append({"level": "info", "text": f"Reading preview. Identified {len(set(foe))}/6 opposing Pokémon. {detail}"})
            return
        sets = [{"species": mon, "moves": self.known["own"].get(mon, {}).get("moves", [])} for mon in own]
        comparison = None
        if self.manual_policy:
            try:
                comparison = self.learned_preview(own,foe)
            except (SimulatorError, OSError, ValueError) as error:
                result['warnings'].append({'level':'info','text':f'Self-play preview unavailable. {error}'})
        if comparison is None:
            try:
                comparison = choose_four(self.catalog, sets, foe, "closed", self.model, limit=3, partial_preview=True)
            except ValueError as error:
                result["warnings"].append({"level": "info", "text": f"M-D preview unavailable: {error}"})
                return
            if self.manual_policy:
                comparison['score_kind']='Preview fallback · '+comparison['score_kind']
        result["preview_engine"] = comparison
        result["model_id"] = comparison.get('policy',{}).get('id',self.model["model_id"])
        if len(foe)<6:
            result["warnings"].append({"level":"warning","text":f"Preview ranking covers the {len(foe)} visible opponents. The remaining slots can change the best four."})
        for choice in comparison["alternatives"]:
            lead = " + ".join(self.data["species"][mon]["name"] for mon in choice["lead"])
            back = " + ".join(self.data["species"][mon]["name"] for mon in choice["reserve"])
            result["suggestions"].append({"title": f"Lead {lead}", "why": f"Bring {back} in reserve.",
                                          "preview_risk":choice.get('preview_risk'),"preview_reasons":choice.get('preview_reasons',[]),
                                          "basis": comparison["score_kind"], "score":choice["expected_score"],
                                          "command":choice["command"],"plan_kind":"preview"})
        rank_options(result["suggestions"])


class MDField:
    """Only observations constrain a closed sheet. Preview partners change its prior."""
    def __init__(self, catalog, *, live=False):
        self.model = read_field(catalog)
        self.catalog = catalog
        self.live = live
        path=Path(__file__).with_name('resources')/'md-opponent-evidence.json.gz'
        self.public=json.loads(gzip.decompress(path.read_bytes())) if path.is_file() else {}
        if self.public and (self.public['regulation'],self.public['patch'],self.public['catalog'])!=('M-D',catalog.rules.patch,catalog.checksum):
            raise ValueError('Incompatible public opponent evidence')
        top_sheets = self.public.get('top_sheets',[])
        if live:
            from .live_learning import load_registrations
            self.model, self.registrations = load_registrations(self.model)
            top_sheets = []
        self.top=Counter(row for team in top_sheets for row in map(tuple,team))
        self.top_rows={}
        for team in top_sheets:
            for row in team:
                self.top_rows.setdefault(row[0],[]).append((row[1:],[x[0] for x in team if x[0]!=row[0]],1))
        self.counts, self.moves = {}, {}
        for mon, rows in self.model['sheets'].items():
            self.counts[mon] = sum(n for _,_,n in rows)
            self.moves[mon] = counts = Counter()
            for signature,_,n in rows:
                for move in signature[3:]:
                    counts[move] += n

    def metadata(self):
        return dict(regulation='M-D', **{k:self.model[k] for k in ('teams','cutoff','patch')},
                    top_tournament_teams=self.model.get('top_eight',self.public.get('unique_top_teams',0)),
                    public_replay_games=self.public.get('games',0),public_move_executions=self.public.get('actions',0),
                    current_event_ids=self.model.get('event_ids',self.public.get('event_ids',[])))

    def frequency(self, mon, move):
        if mon in self.counts:
            return self.moves[mon][move]/self.counts[mon]

    def candidates(self, mon, record, partners, form=None):
        return self._compatible(mon, frozenset(record.get('moves',())), record.get('item'),
                                None if form else record.get('ability'), frozenset(partners), form,
                                frozenset(record.get('excluded_items',())))

    @lru_cache(maxsize=512)
    def _compatible(self, mon, revealed, item, ability, partners, form, excluded):
        if self.live:
            from .live_learning import infer_build
            stones = self.catalog.species[form]['required_items'] if form else None
            return infer_build(self.registrations.get(mon,()),partners,revealed,item,ability,stones,excluded)
        # Very sparse sheets inform the weights but don't lock all worlds to a set.
        if self.counts.get(mon,0)+len(self.top_rows.get(mon,()))<12:
            return ()
        weights = Counter()
        for signature, others, n in self.model['sheets'].get(mon,[])+self.top_rows.get(mon,[]):
            if item and item!=signature[1] or ability and ability!=signature[0]:
                continue
            if revealed.issubset(signature[3:]):
                weights[tuple(signature)] += n*self.model['factor']**len(partners.intersection(others)) * (1+min(2,.35*self.top[(mon,*signature)]))
        return tuple(dict(ability=s[0],item=s[1],nature=s[2],moves=s[3:],weight=w,md=True)
                     for s,w in weights.most_common())


class MDPlanner(LivePlanner):
    def __init__(self, client, meta, catalog, model, *, experimental_first_entry_coverage=False):
        super().__init__(client, meta, experimental_first_entry_coverage=experimental_first_entry_coverage)
        self.catalog, self.model = catalog, model
        self.tournaments = MDField(catalog, live=getattr(client,'live_md',False))
        self.replay.model = {}

    @staticmethod
    def observed_record(advisor, mon, base):
        records = advisor.known['opponent']
        record = records.get(mon, records.get(base,{}))
        excluded = {v['item'] for k,v in records.items() if k not in (mon,base) and v.get('item')}
        return dict(record,excluded_items=excluded)

    def team_reads(self, advisor, roster):
        reads = []
        for mon in dict.fromkeys([*roster,*advisor.opponent_team]):
            base = registered_source(advisor,mon)
            if mon in advisor.ledger.forms['opponent']:
                continue
            record = self.observed_record(advisor,mon,base)
            builds = self.tournaments.candidates(base,record,advisor.opponent_team,form=mon if base!=mon else None)
            if not builds or base!=mon:
                continue
            focus, evidence = builds[0]['focus'],builds[0]['evidence']
            read = dict(species=mon,name=advisor.data['species'][mon]['name'],evidence=evidence)
            active_item = advisor.ledger.mons['opponent'].get(mon,{}).get('item_active') is not False
            if 'item' in focus and not record.get('item') and active_item:
                item = advisor.data['items'][focus['item']]
                read['item'] = item['name']
            if (record.get('item') or 'item' in focus) and active_item:
                item = advisor.data['items'][record.get('item') or focus['item']]
                form = item.get('megaStone',{}).get(read['name'])
                if form and not advisor.ledger.forms['opponent']:
                    mega = advisor.data['species'][identifier(form)]
                    read.update(mega=form, mega_ability=mega['abilities']['0'], base_speed=mega['baseStats']['spe'])
            if 'ability' in focus and not record.get('ability'):
                read['ability'] = advisor.data['abilities'][focus['ability']]['name']
            read['signals'] = [s for s in plan_signals(builds,advisor.data['moves'],advisor.data['abilities'])
                               if s not in (read.get('ability'),read.get('mega_ability'))]
            if read['signals'] or 'mega' in read or 'item' in read or 'ability' in read:
                reads.append(read)
        # Two partial cores can favor the same item. Reserve it for the
        # better-supported holder before showing or sampling either build.
        holders = {}
        for read in reads:
            if 'item' not in read:
                continue
            key = read['item']
            score = read['evidence']['item_matches']
            prior = holders.get(key)
            if not prior or score > prior['evidence']['item_matches']:
                holders[key] = read
        for read in reads:
            if 'item' in read and holders[read['item']] is not read:
                for key in ('item','mega','mega_ability','base_speed'):
                    read.pop(key,None)
        return [r for r in reads if r['species'] in roster and
                (r['signals'] or 'item' in r or 'ability' in r or 'mega' in r)]

    def matching_teams(self, advisor):
        # A recognizable six often has multiple Mega stones. Keep the sets
        # together and let the simulator enforce one evolution per side.
        teams = self.tournaments.model['exact'].get(frozenset(advisor.opponent_team),())
        if not teams:
            return []
        compatible = {}
        for base in advisor.opponent_team:
            mon = advisor.ledger.forms['opponent'].get(base,base)
            record = self.observed_record(advisor,mon,base)
            builds = self.tournaments.candidates(base,record,advisor.opponent_team,mon if mon!=base else None)
            compatible[base] = {(r['ability'],r['item'],r['nature'],*r['moves']) for r in builds}
        return [team for placed,team in sorted(teams,key=lambda x:not x[0])
                if all(sig in compatible[mon] for mon,sig in team.items())]

    def tactical_build(self, advisor, mon, record, active, submitted):
        """Sample one plausible counter to the moves available on this board."""
        own_moves = [advisor.data['moves'][move]
                     for row in active['own']
                     for move in advisor.known['own'].get(row['species'], {}).get('moves', ())
                     if move in advisor.data['moves']]
        threats = []
        if any(move.get('priority', 0) > 0 and move['category'] != 'Status' for move in own_moves):
            threats.append('quickguard')
        if any(move.get('target') in ('allAdjacent', 'allAdjacentFoes') and move['category'] != 'Status'
               for move in own_moves):
            threats.append('wideguard')
        state = advisor.ledger.mon('opponent', mon)
        if state.get('active_turns') == 0 or state.get('awaiting_first_action'):
            threats.extend(('firstimpression', 'fakeout'))
        base = registered_source(advisor, mon)
        required_stones = self.catalog.species[mon]['required_items'] if base != mon else None
        revealed = frozenset(record.get('moves', ()))
        kept = revealed | (set(threats) & set(submitted.get('moves', ())))
        from .live_learning import infer_build

        for move in advisor.legal_moves(mon, threats):
            if move in kept or len(kept) >= 4:
                continue
            # Strong item and ability reads still constrain this set. For an
            # evolved foe the evidence supplies its base ability instead.
            candidates = infer_build(self.tournaments.registrations.get(base, ()),
                set(advisor.opponent_team), kept | {move},
                record.get('item') or submitted.get('item'),
                (record.get('ability') or submitted.get('ability')) if base == mon else None,
                required_stones, record.get('excluded_items', ()))
            if candidates:
                return candidates[0], move
        return submitted, None

    def predictions(self, advisor, mon, active):
        form = self.catalog.species.get(mon)
        if not form:
            return {}
        candidates = sorted(set(form["moves"] or self.catalog.species.get(registered_source(advisor,mon), {}).get("moves", ())))
        candidates = advisor.legal_moves(mon, candidates)
        if not candidates:
            return {}
        ledger = advisor.ledger.mon("opponent", mon)
        turn = max(1, advisor.ledger.turn)
        status = ledger.get("status")
        hp = next((member.get("hp") for member in active["opponent"] if member["species"] == mon), None)
        faced = [member["species"] for member in active["own"]]
        species = advisor.current_species('opponent',mon)
        base = registered_source(advisor,mon)
        record = self.observed_record(advisor,mon,base)
        revealed = record.get("moves", ())
        if len(revealed)>=4:
            candidates = [m for m in candidates if m in revealed]
        if not candidates:
            return {}
        slot = {"species": mon, "opponents": sorted(faced), "status": [status] if status else [],
                "candidates": candidates,
                "features": [execution_features(self.catalog, move, mon, turn,
                                                hp if hp is not None else .5, len(faced), revealed)
                             for move in candidates]}
        scores = execution_logits(self.model["execution"], {"turn": turn}, slot, self.model["execution_mode"])
        # A set inclusion rate and a replay action rate have different denominators.
        # Blend relative support, then value a hit against the exposed targets.
        field = self.tournaments
        sets = field.candidates(base,record,advisor.opponent_team,form=mon if base!=mon else None)
        mass = sum(s['weight'] for s in sets)
        support = Counter()
        for s in sets:
            for move in s['moves']:
                support[move] += s['weight']/mass
        weather = (advisor.ledger.field.get('weather') or {}).get('id')
        public=field.public.get('moves',{}).get(mon,{}) or field.public.get('moves',{}).get(base,{})
        context=Counter()
        for type_ in {t for m in faced for t in advisor.data['species'][m]['types']}:
            context.update(field.public.get('type_context',{}).get(mon+':'+type_,{}))
        public_count,context_count=sum(public.values()),sum(context.values())
        stats = species['baseStats']
        history = getattr(advisor,'learning',None)
        counts = history.moves.get(mon,{}) if history else {}
        weights = {}
        for move,p in zip(candidates, softmax(scores,self.model['temperature'])):
            info = advisor.data['moves'][move]
            if move in ('fakeout','firstimpression') and ledger['active_turns']:
                continue
            if record.get('move_pp',{}).get(move)==0:
                continue
            rate = field.frequency(base,move) or 0
            prior = .75*support[move]+.25*rate if sets else rate*min(1,field.counts.get(base,0)/12)
            w = .002 + (.45 if sets else 1)*p + .24*prior
            w += .16*public.get(move,0)/(public_count+16) + .12*context[move]/(context_count+20)
            # Small, bounded support for moves witnessed in completed games.
            w += .10*counts.get(move,0)/(sum(counts.values())+12)
            if move in revealed:
                w = max(.30,w)
            if info['category']=='Status':
                if ledger['volatiles'].get('taunt'):
                    continue
                if move=='protect' and ledger.get('protect_chain'):
                    w /= 3
            else:
                stat = 'atk' if info['category']=='Physical' else 'spa'
                power, kind = info.get('basePower',0) or 60, info['type']
                if move=='weatherball' and weather:
                    kind = {'sunnyday':'Fire','raindance':'Water','snow':'Ice','sandstorm':'Rock'}.get(weather,kind)
                    power = 100
                if weather in ('sunnyday','raindance') and kind in ('Fire','Water'):
                    power *= 1.5 if (kind=='Fire')==(weather=='sunnyday') else .5
                power *= (stats[stat]/max(stats['atk'],stats['spa']))**2
                if kind in species['types']:
                    power *= 1.5
                pressure = max((power * advisor.effectiveness(kind,advisor.current_species('own',t['species'])) /
                                max(.25,t.get('hp') or 1) for t in active['own']),default=100)
                w *= min(3.5,.12+pressure/130)
                if move=='fakeout':
                    w = max(w,prior*.35)
            weights[move] = w
        total = sum(weights.values())
        return {m:w/total for m,w in weights.items()}

    def analyze(self, advisor, result):
        super().analyze(advisor, result)
        analysis = result["analysis"]
        analysis.update(model_id=self.model["model_id"], regulation="M-D",
                        opponent_model="M-D sets and observed moves weighted for the current targets. Reply weights are uncalibrated.")
        result['opponent_model'] = dict(self.meta.replay_report)
        if getattr(advisor,'learning',None):
            analysis['learning'] = advisor.learning.status()
        for row in result.get("opponent_options", []):
            mon = row['species']
            base = registered_source(advisor,mon)
            row['registrations'] = n = self.tournaments.counts.get(base,0)
            row['basis'] = row['set_model'] = f'M-D registrations for {base} ({n} sets). Frequencies include all builds.'
            row['action_model'] = analysis["opponent_model"]
            if self.tournaments.live:
                record = self.observed_record(advisor,mon,base)
                builds = self.tournaments.candidates(base,record,advisor.opponent_team,form=mon if base!=mon else None)
                if builds and 'item' not in builds[0]['focus'] and not record.get('item') and base==mon and advisor.ledger.mon('opponent',mon).get('item_active') is not False:
                    items = Counter()
                    for build in builds:
                        items[build['item']] += build['weight']
                    row['item_hypotheses'] = [dict(name=advisor.data['items'][item]['name'],weight=weight/sum(items.values()))
                                              for item,weight in items.most_common(3)]
            weights = self.predictions(advisor,mon,result['active'])
            row['moves'] = sorted((m for m in row['moves'] if m['id'] in weights),
                                  key=lambda m:-weights[m['id']])
            for m in row['moves']:
                m['model_weight'] = weights[m['id']]
                m['set_frequency'] = self.tournaments.frequency(base,m['id'])
        if advisor.manual_policy and result.get('suggestions'):
            self.flag_return_hit(advisor,result)

    @staticmethod
    def flag_return_hit(advisor,result):
        # A faster attacker can still be knocked out if its target survives
        # or the partner protects. Show one revealed risk alongside the plan.
        plan = result['suggestions'][0]
        exposed = {a['actor'] for a in plan.get('actions',[]) if a.get('move') and a['move'] not in GUARDS}
        hp = {m['species']:m.get('hp') for m in result['active']['own']}
        revealed = {(r['species'],m['id']) for r in result['opponent_options']
                    for m in r['moves'] if m.get('revealed')}
        for d in result.get('damage_estimates',[]):
            target,move = d['target'],d['move']
            if (d['side']!=1 or not d.get('available') or target not in exposed or not hp.get(target)
                    or d['min']<hp[target] or (d['actor'],move) not in revealed):
                continue
            name = advisor.data['moves'][move]['name']
            attacker = advisor.data['species'][d['actor']]['name']
            defender = advisor.data['species'][target]['name']
            if name not in plan['why']:
                plan['why'] += (f" If {attacker} gets to attack, its revealed {name} can KO {defender} "
                                f"({d['min']:.0%}–{d['max']:.0%} damage against {hp[target]:.0%} HP).")
            break
