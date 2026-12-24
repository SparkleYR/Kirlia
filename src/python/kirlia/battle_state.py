"""Conservative event ledger for partially observed Champions battles.

Observed effects persist across frames. Missing observations remain unknown;
animation text never proves that all events in a turn were seen.
"""
from copy import deepcopy
import re
from .effect_events import EffectReducer, STATS as STAT_NAMES

MAJOR = {'slp', 'brn', 'par', 'psn', 'tox', 'frz', None}
GUARDS = {'protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','burningbulwark'}
PERSONAL_GUARDS = GUARDS | {'obstruct','maxguard'}
STALL_MOVES = PERSONAL_GUARDS | {'endure', 'quickguard', 'wideguard'}


class BattleLedger:
    def __init__(self):
        self.turn = 0
        self.practice_guards = False
        self.guard_votes = {}
        self.capture_epoch = None
        self.turn_source = 'unknown'
        self.mons = {'own': {}, 'opponent': {}}
        self.field = {'weather': None, 'terrain': None, 'trickroom': None}
        self.sides = {'own': {}, 'opponent': {}}
        self.seen = set()
        self.resolving = False
        self.decision_open = False
        self.slots = {'own': {}, 'opponent': {}}
        self.forms = {'own': {}, 'opponent': {}}
        self.issues = []
        self.reducer = EffectReducer()

    def mon(self, side, species):
        species = self.forms[side].get(species, species)
        return self.mons[side].setdefault(species, {'status': None, 'status_known': False, 'boosts': {},
            'volatiles': {}, 'item_active': None, 'fainted': False, 'hp': None, 'last_move': None,
            'active_turns': None})

    @staticmethod
    def start_rest(record, turn, decrement=(1,1)):
        # Only a resolved success banner calls this (never the use line).
        if turn <= 0:
            record.pop('rest_sleep', None)
            return
        previous=record.get('rest_sleep')
        # If this appears to repeat an earlier success banner without a new
        # resolved Rest use, do not silently restart a previously known clock.
        remaining=[3,3] if not previous or previous['started_turn']==turn or (
            record.get('last_move')=='rest' and record.get('last_move_turn')==turn) else [previous['remaining'][0],3]
        record['rest_sleep'] = {'source':'confirmed Rest success', 'started_turn':turn,
                                'remaining':remaining, 'decrement':list(decrement),
                                'accounted_turns':{str(turn):'rest'}}

    @staticmethod
    def account_rest_turn(record, turn, decrement=None):
        sleep = record.get('rest_sleep')
        if not sleep or turn <= sleep['started_turn']:
            return
        kind='unobserved' if decrement is None else 'no_action' if decrement==(0,0) else 'attempt'
        prior=sleep['accounted_turns'].get(str(turn))
        if prior:
            if decrement is None or prior==kind:
                return
            # Conflicting chronology cannot establish an exact Rest duration.
            record.pop('rest_sleep',None)
            return
        sleep['accounted_turns'][str(turn)]=kind
        low, high = sleep['remaining']
        if decrement is None:
            # No identified action opportunity: at most one ordinary action
            # could have occurred. Retain the unconsumed upper bound and do
            # not present elapsed turns as exact sleep consumption.
            sleep['remaining'] = [max(1,low-sleep['decrement'][1]),high]
        else:
            dmin, dmax = decrement
            if high <= dmin:
                # A further confirmed inability contradicts this Rest's
                # duration; do not carry a disproven cause into the simulator.
                record.pop('rest_sleep',None)
            else:
                sleep['remaining'] = [max(1, low-dmax), high-dmin]

    def set_form(self, side, base, form):
        if self.forms[side].get(base) == form:
            return
        prior = self.forms[side].get(base, base)
        record = self.mon(side, prior)
        self.mons[side].pop(prior)
        self.forms[side][base] = form
        record['mega_turn'] = self.turn
        record['volatiles'].pop('typechange',None)
        for records in self.mons.values():
            for target in records.values():
                trap = target['volatiles'].get('partiallytrapped')
                if trap and trap['side'] == side and trap['actor'] == prior:
                    trap['actor'] = form
        record.pop('pending_mega',None)
        self.mons[side][form] = record
        for slot, species in self.slots[side].items():
            if species == prior:
                self.slots[side][slot] = form

    def lose_item(self, side, species):
        record = self.mon(side, species)
        if record['item_active'] is False:
            return
        record.update(item_active=False, item_source='observed item loss')
        record['volatiles']['itemlost'] = {'turn': self.turn, 'source': 'observed item loss'}

    def faint(self,record):
        health = record.get('health') or ''
        zero = '0/'+health.split('/')[-1].strip() if '/' in health else '0%'
        if self.practice_guards:
            record.pop('protect_chain',None)
            record.pop('protected_turn',None)
        record.update(fainted=True, hp=0, health=zero, boosts={}, volatiles={}, was_active=True)
        record.pop('rest_sleep',None)

    def advance(self, turn, source):
        if turn <= self.turn:
            return
        delta = turn-self.turn if self.turn else turn-1
        for side in self.mons.values():
            for record in side.values():
                if record.get('status') != 'slp':
                    record.pop('rest_sleep',None)
                elif record.get('rest_sleep'):
                    # Unknown opportunities only widen the timer. A gap in
                    # frames is not evidence of a sleep tick.
                    for elapsed in range(self.turn,turn):
                        self.account_rest_turn(record,elapsed)
        self.turn, self.turn_source = turn, source
        self.guard_votes.clear()
        self.seen.clear()
        self.reducer.pending.clear()
        for side in self.mons.values():
            for record in side.values():
                pending=record.get('pending_stat_change')
                if pending and pending['turn'] < turn:
                    if pending.get('applied'):
                        record.pop('pending_stat_change',None)
                    else:
                        pending['reason']='Previous execution unresolved. No stat-stage change was assumed.'
                for volatile in ('protect', 'flinch', 'followme', 'ragepowder', 'wideguard', 'quickguard'):
                    record['volatiles'].pop(volatile, None)
                trap = record['volatiles'].get('partiallytrapped')
                if trap:
                    trap['remaining'] = [max(0,n-delta) for n in trap['remaining']]
                    if not trap['remaining'][-1]:
                        del record['volatiles']['partiallytrapped']
                if record.get('protected_turn',turn) < turn-1:
                    record.pop('protect_chain',None)
                    record.pop('protected_turn',None)
                if record['active_turns'] is not None and not record['fainted']:
                    # A switch-in can be visible during the previous turn's
                    # animations, before it has had a chance to act.
                    waiting = record.pop('awaiting_first_action',False)
                    record['active_turns'] += max(0,delta-int(waiting))
        for effects in (self.field, self.sides['own'], self.sides['opponent']):
            for key, effect in list(effects.items()):
                if effect and effect.get('remaining'):
                    effect['remaining'] = [max(0, n-delta) for n in effect['remaining']]
                    if effect['remaining'][1] == 0:
                        effects[key] = None

    def effect(self, name, side=None, duration=None, source='observed text'):
        record = {'id': name, 'source': source, 'started_turn': self.turn, 'remaining': duration}
        if side:
            self.sides[side][name] = record
        elif name in ('sunnyday', 'raindance', 'sandstorm', 'snow'):
            self.field['weather'] = record
        elif name in ('electricterrain', 'grassyterrain', 'psychicterrain', 'mistyterrain'):
            self.field['terrain'] = record
        else:
            self.field[name] = record

    def update_active(self, active, *, from_preview=False, confirm_decision=False):
        for side, rows in active.items():
            previous_slots = self.slots[side].copy()
            visible = {row['species'] for row in rows}
            if confirm_decision and self.decision_open and len(visible)==2:
                for species, record in self.mons[side].items():
                    if species not in visible and record.get('was_active'):
                        self.account_rest_turn(record,self.turn,(0,0))
            for row in rows:
                species = row['species']
                record = self.mon(side, species)
                if from_preview and self.turn==1 and record['active_turns'] is None:
                    record['active_turns'] = 0
                slot = int(row.get('x', .1 if side == 'own' else .6) >= (.22 if side == 'own' else .75))
                previous = previous_slots.get(slot)
                if previous and previous != species:
                    if previous not in visible and previous not in (
                        self.reducer.combos_active(self).get(side,{}).get('partner'),
                        self.reducer.combos_active(self).get(side,{}).get('host')
                    ):
                        old = self.mon(side, previous)
                        old.update(boosts={},volatiles={},active_turns=None,last_move=None)
                        old.pop('last_move_turn',None)
                        old.pop('pending_stat_change',None)
                        old.pop('awaiting_first_action',None)
                        old.pop('protect_chain',None)
                        old.pop('protected_turn',None)
                        self.guard_votes.pop((side,previous),None)
                    if species not in previous_slots.values():
                        # Entry/activation banners can appear before the first HUD
                        # that identifies their user. Clear only on withdrawal.
                        record['active_turns']=0
                        if self.turn and not self.decision_open:
                            record['awaiting_first_action'] = True
                if self.decision_open:
                    record.pop('awaiting_first_action',None)
                # A surviving partner can move into the other HUD slot. Its
                # defensive setup and active-turn history stay on the field.
                for old_slot,occupant in previous_slots.items():
                    if old_slot!=slot and occupant==species and self.slots[side].get(old_slot)==species:
                        del self.slots[side][old_slot]
                self.slots[side][slot] = species
                record['was_active'] = True
                if record.get('confirmed_faint'):
                    row.update(hp=0, health=record['health'])
                elif row.get('hp') is not None:
                    record['hp'] = row['hp']
                    record['health'] = row.get('health')
                    record['fainted'] = row['hp'] <= 0
                    if record['fainted']:
                        self.faint(record)
                row['battle'] = deepcopy(record)

        self.clear_departed_traps()

    def clear_departed_traps(self):
        for records in self.mons.values():
            for record in records.values():
                trap = record['volatiles'].get('partiallytrapped')
                if trap and (trap['actor'] not in self.slots[trap['side']].values() or
                             self.mons[trap['side']].get(trap['actor'],{}).get('fainted')):
                    del record['volatiles']['partiallytrapped']

    def observe_capture_epoch(self, epoch):
        """A switch or failed guard could have occurred during a gap."""
        if self.capture_epoch is not None and self.capture_epoch != epoch:
            self.guard_votes.clear()
            for side in self.mons.values():
                for row in side.values():
                    row.pop('protected_turn',None)
                    row.pop('protect_chain',None)
                    if row.get('last_move') in STALL_MOVES:
                        row.pop('last_move_turn',None)
        self.capture_epoch = epoch

    def guard_success(self, text, capture):
        """Only count a matching success after a personal guard by this active."""
        hit = re.fullmatch(r"(?:the opposing )?(.+?) protected (itself|itsel|itse f)[!. ]*", text, re.I)
        brace = re.fullmatch(r"(?:the opposing )?(.+?) (?:braced itself|is bracing itself)[!. ]*",text,re.I)
        team = re.fullmatch(r"(quick guard|wide guard) protected (the opposing team|your team)[!. ]*",text,re.I)
        if team:
            side = 'opponent' if team[2].lower()=='the opposing team' else 'own'
            moves = {advisor_id(team[1])}
        elif hit or brace:
            side = 'opponent' if text.lower().startswith('the opposing ') else 'own'
            moves = PERSONAL_GUARDS if hit else {'endure'}
        else:
            return
        actors = [mon for mon in self.slots[side].values()
                  if self.mon(side,mon).get('last_move_turn') == self.turn
                  and self.mon(side,mon).get('last_move') in moves]
        if not team:
            label = advisor_id((hit or brace)[1])
            actors = [mon for mon in actors if self.forms[side].get(label,label)==mon]
        if len(actors)!=1:
            return
        actor = actors[0]
        row = self.mon(side,actor)
        if row.get('fainted') or row.get('protected_turn') == self.turn:
            return
        if capture:
            frames = self.guard_votes.setdefault((side,actor), set())
            if any(t == capture[0] or f == capture[1] for t,f in frames):
                return
            frames.add(tuple(capture))
            if len(frames) < 2:
                return
        elif hit and hit[2].lower() != 'itself':
            return
        previous = row.get('protected_turn')
        row['protect_chain'] = min(6, row.get('protect_chain',0)+1) if previous == self.turn-1 else 1
        row['protected_turn'] = self.turn

    def ingest(self, lines, normalized, advisor, decision=None):
        # A turn number is accepted only from the most recent visible log page.
        explicit = [int(n) for n in re.findall(r'\bTurn\s+(\d{1,3})\b', ' '.join(line['text'] for line in lines), re.I)]
        if explicit:
            self.advance(max(explicit), 'visible turn label')
        decision = ('movetime' in normalized or advisor.phase == 'move_selection') if decision is None else decision
        if decision and not self.decision_open:
            if not self.turn:
                self.advance(1, 'inferred decision cycle; may have joined mid-match')
            elif self.resolving and not explicit:
                self.advance(self.turn+1, 'inferred decision cycle')
            self.resolving = False
        self.decision_open = decision
        for line in lines:
            if not .50 < line['y'] < .87:
                continue
            text = line['text'].strip()
            if self.practice_guards and (' protected ' in text.lower() or 'brac' in text.lower()):
                self.guard_success(text,line.get('capture'))
            key = (self.turn, advisor_id(text))
            if key in self.seen:
                continue
            self.seen.add(key)
            if len(self.seen) > 400:
                self.seen = {key}
            lower = text.lower().replace('’', "'")
            if ' used ' in lower:
                self.resolving = True
            if self.reducer.read(self,advisor,lower):
                continue
            # Match the subject alone. Joining "Basculegion fainted" would
            # produce the valid but different species ID basculegionf.
            subject = re.split(r"\s+(?:fainted|used|hung on|protected|flinched|has mega[ -]evolved|mega[ -]evolved)\b|['’]s\b", text, maxsplit=1, flags=re.I)[0]
            mons = advisor.match('species', subject)
            ended_confusion = re.fullmatch(r"(?:the opposing )?(.+?)\s+sn[a-z ]{2,9} out of (?:its )?confusion[!.]?",lower)
            if ended_confusion:
                side = 'opponent' if lower.startswith('the opposing ') else 'own'
                roster = set(self.slots[side].values()) | set(advisor.opponent_team if side=='opponent' else advisor.own_team)
                candidates = advisor.nameplate(ended_confusion[1],roster) if roster else []
                if len(candidates)==1:
                    mon = candidates[0]['id']
                    self.mon(side,self.forms[side].get(mon,mon))['volatiles'].pop('confusion',None)
                    continue
            actor = mons[0]['id'] if len(mons) == 1 else None
            side = None
            if actor:
                own = actor in advisor.own_team or actor in self.slots['own'].values()
                foe = actor in advisor.opponent_team or actor in self.slots['opponent'].values()
                side = 'opponent' if lower.startswith('the opposing ') else 'own' if own and not foe else 'opponent' if foe and not own else None
                # The plain "X used" form denotes our slot in Champions.
                if not side and not lower.startswith('the opposing') and (re.match(r'^.+? used ', lower) or
                        (own and advisor_id(lower).startswith(actor))):
                    side = 'own'
            record = self.mon(side, actor) if side else None
            if side and actor:
                if 'is reacting to' in lower:
                    stones = [item for item in advisor.match('items',text) if item.get('megaStone')]
                    if len(stones)==1:
                        stone = stones[0]
                        form = stone['megaStone'].get(advisor.data['species'][actor]['name'])
                        if form and advisor_id(form) in advisor.data['species']:
                            advisor.note(actor,side=side,item=stone['id'],source='Mega Stone reaction')
                            record['pending_mega'] = advisor_id(form)
                            if side == 'opponent':
                                advisor.mega_pending.add(actor)
                if 'mega evolved' in lower or 'mega-evolved' in lower:
                    from .form_identity import registered_source
                    base = registered_source(advisor, actor)
                    forms = [row['id'] for row in advisor.data['species'].values() if row.get('isMega') and
                        registered_source(advisor,row['id']) == base and
                        advisor_id('Mega '+row.get('baseSpecies', '')+' '+row.get('forme', '').replace('Mega','').replace('-',' ')) in advisor_id(text)]
                    # Mega Garchomp is a prefix of Mega Garchomp Z.
                    forms.sort(key=len, reverse=True)
                    pending = record.pop('pending_mega',None)
                    form = pending or (forms[0] if forms else None)
                    if pending and forms and pending not in forms:
                        form = None
                    if form and base not in self.forms[side]:
                        self.set_form(side, base, form)
                        abilities = set(advisor.data['species'][form]['abilities'].values())
                        if len(abilities)==1:
                            advisor.note(form,side=side,ability=advisor_id(abilities.pop()),source='observed Mega evolution')
                actor = self.forms[side].get(actor, actor)
                record = self.mon(side, actor)
            if record is not None:
                if 'withdrew ' in lower or 'come back' in lower:
                    record.update(boosts={},volatiles={},active_turns=None,last_move=None)
                    self.guard_votes.pop((side,actor),None)
                    for name in ('protect_chain','protected_turn','last_move_turn','awaiting_first_action','pending_stat_change'):
                        record.pop(name,None)
                    for slot,occupant in list(self.slots[side].items()):
                        if occupant==actor:
                            del self.slots[side][slot]
                if 'sent out ' in lower:
                    record.update(active_turns=0,was_active=True)
                    if self.turn and not self.decision_open:
                        record['awaiting_first_action'] = True
                for phrases, status in ((('fell asleep', 'is fast asleep'), 'slp'), (('was burned', 'was burnt'), 'brn'),
                    (('is paralyzed', 'was paralyzed'), 'par'), (('badly poisoned',), 'tox'),
                    (('was poisoned',), 'psn'), (('was frozen', 'frozen solid'), 'frz')):
                    if any(phrase in lower for phrase in phrases):
                        if status!='slp' or ('fell asleep' in lower and
                            (record.get('rest_sleep') or {}).get('started_turn')!=self.turn):
                            record.pop('rest_sleep',None)
                        record.update(status=status, status_known=True)
                if any(phrase in lower for phrase in ('woke up', 'thawed out', 'cured of', 'healed its burn')):
                    record.pop('rest_sleep',None)
                    record.update(status=None, status_known=True)
                if re.search(r'\bfainted\b', lower):
                    self.faint(record)
                    record['confirmed_faint'] = True
                    continue
                if 'disguise was busted' in lower:
                    record['disguise_busted'] = True
                patterns = {'confusion': ('became confused', 'is confused'), 'taunt': ('fell for the taunt', 'was taunted'),
                    'encore': ('received an encore',), 'disable': ('was disabled',), 'substitute': ('put in a substitute',),
                    'leechseed': ('was seeded',), 'yawn': ('grew drowsy',), 'protect': ('protected itself',),
                    'recharge': ('must recharge',)}
                for name, phrases in patterns.items():
                    if name == 'protect' and self.practice_guards:
                        continue
                    if any(phrase in lower for phrase in phrases):
                        entry = {'source': 'observed text', 'turn': self.turn}
                        if name == 'encore' and record.get('last_move'):
                            entry['move'] = record['last_move']
                        record['volatiles'][name] = entry
                for name, phrase in (('confusion', 'snapped out of'), ('taunt', 'taunt wore off'),
                    ('encore', 'encore ended'), ('disable', 'no longer disabled'), ('substitute', 'substitute faded')):
                    if phrase in lower:
                        record['volatiles'].pop(name, None)
                used = re.match(r'^(?:the opposing\s+)?(.+?)\s+used\s+(.+?)[!.]?$', lower)
                if used:
                    moves = advisor.match('moves', used[2])
                    if len(moves) == 1:
                        record['last_move'] = moves[0]['id']
                        record['last_move_turn'] = self.turn
                        record.pop('awaiting_first_action',None)
                        if record['active_turns'] is None:
                            record['active_turns'] = 0
                        if record['last_move'] not in (STALL_MOVES if self.practice_guards else GUARDS):
                            self.guard_votes.pop((side,actor),None)
                            record.pop('protected_turn',None)
                            record.pop('protect_chain',None)
                        self.reducer.infer_move(self,advisor,side,actor,moves[0])
                herb = 'returned its stats to normal' in lower and 'white herb' in lower
                if herb:
                    record['boosts']={k:v for k,v in record['boosts'].items() if v>0}
                if herb or any(phrase in lower for phrase in ('ate its', 'used up its', 'consumed', 'lost its', 'knocked off', 'hung on using its focus sash')):
                    self.lose_item(side, actor)
                    items = advisor.match('items', text)
                    if len(items) == 1:
                        advisor.note(actor, side=side, item=items[0]['id'], source='observed item loss/consumption')
                if 'protected itself' in lower and not self.practice_guards:
                    previous = record.get('protected_turn')
                    if previous!=self.turn:
                        record['protect_chain'] = record.get('protect_chain', 0)+1 if previous == self.turn-1 else 1
                        record['protected_turn'] = self.turn

        self.clear_departed_traps()

    def snapshot(self):
        return deepcopy({'turn': self.turn, 'turn_source': self.turn_source, 'field': self.field,
                         'sides': self.sides, 'pokemon': self.mons, 'forms': self.forms,
                         'interactions': self.reducer.combos_active(self),
                         'effect_evidence': self.reducer.effects,
                         'coverage': 'Partial observed ledger; unobserved effects may exist.'})


def advisor_id(text):
    return re.sub('[^a-z0-9]', '', text.lower())
