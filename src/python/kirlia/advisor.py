"""Conservative screen observations, effect ledger and Champions analysis."""
from contextlib import closing
from copy import deepcopy
from difflib import SequenceMatcher
from .matchups import MatchupEngine
import json
from pathlib import Path
import re
import sqlite3
import time
from threading import RLock
import unicodedata
from .battle_state import BattleLedger, MAJOR, STAT_NAMES
from .form_identity import registered_source
from .metagame import Metagame
from .match_recording import result_outcome
from .player import PlayerProfile, STATIC_FIELDS


def identifier(text):
    return re.sub('[^a-z0-9]', '', unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower())


class LiveAdvisor:
    def __init__(self, database='out/champions.db', icons=None, planner=None, profile_path=None):
        with closing(sqlite3.connect(Path(database).resolve().as_uri()+'?mode=ro', uri=True)) as connection:
            self.data = {kind: {row['id']: row for (raw,) in connection.execute(f'SELECT data_json FROM {kind}')
                               for row in [json.loads(raw)]}
                         for kind in ('species', 'moves', 'items', 'abilities', 'type_chart', 'natures')}
        self.icons = icons
        self.names = {kind: sorted(((identifier(row['name']), row) for row in self.data[kind].values()),
                                   key=lambda pair: -len(pair[0])) for kind in ('species','moves','items','abilities')}
        self.meta = Metagame()
        self.planner = planner
        self.lock = RLock()
        self.profile = PlayerProfile(profile_path) if profile_path else None
        if self.profile:
            from .inventory import InventoryScanner
            self.inventory=InventoryScanner(self)
        self.reset()

    def reset(self):
        with self.lock:
            self.imported_team = deepcopy(getattr(self, 'imported_team', {}))
            self.own_team = list(self.imported_team)
            self.opponent_team = []
            self.known = {'own': deepcopy(self.imported_team), 'opponent': {}}
            self.events = []
            self.event_keys = set()
            self.stream_visible = set()
            self.phase = 'unknown'
            self.match_has_begun = False
            self.last_active = None
            self.last_active_epoch = None
            self.last_active_at = 0
            self.previous_preview = False
            self.preview_mode = ''
            self.singles = False
            self.preview_own_slots = {}
            self.preview_foe_candidate = None
            self.preview_foe_count = 0
            self.preview_foe_slots = {}
            self.foe_aliases = {}
            self.mega_pending = set()
            self.banner_gap = {}
            self.banner_turn = {}
            self.unresolved = {}
            self.party_rows = {}
            self.brought = []
            self.decision_plan = None
            self.decision_epoch = 0
            self.decision_hp = {}
            self.decision_names = {}
            self.last_move_clock = None
            self.last_text = ''
            self.ledger = BattleLedger()
            self.menu_candidates = {}
            if self.profile:
                roster,records=self.profile.restore(self.data)
                self.own_team=roster;self.imported_team=deepcopy(records);self.known['own']=deepcopy(records)
            for mon, record in self.known['own'].items():
                if record.get('item'):
                    self.ledger.mon('own',mon).update(item_active=True, item_source='loaded set')

    def match(self, kind, text):
        value = identifier(text)
        found = []
        for name, row in self.names[kind]:
            if len(name) >= 4 and name in value:
                if not any(name in identifier(item['name']) for item in found):
                    found.append(row)
        return found

    def effectiveness(self, attack, species):
        value = 1
        for type_ in species['types']:
            code = self.data['type_chart'][identifier(type_)]['damage_taken'].get(attack, 0)
            value *= {0: 1, 1: 2, 2: .5, 3: 0}.get(code, 1)
        return value

    def nameplate(self, text, roster=None):
        allowed = set(roster or self.data['species'])
        # A base name can appear on a Mega form's HUD. Do not infer a Mega
        # evolution solely from a fuzzy string or a held stone.
        allowed |= {identifier(self.data['species'][mon].get('baseSpecies', mon)) for mon in allowed}
        matches = self.match('species', text)
        if matches:
            return [row for row in matches[:1] if row['id'] in allowed]
        value = identifier(text)
        if len(value) < 5:
            return []
        scores = sorted(((SequenceMatcher(None, value, identifier(row['name'])).ratio(), row)
                         for row in self.data['species'].values() if row['id'] in allowed), key=lambda row: row[0], reverse=True)
        if len(scores) >= 2 and scores[0][0] >= .86 and scores[0][0]-scores[1][0] > .10:
            return [scores[0][1]]
        return []

    def opponent_nameplate(self, label):
        roster = self.opponent_team + list(self.ledger.forms['opponent'].values())
        value = identifier(label)
        species = self.data['species']
        exact = species.get(value)
        complete = len(self.opponent_team) == 6
        if exact and value in roster:
            return [exact]
        if exact and identifier(exact['baseSpecies']) == value:
            known = [species[mon] for mon in self.opponent_team if species[mon]['baseSpecies'] == exact['baseSpecies']]
            if len(known) == 1:
                return known
        if complete or exact:
            matches = self.nameplate(label, roster or None)
            if matches and (not exact or matches[0]['id'] in roster):
                return matches
            if exact and not complete and identifier(exact['baseSpecies']) != value:
                return [exact]
        if len(value) >= 5:
            # A common HUD name may omit a form. Resolve a cluster of close
            # readings only when they all refer to the same registered family.
            scores = [(SequenceMatcher(None, value, row['id']).ratio(), row)
                      for row in species.values() if row.get('format_legal')]
            best = max((score for score, _ in scores), default=0)
            if best >= .86:
                contenders = [row for score, row in scores if score > best - .10]
                families = {row['baseSpecies'] for row in contenders}
                known = [species[mon] for mon in self.opponent_team if species[mon]['baseSpecies'] in families]
                if len(families) == len(known) == 1:
                    return known
                if len(contenders) == 1 and not complete:
                    return contenders
        return self.nameplate(label, roster or None) if complete or not exact else [exact]

    def note(self, species, side='own', **values):
        remember=values.pop('_remember',True)
        species = self.ledger.forms[side].get(species, species)
        if 'moves' in values:
            values['moves'] = self.legal_moves(species, values['moves'])[:4]
        exact_mega = self.data['species'][species].get('isMega') and getattr(self,'catalog',None) is not None
        base = registered_source(self,species) if exact_mega else identifier(self.data['species'][species].get('baseSpecies', ''))
        initial = {'species': species, 'moves': [], 'item': None, 'ability': None,
                   **deepcopy(self.known[side].get(base, {}))}
        initial['species'] = species
        if exact_mega and base!=species:
            # A base-form ability is not an observation of its Mega ability.
            initial['ability']=None
        record = self.known[side].setdefault(species, initial)
        record.update(values)
        if values.get('item'):
            state = self.ledger.mon(side, species)
            if state['item_active'] is None:
                state.update(item_active=True, item_source=values.get('source','loaded set'))
        source=values.get('source','')
        if self.profile and side=='own' and remember and source in ('user supplied','screen move menu; learnset checked','screen own preview; repeated','observed activation banner','screen storage summary; repeated'):
            stable={field:values[field] for field in STATIC_FIELDS if field in values}
            canonical=base if self.data['species'][species].get('isMega') else species
            if canonical!=species:stable.pop('ability',None)
            self.profile.roster(self.own_team)
            self.profile.remember(canonical,stable,source)
            _,saved=self.profile.restore(self.data)
            self.imported_team=deepcopy(saved)
            if canonical in saved:record['evidence']=deepcopy(saved[canonical]['evidence'])
        return record

    def legal_moves(self, species, moves):
        pool = self.data['species'][species].get('learnset', [])
        return list(dict.fromkeys(move for move in moves if move in pool and move in self.data['moves']))

    def configure(self, payload, *, persist_team=True):
        """User corrections/imports are explicit, and never infer unrevealed enemy sets."""
        with self.lock:
            pending_teams, pending_records = {}, []
            for side, key in (('own_team', 'own_team'), ('opponent_team', 'opponent_team')):
                if key not in payload:
                    continue
                values = payload[key]
                if not isinstance(values, list) or len(values) > 6:
                    raise ValueError('A team must contain at most six Pokémon')
                team = []
                updates = []
                for entry in values:
                    entry = {'species': entry} if isinstance(entry, str) else entry
                    mon = identifier(entry.get('species', ''))
                    if mon not in self.data['species']:
                        raise ValueError(f'Unknown Pokémon: {entry.get("species")}')
                    record = {'source': 'user supplied'}
                    for field, kind in (('item', 'items'), ('ability', 'abilities')):
                        if field in entry:
                            value = identifier(entry[field]) if entry[field] else None
                            if value and value not in self.data[kind]:
                                raise ValueError(f'Unknown {field}: {entry[field]}')
                            record[field] = value
                    if 'moves' in entry:
                        moves = [identifier(move) for move in entry['moves']]
                        if len(moves) > 4 or any(move not in self.data['moves'] for move in moves):
                            raise ValueError('Supply up to four recognized move names per Pokémon')
                        if len(self.legal_moves(mon, moves)) != len(set(moves)):
                            raise ValueError(f'{self.data["species"][mon]["name"]} cannot learn one or more supplied moves in Champions')
                        record['moves'] = moves
                    if 'ability' in record and record['ability'] and record['ability'] not in {identifier(a) for a in self.data['species'][mon].get('abilities', {}).values()}:
                        raise ValueError(f'Ability is not available to {self.data["species"][mon]["name"]}')
                    if 'nature' in entry:
                        nature = identifier(entry['nature'])
                        if nature not in self.data['natures']:
                            raise ValueError('Unknown nature')
                        record['nature'] = self.data['natures'][nature]['name']
                    if 'evs' in entry:
                        evs = entry['evs']
                        if not isinstance(evs, dict) or any(key not in ('hp', 'atk', 'def', 'spa', 'spd', 'spe') or type(value) is not int or not 0 <= value <= 32 for key, value in evs.items()) or sum(evs.values()) > 66:
                            raise ValueError('Champions stat points must be 0–32 per stat, at most 66 total')
                        record['evs'] = dict(evs)
                    if 'status' in entry:
                        if entry['status'] not in MAJOR:
                            raise ValueError('Use slp/brn/par/psn/tox/frz or null for status')
                        record['status'] = entry['status']
                    if 'boosts' in entry:
                        boosts = entry['boosts']
                        if not isinstance(boosts, dict) or any(key not in set(STAT_NAMES.values()) or type(value) is not int or not -6 <= value <= 6 for key, value in boosts.items()):
                            raise ValueError('Boosts must be stat stages between -6 and 6')
                        record['boosts'] = dict(boosts)
                    updates.append((mon, record))
                    team.append(mon)
                pending_teams[side] = team
                for mon, values in updates:
                    pending_records.append((mon, 'own' if side == 'own_team' else 'opponent', values))
            for side, team in pending_teams.items():
                if (side=='own_team' and persist_team and len(team)==6 and self.own_team and
                        set(team)!=set(self.own_team) and not self.match_has_begun):
                    self.known['own']={}
                    self.ledger.mons['own'].clear()
                    self.brought=[]
                setattr(self, side, team)
            if pending_teams:
                self.decision_epoch += 1
                self.decision_plan = None
            for mon, side, values in pending_records:
                self.note(mon, side=side, _remember=persist_team, **values)
                mon = self.ledger.forms[side].get(mon, mon)
                if 'status' in values:
                    record=self.ledger.mon(side,mon)
                    record.pop('rest_sleep',None)
                    record.update(status=values['status'], status_known=True)
                if 'boosts' in values:
                    self.ledger.mon(side, mon)['boosts'] = dict(values['boosts'])
            if persist_team and any(isinstance(entry, dict) and 'moves' in entry for entry in payload.get('own_team', [])):
                self.imported_team = {mon:{key:deepcopy(value) for key,value in self.known['own'].get(mon, {}).items()
                    if key in ('species','moves','item','ability','evs','nature','source','evidence','revision')} for mon in self.own_team}
            elif persist_team and payload.get('own_team') == []:
                self.imported_team = {}
                if self.profile:self.profile.team().update(roster=[],sets={});self.profile.save()
            if persist_team and 'own_team' in payload and self.profile:self.profile.roster(self.own_team)
            return {'own_team': self.own_team, 'opponent_team': self.opponent_team}

    @staticmethod
    def lines(ocr):
        result = []
        width, height = ocr['width'], ocr['height']
        for line in ocr.get('lines', []):
            words = line.get('words', [])
            if not words:
                continue
            x = min(word['x'] for word in words)/width
            y = min(word['y'] for word in words)/height
            right = max(word['x']+word['width'] for word in words)/width
            bottom = max(word['y']+word['height'] for word in words)/height
            result.append({**line, 'x': x, 'y': y, 'right': right, 'bottom': bottom,
                           **({'capture':ocr['capture']} if ocr.get('capture') else {})})
        return result

    @staticmethod
    def hud_lines(ocr):
        """Split OCR lines that joined both nameplates into their actual slots."""
        width, height = ocr['width'], ocr['height']
        groups = {}
        for index, line in enumerate(ocr.get('lines', [])):
            for word in line.get('words', []):
                x = (word['x']+word['width']/2)/width
                y = (word['y']+word['height']/2)/height
                side = 'own' if .86 < y < .945 and .07 < x < .43 else 'opponent' if .015 < y < .115 and .58 < x < .97 else None
                if side:
                    slot = int(x >= (.24 if side == 'own' else .78))
                    groups.setdefault((side, slot, index), []).append(word)
        result = []
        for (side, slot, _), words in groups.items():
            words.sort(key=lambda row: row['x'])
            result.append({'text': ' '.join(word['text'] for word in words), 'side': side, 'slot': slot,
                           'x': min(word['x'] for word in words)/width})
        return result

    def observe(self, ocr, image=None):
        with self.lock:
            return self._observe(ocr, image)

    @staticmethod
    def move_seconds(lines):
        for label in lines:
            if label['x'] < .70 or label['y'] > .29 or 'movetime' not in identifier(label['text']):
                continue
            nearby = sorted((line for line in lines if line['x'] >= label['x'] - .01
                             and abs(line['y'] - label['y']) < .018), key=lambda line: line['x'])
            for phrase in (label['text'], ' '.join(line['text'] for line in nearby)):
                match = re.search(r'move\s*time\s*[:.]?\s*(\d{1,2})\b', phrase, re.I)
                if match and 0 <= int(match[1]) <= 60:
                    return int(match[1])
        return None

    def target_menu(self, lines, active):
        own = {row['species'] for row in active['own']} or {self.ledger.forms['own'].get(mon,mon) for mon in self.own_team}
        own_by_base = {identifier(self.data['species'][mon].get('baseSpecies', mon)): mon for mon in own}
        candidates = set()
        for label in lines:
            if not .30 < label['x'] < .70 or not .46 < label['y'] < .535:
                continue
            exact = [move['id'] for move in self.match('moves', label['text'])]
            for card in lines:
                if not .29 < card['x'] < .72 or not .59 < card['y'] < .68 or (label['x'] < .5) != (card['x'] < .5):
                    continue
                for row in self.nameplate(card['text'], list(own_by_base)):
                    mon = own_by_base.get(identifier(row.get('baseSpecies', row['id'])))
                    if not mon:
                        continue
                    moves = self.legal_moves(mon, exact)
                    if not exact:
                        # The low-clock banner can cover the first word of Close Combat.
                        known = self.known['own'].get(mon,{}).get('moves',[])
                        suffix = identifier(label['text'].split()[-1]) if label['text'].split() else ''
                        if len(known)==4 and len(suffix)>=4:
                            # An overlay can corrupt the beginning of a single
                            # word as well (e.g. "LI--nblast" for Moonblast).
                            moves = [move for move in known if move.endswith(suffix)]
                            if not moves and len(suffix)>=5:
                                moves = [move for move in known if move.endswith(suffix[-5:])]
                    if len(moves)==1:
                        candidates.add((mon,moves[0]))
        return next(iter(candidates)) if len(candidates) == 1 else (None, None)

    def preview_screen(self, lines, text, image):
        """Identify the team picker independently of the ranked input controller."""
        normalized = identifier(text)
        prompt = identifier(' '.join(line['text'] for line in sorted(lines, key=lambda row: row['y'])
                                    if .36 < line['x'] < .72 and .17 < line['y'] < .31))
        if ('select' in prompt and 'tosend' in prompt and 'showsummary' in normalized
                or ('select4' in normalized or 'select3' in normalized) and 'battle' in normalized
                or 'preparingforbattle' in normalized or 'tosendintobattle' in normalized):
            return True
        # A broken prompt or missing header is common. Require the six aligned
        # nameplates AND a picker footer, or a matching opposing icon column.
        if any(k in normalized for k in ('boxmenu','dateacquired','movesmore','autoteambuild','beginmatchmaking')):
            return False
        rows = [r for r in lines if .12 < r['x'] < .38 and .13 < r['y'] < .83]
        if len(rows)<6:
            return False
        slots = {}
        for r in rows:
            i = round((r['y']-.162)/.1165)
            if 0 <= i < 6 and abs(r['y']-.162-i*.1165)<.034:
                names = self.match('species', r['text'])
                if names:
                    slots[i] = names[0]['id']
        if len(set(slots.values())) != 6:
            return False
        if ('showsummary' in normalized or re.search(r'\b[0-6]\s*/\s*[346]\b',text)
                or any(r['y']>.82 and identifier(r['text'])=='done' for r in lines)):
            return True
        return bool(image and self.icons and sum(bool(i.get('species')) for i in self.icons.preview(image))>=4)

    def _observe(self, ocr, image, streaming=False):
        lines = self.lines(ocr)
        text = ocr['text']
        normalized = identifier(text)
        preview = self.preview_screen(lines,text,image)
        if self.profile and not preview and self.profile.data.get('scan_inventory',False):
            scan=self.inventory.read(ocr,image)
            if scan:
                self.phase='collection' if scan['kind']=='storage' else 'shop' if scan['kind']=='shop' else 'outside_match' if scan['kind']=='team_lobby' else 'item_inventory'
                return {'phase':self.phase,'active':{'own':[],'opponent':[]},'selecting':None,'visible_moves':[],
                    'own_team':[self.describe(mon) for mon in self.own_team],'opponent_team':[],
                    'suggestions':[],'warnings':[],'events':[],'inventory_scan':scan,
                    'limits':['Reading account setup. Saved facts and proposed team changes remain separate.']}
        if self.profile and not preview and not self.profile.data.get('scan_inventory',False) and any(
                marker in normalized for marker in ('frontiershop','obtaininbulk','selectanitem','boxmenu','dateacquired',
                                                    'quickcoupons','nocostlineup','statalignment')):
            self.phase='outside_match'
            return {'phase':self.phase,'active':{'own':[],'opponent':[]},'selecting':None,'visible_moves':[],
                'own_team':[self.describe(mon) for mon in self.own_team],'opponent_team':[],
                'suggestions':[],'warnings':[],'events':[],
                'limits':['Account scanning is off. The public-meta build is available without reading this menu.']}
        if preview and (self.phase == 'result' or self.match_has_begun):
            self.reset()
        if preview:
            self.previous_preview = True
            self.singles = self.singles or 'singlebattle' in normalized or 'select3' in normalized
            mode = next((label for key,label in [('casualbattle','Casual'),('privatebattle','Private'),
                         ('rankedbattle','Ranked'),('competition','Competition')] if key in normalized), '')
            if mode or not self.preview_mode:
                self.preview_mode = (mode or 'Manual')+(' Singles' if self.singles else ' Doubles' if
                    'doublebattle' in normalized or 'select4' in normalized or 'Doubles' in self.preview_mode else '')
        menu_moves = [move for line in lines if line['x'] > .55 and line['y'] > .4 for move in self.match('moves', line['text'])]
        party = 'movesmore' in normalized and 'helditem' in normalized and ('battleinfo' in normalized or 'ability' in normalized and 'stats' in normalized)
        manual = getattr(self,'manual_policy',False)
        if manual:
            from . import manual_state
            party = party or ('movesmore' in normalized and sum(.12<r['x']<.34 and .20<r['y']<.90 and
                bool(re.search(r'\d+\s*/\s*\d+',r['text'])) for r in lines)>=2)
            if not preview and not party:
                lines = manual_state.messages(self,lines,True)
        timeout = ('serverdidnotreceiveyourinput' in normalized or 'automaticallychosenforyou' in normalized)
        fight_button = any(line['x'] > .85 and .59 < line['y'] < .75 and identifier(line['text']) in {'fight','eight'} for line in lines)
        log_button = any(.05 < r['x'] < .23 and .28 < r['y'] < .39 and identifier(r['text']).startswith('viewlo') for r in lines)
        decision = fight_button or (log_button and 'battleinfo' in normalized and 'pokemon' in normalized)
        target_modal = (any(.60 < r['x'] < .74 and .88 < r['y'] < .97 and identifier(r['text'])=='close' for r in lines)
                        and any(.45 < r['x'] < .58 and .88 < r['y'] < .97 and 'battleinfo' in identifier(r['text']) for r in lines)
                        and ('effective' in normalized or 'noeffect' in normalized or
                             any(.33<r['x']<.67 and .46<r['y']<.535 and self.match('moves',r['text']) for r in lines)))
        self.phase = ('preview' if preview else 'result' if result_outcome(ocr) != 'review_required' or any(phrase in normalized for phrase in ('youwon', 'youlost', 'battleended', 'vpearned', 'continuebattling'))
                      else 'switch_selection' if party
                      else 'move_selection' if len({move['id'] for move in menu_moves}) >= 2 and any(word in normalized for word in ('pp', 'moveinfo', 'battleinfo'))
                      else 'target_selection' if target_modal or 'effective' in normalized and 'battleinfo' in normalized and
                          len({mon['id'] for line in lines for mon in self.match('species', line['text'])}) >= 2
                      else 'battle' if decision or any(word in normalized for word in ('fight', 'communicating', 'theopposing', 'used')) or
                          any(line['y'] > .8 and self.match('species', line['text']) for line in lines)
                      else 'outside_match' if any(word in normalized for word in ('beginmatchmaking', 'quitbattling', 'roster'))
                      else 'battle_animation' if self.match_has_begun
                      else 'outside_match')
        if (self.phase in ('move_selection','target_selection','switch_selection','result') or decision
                or self.previous_preview and self.phase=='outside_match' and 'beginmatchmaking' in normalized
                or self.phase == 'battle' and ('theopposing' in normalized or 'used' in normalized)):
            self.match_has_begun = True
        in_decision = decision or self.phase in ('move_selection','target_selection')
        clock = self.move_seconds(lines)
        # A single OCR read of 0 in the middle of the countdown is common.
        # A fresh decision clock restarts near the top of the timer.
        reset_clock=(clock is not None and self.last_move_clock is not None and clock>self.last_move_clock+3
                     and (not manual or clock>=35 and self.last_move_clock>0))
        if manual and clock==0 and self.last_move_clock and self.last_move_clock>5:
            clock=None
        turn_labels = [int(n) for n in re.findall(r'\bTurn\s+(\d{1,3})\b', text, re.I)]
        # Help text such as "first move used by the user" is not a battle event.
        menu_help=manual and self.phase in ('move_selection','target_selection')
        resolving = not menu_help and bool(re.search(r'\b(used|fainted|withdrew|sent out)\b',text,re.I))
        if (self.phase in ('preview','result','outside_match') or self.phase=='switch_selection' and not manual or resolving or timeout or any(n>self.ledger.turn for n in turn_labels) or
                reset_clock):
            self.decision_hp.clear()
            self.decision_names.clear()
            self.decision_plan = None
            self.decision_epoch += 1
        if clock is not None or (self.decision_plan is None and not in_decision):
            self.last_move_clock = clock
        if preview:
            own = []
            for line in sorted(lines, key=lambda row: row['y']):
                if .12 < line['x'] < .38 and .14 < line['y'] < .85 and not self.match('items', line['text']):
                    mons = self.match('species', line['text'])
                    if mons:
                        mon = mons[0]['id']
                        if mon not in own:
                            own.append(mon)
                        slot = round((line['y']-.162)/.1165)
                        if 0 <= slot < 6:
                            self.preview_own_slots[slot] = mon
                        item_lines = [row['text'] for row in lines if .12 < row['x'] < .38 and 0 < row['y']-line['y'] < .065]
                        items = self.match('items', ' '.join(item_lines))
                        if items:
                            label='item:'+mon;fingerprint=items[0]['id']
                            old,count=self.menu_candidates.get(label,(None,0));count=count+1 if old==fingerprint else 1
                            self.menu_candidates[label]=(fingerprint,count)
                            self.note(mon,item=fingerprint,source='screen own preview; repeated' if count>=2 else 'screen')
            if len(self.preview_own_slots) == 6 and len(set(self.preview_own_slots.values())) == 6:
                self.own_team = [self.preview_own_slots[slot] for slot in range(6)]
                if self.imported_team and set(self.own_team) != set(self.imported_team):
                    for mon in self.own_team:
                        record = self.known['own'].get(mon)
                        if record and mon in self.imported_team:
                            record.update(moves=[], ability=None)
                            record.pop('evs', None); record.pop('nature', None)
            if self.icons and image:
                recognized = self.icons.preview(image, compact='preparingforbattle' in normalized)
                for slot, row in enumerate(recognized):
                    mon = row.get('species')
                    previous, count = self.preview_foe_slots.get(slot, (None, 0))
                    if mon:
                        self.preview_foe_slots[slot] = (mon, count+1 if previous == mon else 1)
                if self.preview_foe_slots:
                    self.opponent_team = list(dict.fromkeys(mon for _, (mon, count) in
                        sorted(self.preview_foe_slots.items()) if count >= 2))
            else:
                recognized = []
        else:
            recognized = []
        active = {'own': [], 'opponent': []}
        if self.phase in ('battle', 'move_selection'):
            labels = self.hud_lines(ocr)
            icons = {}
            if self.icons and image and (decision or self.phase == 'move_selection') and hasattr(self.icons, 'hud'):
                icons = self.icons.hud(image, (0, 1), self.opponent_team)
            for line in labels:
                side = line['side']
                roster = (self.own_team if side == 'own' else self.opponent_team)+list(self.ledger.forms[side].values())
                if side == 'opponent' and line['slot'] in icons:
                    continue
                alias = manual_state.resolve(self,line['text']) if manual and side=='opponent' else None
                matches = ([self.data['species'][alias]] if alias else
                           self.opponent_nameplate(line['text']) if side == 'opponent' else
                           self.nameplate(line['text'], roster))
                for mon in matches:
                    form = self.ledger.forms[side].get(mon['id'])
                    if form:
                        mon = self.data['species'][form]
                    if mon['id'] not in [row['species'] for row in active[side]]:
                        active[side].append({'species': mon['id'], 'name': mon['name'], 'types': mon['types'], 'source': 'OCR nameplate', 'slot':line['slot'], 'x': line['x']})
            for slot, species in icons.items():
                species = self.ledger.forms['opponent'].get(species, species)
                mon = self.data['species'][species]
                active['opponent'].append({'species':species,'name':mon['name'],'types':mon['types'],
                    'source':'HUD portrait', 'slot':slot, 'x':(.665,.83)[slot]})
                for label in labels:
                    alias = identifier(label['text'])
                    if (label['side']=='opponent' and label['slot']==slot and len(alias)>=3 and
                            alias.isalpha() and alias not in self.data['species']):
                        self.foe_aliases.setdefault(alias,set()).add(species)
            if manual and in_decision:
                manual_state.complete_hud(self,active,labels)
                for slot,info in self.unresolved.items():
                    reading = manual_state.opposing_hp(lines,slot)
                    if reading:
                        info['hp']=reading[0]
            for side in active:
                active[side].sort(key=lambda row: row['x'])
                active[side] = active[side][:2]
                for mon in active[side]:
                    # HP is associated only with a nearby nameplate, never across sides.
                    candidates = [row for row in lines if abs(row['x']-mon['x']) < .13 and
                                  (row['y'] > .93 if side == 'own' else .09 < row['y'] < .17)]
                    pattern = r'\d{1,3}\s*/\s*\d{1,3}' if side == 'own' else r'\d{1,3}\s*%'
                    candidates = [row for row in candidates if re.search(pattern, row['text'])]
                    if manual and side=='own':
                        candidates=[r for r in candidates if abs(r['x']-(.164+mon['slot']*.166))<.065]
                    expected_x = mon['x']+(.04 if side == 'own' else .065)
                    candidates.sort(key=lambda row: abs(row['x']-expected_x))
                    health = candidates[0]['text'] if candidates else ''
                    ratio = re.search(r'(\d{1,3})\s*/\s*(\d{1,3})', health)
                    percent = re.search(r'(\d{1,3})\s*%', health)
                    if side == 'own' and ratio and 0 <= int(ratio[1]) <= int(ratio[2]) and 0 < int(ratio[2]) <= 401:
                        mon['hp'] = int(ratio[1])/int(ratio[2]); mon['health'] = f'{int(ratio[1])}/{int(ratio[2])}'
                    elif side=='own' and image and in_decision and self.full_own_bar(image,mon['slot']):
                        mon['hp'],mon['health'] = 1., '≈100% (bar)'
                    elif side=='opponent' and manual and (reading:=manual_state.opposing_hp(lines,mon['slot'])):
                        mon['hp'],mon['health']=reading
                    elif side == 'opponent' and not manual and percent and int(percent[1]) <= 100:
                        mon['hp'] = int(percent[1])/100; mon['health'] = percent[0]
                    elif side == 'opponent' and image:
                        estimate = self.bar_health(image, mon['x'])
                        if estimate is not None:
                            mon['hp'] = estimate
                            mon['health'] = f'≈{round(estimate*100)}% (bar)'
                    if in_decision or (manual and not self.ledger.resolving and self.decision_hp):
                        key = (side,mon['slot'],mon['species'])
                        previous = self.decision_hp.get(key)
                        if previous and (not in_decision or mon.get('hp') is None or not previous[1].startswith('≈') or
                                         manual and mon.get('health','').startswith('≈') and
                                         ('(bar)' not in previous[1] or '(bar)' in mon['health'] or
                                          abs(previous[0]-mon['hp'])<=.015)):
                            # HP cannot change while choosing commands. A partial
                            # italic reading (e.g. 8/168 for 168/168) is common.
                            mon['hp'],mon['health'] = previous
                        elif manual and mon.get('hp') is not None and mon.get('health','').startswith('≈'):
                            # The UI is static during input. Pixel-scale bar
                            # jitter must not create distinct simulator boards.
                            mon['hp']=round(mon['hp'],2)
                        if in_decision and 'hp' in mon:
                            self.decision_hp[key] = (mon['hp'],mon['health'])
            if active['own'] and active['opponent']:
                self.last_active = deepcopy(active)
                self.last_active_at = time.monotonic()
                self.last_active_epoch = self.decision_epoch
        elif (self.phase == 'target_selection' and self.last_active and
              (self.last_active_epoch==self.decision_epoch if manual else time.monotonic()-self.last_active_at < 12)):
            active = deepcopy(self.last_active)
            for side in active.values():
                for mon in side:
                    mon['source'] = 'preceding HUD frame; target-selection layout'
        # On this landscape layout, the selecting Pokémon is named in the bottom panel.
        selecting = None
        visible_moves = []
        if self.phase == 'move_selection':
            for line in lines:
                if line['x'] > .55 and line['y'] > .4:
                    for move in self.match('moves', line['text']):
                        if move['id'] not in visible_moves:
                            visible_moves.append(move['id'])
            own_names = [mon for line in lines if line['y'] > .78 and line['x'] < .6 for mon in self.match('species', line['text']) if mon['id'] in self.own_team]
            compatible = [mon['species'] for mon in active['own']
                          if visible_moves and len(self.legal_moves(mon['species'], visible_moves)) == len(visible_moves)]
            named = {mon['id'] for mon in own_names}
            if len(named) == 1 and next(iter(named)) in compatible:
                selecting = next(iter(named))
            if selecting is None:
                if len(compatible) == 1:
                    selecting = compatible[0]
            if selecting and visible_moves:
                known = self.known['own'].get(selecting, {}).get('moves', [])
                fingerprint=tuple(sorted(visible_moves))
                previous,count=self.menu_candidates.get(selecting,(None,0))
                count=count+1 if fingerprint==previous else 1
                self.menu_candidates[selecting]=(fingerprint,count)
                combined = list(dict.fromkeys(known+visible_moves))
                if len(visible_moves)==4:
                    if count>=2:
                        self.note(selecting,moves=visible_moves,source='screen move menu; learnset checked')
                        self.known['own'][selecting].pop('moves_conflict',None)
                    elif known and set(known)!=set(visible_moves):
                        self.note(selecting,moves_conflict=True)
                    else:self.note(selecting,moves=visible_moves,source='screen menu candidate; awaiting repeat')
                elif len(combined) <= 4:
                    self.note(selecting, moves=combined, source='screen move menu; learnset checked')
                pp = self.known['own'].get(selecting, {}).get('move_pp', {}).copy()
                for line in lines:
                    matches = self.match('moves', line['text']) if line['x'] > .55 and line['y'] > .4 else []
                    if len(matches) != 1:
                        continue
                    candidates = [row for row in lines if row['x'] > .75 and abs(row['y']-line['y']) < .025]
                    match = re.search(r'\b(\d{1,2})\s*/\s*(\d{1,2})\b', ' '.join(row['text'] for row in candidates))
                    if match and 0 <= int(match[1]) <= int(match[2]) <= 64:
                        pp[matches[0]['id']] = int(match[1])
                if pp:
                    self.note(selecting, move_pp=pp)
        elif self.phase == 'target_selection':
            selecting, move = self.target_menu(lines, active)
            if move:
                visible_moves = [move]
        if not menu_help:
            self._read_messages(lines, active)
        if not manual:
            self.ledger.update_active(active)
        self.ledger.ingest([line for line in lines if not .50 < line["y"] < .87] if menu_help or streaming and (not manual or party) else lines, normalized, self,
                           decision=in_decision if manual else True if decision else None)
        if manual and self.phase in ('battle','move_selection','target_selection'):
            for side,pair in self.ledger.reducer.combos_active(self.ledger).items():
                partner,host=pair['partner'],pair['host']
                if any(m['species']==host for m in active[side]) and not any(m['species']==partner for m in active[side]):
                    slot=1-next(m['slot'] for m in active[side] if m['species']==host)
                    species=self.data['species'][partner]
                    previous=self.ledger.mon(side,partner)
                    active[side].append(dict(species=partner,name=species['name'],types=species['types'],
                        slot=slot,x=(.118 if side=='own' else .665)+slot*.166,source='observed Commander',
                        hp=previous.get('hp'),health=previous.get('health'),commanding=True))
                    active[side].sort(key=lambda m:m['slot'])
                    if side=='opponent':
                        self.unresolved.pop(slot,None)
        for side, mons in active.items():
            for mon in mons:
                form = self.ledger.forms[side].get(mon['species'])
                if form:
                    base = mon['species']
                    mon.update(species=form, name=self.data['species'][form]['name'], types=self.data['species'][form]['types'])
                    if form not in self.known[side] and base in self.known[side]:
                        self.known[side][form] = {**deepcopy(self.known[side][base]), 'species':form}
                species = self.data['species'][mon['species']]
                if species.get('isMega'):
                    abilities = set(species.get('abilities', {}).values())
                    if len(abilities) == 1:
                        self.note(mon['species'], side=side, ability=identifier(next(iter(abilities))), source='observed Mega form mechanics')
                nearby = [line['text'].lower() for line in lines if abs(line['x']-mon['x']) < .13 and
                          (line['y'] > .86 if side == 'own' else line['y'] < .18)]
                for words, status in ((('asleep', 'slp'), 'slp'), (('burned', 'brn'), 'brn'),
                                      (('paralyzed', 'par'), 'par'), (('poisoned', 'psn'), 'psn'), (('frozen', 'frz'), 'frz')):
                    if any(re.search(r'\b'+word+r'\b', text) for text in nearby for word in words):
                        record = self.ledger.mon(side, mon['species'])
                        # Do not downgrade an already observed toxic poison.
                        if not (status == 'psn' and record['status'] == 'tox'):
                            if status!='slp':
                                record.pop('rest_sleep',None)
                            record.update(status=status, status_known=True)
        self.ledger.update_active(active,from_preview=self.previous_preview,confirm_decision=True)
        result = {'phase': self.phase, 'active': active, 'selecting': selecting, 'visible_moves': visible_moves,
                  'own_team': [self.describe(mon) for mon in self.own_team],
                  'opponent_team': [self.describe(mon, 'opponent') for mon in self.opponent_team], 'preview_icons': recognized,
                  'events': self.events[-12:], 'suggestions': [], 'warnings': [], 'battle_state': self.ledger.snapshot(),
                  'meta': self.meta.metadata(), 'opponent_options': [],
                  'opponent_model': self.meta.replay_report,
                  'controls': {'choice': ('fight_or_switch' if self.phase == 'battle' and decision else
                                          self.phase if self.phase in ('move_selection', 'target_selection', 'switch_selection', 'preview') else None),
                               'seconds_remaining': clock, 'server_selected_move': timeout},
                  'limits': ['Screen observations can miss short messages; hidden moves/items/abilities remain unknown.',
                             'Own verified sets are saved locally; unread own details require setup. Calculations remain conditional on unknown information.']}
        result['preview_mode'] = self.preview_mode
        if self.phase == 'result':
            result['outcome'] = result_outcome(ocr)
        if self.singles:
            result['warnings'].append({'level':'info','text':'Tracking Singles. Doubles recommendations are disabled.'})
        elif self.phase == 'preview':
            self.preview_advice(result)
            if self.imported_team and len(self.own_team) == 6 and set(self.own_team) != set(self.imported_team):
                result['warnings'].insert(0, {'level': 'warning', 'text': 'The visible roster differs from your imported team. Stored moves and stats are withheld for this roster; import its current set.'})
        elif self.phase in ('move_selection', 'target_selection') or (self.phase == 'battle' and decision):
            self.battle_advice(result)
        else:
            result['warnings'].append({'level': 'info', 'text': 'Waiting for nameplates or the next decision menu after the animation.' if self.phase == 'battle_animation'
                                       else 'Waiting for a recognizable team preview or battle screen.'})
        if self.phase == 'move_selection' and visible_moves and not selecting:
            message = 'Move-menu ownership is ambiguous or conflicts with a Champions learnset. Move recommendations are withheld.'
            if not any(row['text'] == message for row in result['warnings']):
                result['warnings'].insert(0, {'level': 'warning', 'text': message})
            result['suggestions'] = []
        return result

    def observe_stream(self, ocr, image=None):
        with self.lock:
            return self._observe(ocr, image, streaming=True)

    def observe_events(self, ocr, *, manual=False):
        with self.lock:
            before = json.dumps([self.known, self.ledger.snapshot(), self.events], sort_keys=True)
            lines = self.lines(ocr)
            if manual:
                from .manual_state import messages
                lines = messages(self,lines,False)
            visible = {identifier(line['text']) for line in lines}
            fresh_lines = [line for line in lines if identifier(line['text']) not in self.stream_visible or
                           line.get('capture') and (' protected ' in line['text'].lower() or 'brac' in line['text'].lower())]
            self.stream_visible = visible
            active = {side:[{'species':mon} for mon in self.ledger.slots[side].values()] for side in ('own','opponent')}
            self._read_messages(lines, active)
            if fresh_lines:
                resolving = any(re.search(r'\b(used|fainted|withdrew|sent out)\b', row['text'], re.I) for row in fresh_lines)
                if resolving:
                    self.decision_hp.clear()
                    self.decision_names.clear()
                    self.decision_plan = None
                    self.decision_epoch += 1
                self.ledger.ingest(fresh_lines, identifier(ocr['text']), self, decision=False if resolving else self.ledger.decision_open)
            changed = before != json.dumps([self.known, self.ledger.snapshot(), self.events], sort_keys=True)
            if changed:
                self.decision_plan = None
                self.decision_epoch += 1
            return changed

    def _read_messages(self, lines, active):
        # Battle messages are observations, not a complete event log (short animations can be missed).
        for line in lines:
            if .53 < line['y'] < .87 and re.search(r'\b(used|fainted|protected|fell|rose|poisoned|burned)\b', line['text'], re.I):
                message = line['text']
                # Actor and move must both occur in the same explicit "used" message.
                used = re.match(r'^(?:The opposing\s+)?(.+?)\s+used\s+(.+?)[!.]?$', line['text'], re.I)
                if not used and re.search(r'\bused\b',message,re.I):
                    continue
                if used:
                    mons, moves = self.match('species', used[1]), self.match('moves', used[2])
                    if len(mons) == 1 and len(moves) == 1:
                        side = 'opponent' if line['text'].lower().startswith('the opposing') else 'own'
                        record = self.note(mons[0]['id'], side=side)
                        prefix = 'The opposing ' if side == 'opponent' else ''
                        message = f"{prefix}{mons[0]['name']} used {moves[0]['name']}!"
                        if moves[0]['id'] in self.legal_moves(mons[0]['id'], [moves[0]['id']]) and moves[0]['id'] not in record['moves'] and len(record['moves']) < 4:
                            record['moves'].append(moves[0]['id'])
                    else:
                        continue
                event = (self.ledger.turn, identifier(message))
                if event not in self.event_keys:
                    self.event_keys.add(event)
                    self.events.append(message)
                    self.events = self.events[-50:]
        for line in lines:
            # Item/ability activation banners include a Pokémon's name and effect.
            if not re.search(r"['’]s\b", line['text']):
                continue
            mons = self.match('species', line['text'])
            if len(mons) != 1:
                continue
            mon = mons[0]['id']
            own_ids = self.own_team+[row['species'] for row in active['own']]
            foe_ids = self.opponent_team+[row['species'] for row in active['opponent']]
            side = 'opponent' if 'opposing' in line['text'].lower() else ('own' if mon in own_ids and mon not in foe_ids else
                    'opponent' if mon in foe_ids and mon not in own_ids else None)
            if not side:
                continue
            for field, kind in (('item', 'items'), ('ability', 'abilities')):
                matches = self.match(kind, line['text'])
                if len(matches) == 1:
                    self.note(mon, side=side, **{field: matches[0]['id'], 'source': 'observed activation banner'})

    @staticmethod
    def full_own_bar(image, slot):
        from PIL import Image
        import numpy as np
        with Image.open(image) as photo:
            w,h = photo.size
            left = .112 + slot*.167
            band = np.asarray(photo.crop((round(left*w),round(.948*h),round((left+.093)*w),round(.952*h))).convert('RGB'),dtype=float)
        if not band.size:
            return False
        r,g,b = band.transpose(2,0,1)
        return ((g>140)&(g>r*1.10)&(g>b*1.7)).mean()>.97

    @staticmethod
    def bar_health(image, name_x):
        """Approximate only: fixed calibrated HUD geometry, never used for KO claims."""
        try:
            import cv2
            import numpy as np
        except ImportError:
            return None
        pixels = cv2.imread(str(image))
        if pixels is None:
            return None
        h, w = pixels.shape[:2]
        # Sample above the white percentage, from the actual slanted bar
        # edge. The previous window included the portrait and the arena.
        x1 = .672 if name_x < .75 else .8387
        region = pixels[round(.098*h):round(.104*h), round(x1*w):round((x1+.0946)*w)]
        if not region.size: return None
        hsv = cv2.cvtColor(region, cv2.COLOR_BGR2HSV)
        colored = (hsv[:, :, 1] > 110) & (hsv[:, :, 2] > 110) & ((hsv[:, :, 0] < 90) | (hsv[:, :, 0] > 170))
        filled=colored.mean(axis=0)>.5
        if not filled[:max(2,len(filled)//60)].any(): return None
        gap=max(2,round(len(filled)*.012))
        empty=np.flatnonzero(np.convolve((~filled).astype(int),np.ones(gap),mode='valid')==gap)
        length=int(empty[0]) if empty.size else len(filled)
        return round(max(1,length)/len(filled),2)

    def describe(self, mon, side='own'):
        row = self.data['species'][mon]
        current = self.ledger.forms[side].get(mon,mon)
        record = self.known[side].get(current, self.known[side].get(mon, self.known[side].get(identifier(row.get('baseSpecies', '')), {})))
        return {'species': mon, 'name': row['name'], 'types': row['types'],
                'item': self.data['items'].get(record.get('item'), {}).get('name'),
                'ability': self.data['abilities'].get(record.get('ability'), {}).get('name'),
                **{key: record[key] for key in ('evs', 'nature') if key in record},
                'evidence':deepcopy(record.get('evidence',{})),
                'battle': deepcopy(self.ledger.mon(side, mon)),
                'moves': [self.data['moves'][move]['name'] for move in record.get('moves', [])],
                'source': record.get('source', 'screen')}

    def preview_advice(self, result):
        if any(len(roster) != 6 or len(set(roster)) != 6 for roster in (self.own_team, self.opponent_team)):
            result['warnings'].append({'level': 'info', 'text': 'Reading six Pokémon per side. Opposing icons require two consistent frames before lineup advice.'})
            return
        def rows(side, roster):
            return [{'species': mon, 'moves': self.legal_moves(mon, self.known[side].get(mon, {}).get('moves', []))}
                    for mon in roster]
        own = rows('own', self.own_team)
        opponents = rows('opponent', self.opponent_team)
        ranked = MatchupEngine(self.data, self.meta).preview(own, opponents)
        result['preview_plans'] = ranked
        def names(ids):
            return ' + '.join(self.data['species'][mon]['name'] for mon in ids)
        for plan in ranked:
            result['suggestions'].append({'title':'Consider leads: '+names(plan['lead']),
                'why':'Bring '+names(plan['back'])+' behind them. Watch for '+names(plan['danger_lead'])+
                      ', the hardest modeled lead pair. Opposing sets are unconfirmed.',
                'basis':'90 lead and reserve combinations against 15 opposing lead pairs · coverage heuristic'})
        incomplete = [row['species'] for row in own if len(row['moves']) < 4]
        if incomplete:
            result['warnings'].append({'level':'warning','text':'Incomplete own moves for '+names(incomplete)+
                '. Preview uses known attacks or a typing estimate when the entire set is unknown.'})
        self.threats(result, self.own_team, self.opponent_team)

    def battle_advice(self, result):
        own, opponents = result['active']['own'], result['active']['opponent']
        if not own or not opponents:
            result['warnings'].append({'level': 'info', 'text': 'Active nameplates are not fully readable. Advice is withheld until the next clear frame.'})
            return
        self.threats(result, [row['species'] for row in own], [row['species'] for row in opponents])
        if self.planner:
            self.planner.analyze(self, result)
        else:
            result['warnings'].insert(0, {'level': 'warning', 'text': 'Champions simulator analysis is unavailable; move recommendations are withheld.'})

    def current_species(self, side, mon):
        species = self.data['species'][mon]
        change = self.ledger.mons[side].get(mon,{}).get('volatiles',{}).get('typechange')
        return {**species,'types':[change['type']]} if change else species

    def threats(self, result, own, opponents):
        for side, rows in result.get('active',{}).items():
            for row in rows:
                if row.get('species'):
                    row['types'] = self.current_species(side,row['species'])['types']
        for mon in own:
            defender = self.current_species('own',mon)
            risks = []
            for enemy in opponents:
                attacker = self.current_species('opponent',enemy)
                for attack in attacker['types']:
                    factor = self.effectiveness(attack, defender)
                    if factor >= 2:
                        risks.append((factor, attacker['name'], attack))
            if risks:
                factor, enemy, attack = max(risks)
                result['warnings'].append({'level': 'danger' if factor >= 4 else 'warning',
                    'text': f'{defender["name"]}: {factor:g}× weak to {enemy}’s {attack} STAB typing. The actual attack is unconfirmed.'})
        # Frequencies describe source sets, never the chance of the next action.
        key_moves = {'fakeout': 'first-turn flinch pressure', 'tailwind': 'speed control', 'trickroom': 'reversed speed order',
                     'spore': 'sleep', 'sleeppowder': 'sleep', 'wideguard': 'spread-move protection',
                     'suckerpunch': 'conditional priority', 'helpinghand': 'partner damage boost'}
        for enemy in opponents:
            attacker = self.data['species'][enemy]
            observed = self.known['opponent'].get(enemy, {})
            battle = self.ledger.mon('opponent', enemy)
            options = []
            for move_id in list(dict.fromkeys(observed.get('moves', [])+[move for move, value in self.meta.ranked(enemy, 'moves', .05)])):
                if move_id not in self.legal_moves(enemy, [move_id]):
                    continue
                move = self.data['moves'][move_id]
                if battle['volatiles'].get('taunt') and move['category'] == 'Status':
                    continue
                options.append({'move': move['name'], 'id': move_id, 'category': move['category'],
                    'revealed': move_id in observed.get('moves', []),
                    'set_frequency': self.meta.profile(enemy).get('moves', {}).get(move_id),
                    'effect': key_moves.get(move_id, 'setup/support' if move['category'] == 'Status' else 'attack')})
            result.setdefault('opponent_options', []).append({'species': enemy, 'name': attacker['name'], 'moves': options[:6],
                'items': [{'name': self.data['items'][item]['name'], 'set_frequency': value} for item, value in self.meta.ranked(enemy, 'items', .1)[:2]],
                'abilities': [{'name': self.data['abilities'][ability]['name'], 'set_frequency': value} for ability, value in self.meta.ranked(enemy, 'abilities', .1)[:2]],
                'basis': 'Revealed moves plus '+str(self.meta.snapshot.get('month', 'unavailable'))+' Champions ladder set frequencies; not next-action probabilities'})
            if battle['status']:
                result['warnings'].append({'level': 'warning', 'text': f'{attacker["name"]}: observed status {battle["status"]}; included in analysis.'})
            if battle['boosts']:
                result['warnings'].append({'level': 'danger', 'text': f'{attacker["name"]}: observed boosts '+', '.join(f'{key} {value:+}' for key, value in battle['boosts'].items())+'.'})
            if observed.get('item'):
                item = self.data["items"][observed["item"]]["name"]
                detail = 'no longer held' if battle['item_active'] is False else 'observed'
                result['warnings'].append({'level': 'info', 'text': f'{attacker["name"]} · {item} {detail}.'})
            for move_id in observed.get('moves', []):
                move = self.data['moves'][move_id]
                if move['category'] != 'Status':
                    for mon in own:
                        defender = self.current_species('own',mon)
                        factor = self.effectiveness(move['type'], defender)
                        if factor >= 2:
                            result['warnings'].append({'level': 'danger', 'text': f'Revealed {attacker["name"]} {move["name"]}: {factor:g}× into {defender["name"]} by typing.'})
            possible = [f'{move["move"]} ({move["set_frequency"]:.0%} of source sets; {move["effect"]})' for move in options
                        if move['category'] == 'Status' and move.get('set_frequency') and not move['revealed']]
            if possible:
                result['warnings'].append({'level': 'warning', 'text': f'{attacker["name"]} common support options: '+', '.join(possible[:3])+'. Unconfirmed set.'})
            possibilities = set(attacker.get('abilities', {}).values())
            effects = {'Lightning Rod': 'can redirect and absorb Electric moves', 'Storm Drain': 'can redirect and absorb Water moves',
                       'Flash Fire': 'can make Fire attacks ineffective', 'Levitate': 'can make Ground attacks ineffective',
                       'Intimidate': 'can lower both opposing Attack stats on entry', 'Magic Bounce': 'can reflect many status moves'}
            for ability, effect in effects.items():
                if ability in possibilities:
                    known = self.known['opponent'].get(enemy, {}).get('ability') == identifier(ability)
                    result['warnings'].append({'level': 'warning' if known else 'info',
                        'text': f'{attacker["name"]}: {ability} {effect}. '+('Observed activation.' if known else 'Possible ability; not confirmed.')})
        for mon in own:
            record = self.known['own'].get(mon, {})
            item = record.get('item')
            label = self.data['species'][mon]['name']
            if item == 'focussash':
                result['warnings'].append({'level': 'info', 'text': f'{label}: Focus Sash only works from full HP; chip and multi-hit attacks can break its protection.'})
            elif item == 'lifeorb':
                result['warnings'].append({'level': 'info', 'text': f'{label}: Life Orb increases damage but normally costs HP after a damaging attack.'})
