"""Conservative event ledger for partially observed Champions battles.

Observed effects persist across frames. Missing observations remain unknown;
animation text never proves that all events in a turn were seen.
"""
from copy import deepcopy
import re

STAT_NAMES = {'attack': 'atk', 'defense': 'def', 'spatk': 'spa', 'specialattack': 'spa',
              'spdef': 'spd', 'specialdefense': 'spd', 'speed': 'spe', 'accuracy': 'accuracy', 'evasiveness': 'evasion'}
MAJOR = {'slp', 'brn', 'par', 'psn', 'tox', 'frz', None}
VOLATILES = {'confusion', 'taunt', 'encore', 'disable', 'substitute', 'leechseed', 'yawn', 'protect', 'recharge', 'flinch', 'followme', 'ragepowder', 'wideguard', 'quickguard'}
SIDE_CONDITIONS = {'tailwind', 'reflect', 'lightscreen', 'auroraveil', 'safeguard', 'mist', 'wideguard', 'quickguard'}
GUARDS = {'protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','burningbulwark'}


class BattleLedger:
    def __init__(self):
        self.turn = 0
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

    def mon(self, side, species):
        species = self.forms[side].get(species, species)
        return self.mons[side].setdefault(species, {'status': None, 'status_known': False, 'boosts': {},
            'volatiles': {}, 'item_active': None, 'fainted': False, 'hp': None, 'last_move': None,
            'active_turns': None})

    def set_form(self, side, base, form):
        if self.forms[side].get(base) == form:
            return
        prior = self.forms[side].get(base, base)
        record = self.mon(side, prior)
        self.mons[side].pop(prior)
        self.forms[side][base] = form
        record['mega_turn'] = self.turn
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

    @staticmethod
    def faint(record):
        health = record.get('health') or ''
        zero = '0/'+health.split('/')[-1].strip() if '/' in health else '0%'
        record.update(fainted=True, hp=0, health=zero, boosts={}, volatiles={}, was_active=True)

    def advance(self, turn, source):
        if turn <= self.turn:
            return
        delta = turn-self.turn if self.turn else turn-1
        self.turn, self.turn_source = turn, source
        self.seen.clear()
        for side in self.mons.values():
            for record in side.values():
                for volatile in ('protect', 'flinch', 'followme', 'ragepowder', 'wideguard', 'quickguard'):
                    record['volatiles'].pop(volatile, None)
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

    def update_active(self, active, *, from_preview=False):
        for side, rows in active.items():
            previous_slots = self.slots[side].copy()
            visible = {row['species'] for row in rows}
            for row in rows:
                species = row['species']
                record = self.mon(side, species)
                if from_preview and self.turn==1 and record['active_turns'] is None:
                    record['active_turns'] = 0
                record['was_active'] = True
                slot = int(row.get('x', .1 if side == 'own' else .6) >= (.22 if side == 'own' else .75))
                previous = previous_slots.get(slot)
                if previous and previous != species:
                    if previous not in visible:
                        old = self.mon(side, previous)
                        old.update(boosts={},volatiles={},active_turns=None,last_move=None)
                        old.pop('last_move_turn',None)
                        old.pop('awaiting_first_action',None)
                        old.pop('protect_chain',None)
                        old.pop('protected_turn',None)
                    if species not in previous_slots.values():
                        record.update(boosts={},volatiles={},active_turns=0)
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
                if record.get('confirmed_faint'):
                    row.update(hp=0, health=record['health'])
                elif row.get('hp') is not None:
                    record['hp'] = row['hp']
                    record['health'] = row.get('health')
                    record['fainted'] = row['hp'] <= 0
                    if record['fainted']:
                        self.faint(record)
                row['battle'] = deepcopy(record)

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
            key = (self.turn, advisor_id(text))
            if key in self.seen:
                continue
            self.seen.add(key)
            if len(self.seen) > 400:
                self.seen = {key}
            lower = text.lower().replace('’', "'")
            if ' used ' in lower:
                self.resolving = True
            # Match the subject alone. Joining "Basculegion fainted" would
            # produce the valid but different species ID basculegionf.
            subject = re.split(r"\s+(?:fainted|used|hung on|protected|flinched)\b|['’]s\b", text, maxsplit=1, flags=re.I)[0]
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
            lower = re.sub(r'\b(sharply|drastically|harshly|severely) (rose|fell)\b',r'\2 \1',lower)
            stat = re.search(r"'s\s+(.+?)\s+(rose|fell)(?:\s+(sharply|drastically|harshly|severely))?[!.]?$", lower)
            if stat:
                stat_ids = [STAT_NAMES.get(advisor_id(name)) for name in stat[1].split(' and ')]
            if stat and all(stat_ids):
                delta = (3 if stat[3] in ('drastically', 'severely') else 2 if stat[3] else 1)*(1 if stat[2] == 'rose' else -1)
                for subject in lower[:stat.start()].split(' and '):
                    side = 'opponent' if subject.startswith('the opposing ') else 'own'
                    roster = set(self.slots[side].values()) | set(advisor.opponent_team if side=='opponent' else advisor.own_team)
                    name = subject.removeprefix('the opposing ')
                    matches = advisor.nameplate(name,roster) if roster else [
                        member for member in mons if advisor_id(name)==advisor_id(member['name'])]
                    if len(matches)!=1:
                        continue
                    ident = matches[0]['id']
                    record = self.mon(side,self.forms[side].get(ident,ident))
                    # The event stream and full-frame OCR can spell the same
                    # actor differently. Count the same displayed message once.
                    event = ('stat',side,record.get('active_turns'),ident,tuple(stat_ids),delta)
                    if event not in self.seen:
                        self.seen.add(event)
                        for stat_id in stat_ids:
                            record['boosts'][stat_id] = max(-6,min(6,record['boosts'].get(stat_id,0)+delta))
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
                    base = advisor_id(advisor.data['species'][actor].get('baseSpecies', actor))
                    forms = [row['id'] for row in advisor.data['species'].values() if row.get('isMega') and
                        advisor_id(row.get('baseSpecies', '')) == base and
                        advisor_id('Mega '+row.get('baseSpecies', '')+' '+row.get('forme', '').replace('Mega','').replace('-',' ')) in advisor_id(text)]
                    form = record.pop('pending_mega',None) or (forms[0] if len(forms)==1 else None)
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
                    for name in ('protect_chain','protected_turn','last_move_turn','awaiting_first_action'):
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
                        record.update(status=status, status_known=True)
                if any(phrase in lower for phrase in ('woke up', 'thawed out', 'cured of', 'healed its burn')):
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
                    if any(phrase in lower for phrase in phrases):
                        record['volatiles'][name] = {'source': 'observed text', 'turn': self.turn}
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
                        if record['last_move'] not in GUARDS:
                            record.pop('protected_turn',None)
                            record.pop('protect_chain',None)
                if "power of" in lower and "fire-type moves rose" in lower:
                    record['volatiles']['flashfire']={'turn':self.turn,'source':'observed text'}
                herb = 'returned its stats to normal' in lower and 'white herb' in lower
                if herb:
                    record['boosts']={k:v for k,v in record['boosts'].items() if v>0}
                if herb or any(phrase in lower for phrase in ('ate its', 'used up its', 'consumed', 'lost its', 'knocked off', 'hung on using its focus sash')):
                    self.lose_item(side, actor)
                    items = advisor.match('items', text)
                    if len(items) == 1:
                        advisor.note(actor, side=side, item=items[0]['id'], source='observed item loss/consumption')
                if 'protected itself' in lower:
                    previous = record.get('protected_turn')
                    if previous!=self.turn:
                        record['protect_chain'] = record.get('protect_chain', 0)+1 if previous == self.turn-1 else 1
                        record['protected_turn'] = self.turn
            if 'twisted the dimensions' in lower:
                self.effect('trickroom', duration=[5, 5])
            if 'dimensions returned to normal' in lower:
                self.field['trickroom'] = None
            weather = {'sunnyday': ('sunlight turned harsh', 'sunlight is strong'), 'raindance': ('started to rain', 'rain continues'),
                       'sandstorm': ('sandstorm kicked up', 'sandstorm is raging'), 'snow': ('started to snow', 'snow is falling')}
            for name, phrases in weather.items():
                if any(phrase in lower for phrase in phrases):
                    if phrases[0] in lower:
                        # A weather rock can extend an unidentified setter.
                        # A newly evolved weather setter holds its Mega Stone.
                        ability = {'sunnyday':'drought','raindance':'drizzle','sandstorm':'sandstream','snow':'snowwarning'}[name]
                        mega_setter = any(self.mon(side,form).get('mega_turn')==self.turn and
                            advisor.known[side].get(form,{}).get('ability')==ability
                            for side,forms in self.forms.items() for form in forms.values())
                        self.effect(name,duration=[5,5] if mega_setter else [5,8])
                    elif not self.field['weather'] or self.field['weather']['id'] != name:
                        self.effect(name)
            if any(phrase in lower for phrase in ('sunlight faded', 'rain stopped', 'sandstorm subsided', 'snow stopped')):
                self.field['weather'] = None
            for name, phrase in (('grassyterrain', 'grass grew to cover'), ('electricterrain', 'electric current ran'),
                                ('psychicterrain', 'battlefield got weird'), ('mistyterrain', 'mist swirled around')):
                if phrase in lower:
                    self.effect(name,duration=[5,8])
            if any(phrase in lower for phrase in ('grass disappeared', 'electricity disappeared', 'weirdness disappeared', 'mist disappeared')):
                self.field['terrain'] = None
            # Champions says "A tailwind started blowing on your side!".
            # Only an actual effect banner can start a timer. A move name,
            # move description or a failed attempt is insufficient.
            team_side = ('opponent' if any(p in lower for p in ('opposing team','opposing side',"opponent's side","opponent's team")) else
                         'own' if 'your team' in lower or 'your side' in lower else None)
            if team_side:
                for name, pattern in (('tailwind', 'tailwind'), ('reflect', 'reflect'), ('lightscreen', 'light screen'), ('auroraveil', 'aurora veil')):
                    if pattern in lower:
                        if any(p in lower for p in ('petered out', 'wore off', 'disappeared', 'stopped blowing', 'died down')):
                            self.sides[team_side][name] = None
                        elif (any(p in lower for p in ('blew','started blowing','stronger against','raised','protected','made'))
                              and not (name=='tailwind' and self.sides[team_side].get(name))):
                            self.effect(name, team_side, [4, 4] if name == 'tailwind' else [5, 8])

    def snapshot(self):
        return deepcopy({'turn': self.turn, 'turn_source': self.turn_source, 'field': self.field,
                         'sides': self.sides, 'pokemon': self.mons, 'forms': self.forms, 'coverage': 'Partial observed ledger; unobserved effects may exist.'})


def advisor_id(text):
    return re.sub('[^a-z0-9]', '', text.lower())
