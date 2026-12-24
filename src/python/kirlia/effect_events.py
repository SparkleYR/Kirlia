"""Convert battle text into effects with side, source, and turn provenance."""
from difflib import SequenceMatcher
import re

STATS = {'atk':'atk','attack':'atk','def':'def','defense':'def','spatk':'spa','specialattack':'spa',
         'spdef':'spd','specialdefense':'spd','speed':'spe','accuracy':'accuracy',
         'evasiveness':'evasion','evasion':'evasion'}
COMBAT_STATS = ('atk','def','spa','spd','spe')
SIDE_TIMERS = {'tailwind': (4,4), 'reflect': (5,8), 'lightscreen': (5,8), 'auroraveil': (5,8),
               'safeguard': (5,5), 'mist': (5,5), 'luckychant': (5,5),
               'wideguard': (1,1), 'quickguard': (1,1), 'matblock': (1,1), 'craftyshield': (1,1)}
HAZARDS = {'stealthrock':1, 'spikes':3, 'toxicspikes':2, 'stickyweb':1}
FIELD_TIMERS = {'trickroom':(5,5),'magicroom':(5,5),'wonderroom':(5,5),'gravity':(5,5),
                'watersport':(5,5),'mudsport':(5,5),'fairylock':(2,2)}
WEATHER = {'sunnyday': ('sunlight turned harsh','sunlight is strong','sunlight faded','sunlight faded'),
           'raindance': ('started to rain','rain continues','rain stopped','rain stopped'),
           'sandstorm': ('sandstorm kicked up','sandstorm is raging','sandstorm subsided','sandstorm subsided'),
           'snow': ('started to snow','snow is falling','snow stopped','snow stopped')}
TERRAIN = {'grassyterrain': ('grass grew to cover','grass disappeared'),
           'electricterrain': ('electric current ran','electricity disappeared'),
           'psychicterrain': ('battlefield got weird','weirdness disappeared'),
           'mistyterrain': ('mist swirled around','mist disappeared')}
EXTENDERS={'sunnyday':('drought','heatrock'),'raindance':('drizzle','damprock'),
           'sandstorm':('sandstream','smoothrock'),'snow':('snowwarning','icyrock'),
           'grassyterrain':('grassysurge','terrainextender'),'electricterrain':('electricsurge','terrainextender'),
           'mistyterrain':('mistysurge','terrainextender'),'psychicterrain':('psychicsurge','terrainextender')}


def key(s):
    return re.sub('[^a-z0-9]', '', s.lower())


def alias_prefix(text):
    return re.sub(r"^(?:[\W_]*(?:th[e]?\s*)?)?[o�]?p{0,2}os[i1l]n[g]?[\W_]*", '', text, flags=re.I)


def opposing(text):
    # The effect and full roster still have to agree on an actor.
    return bool(re.search(r'opp[o0]s[i1l]n|opposin|oppos\W?|pposing|opposi\w?\s*side', text, re.I))


def side_from(text):
    if 'your' in text:
        return 'own'
    if opposing(text) or 'opponent' in text or re.search(r'\bopposin.{0,3}ide\b', text):
        return 'opponent'


def roster_actor(ledger, advisor, text, side, last=None):
    label = alias_prefix(text).strip(' -!:')
    active = set(ledger.slots[side].values())
    roster = active | set(advisor.opponent_team if side == 'opponent' else advisor.own_team)
    if not roster and key(label) in advisor.data['species']:
        return key(label)  # Exact species in an event before preview was read.
    for spelling in (label, *label.split()[-2:]):
        alias = advisor.foe_aliases.get(key(spelling),()) if side == 'opponent' else ()
        if len(alias)==1:
            m=next(iter(alias))
            return ledger.forms[side].get(m,m)
    if side=='opponent':
        endings={next(iter(values)) for name,values in advisor.foe_aliases.items()
                 if len(values)==1 and len(name)>=5 and key(label).endswith(name)}
        if len(endings)==1:
            actor=endings.pop()
            return ledger.forms[side].get(actor,actor)
    by_name = {key(advisor.data['species'][m]['name']):m for m in roster}
    exact = [m for name,m in by_name.items() if name==key(label)]
    if len(exact)==1:
        return ledger.forms[side].get(exact[0],exact[0])
    scored=[]
    for name,m in by_name.items():
        if len(name)<5:
            continue
        end=key(label)
        score=max(SequenceMatcher(None,name,end).ratio(),
                  SequenceMatcher(None,name,end[-len(name):]).ratio())
        scored.append((score+(0.025 if m in active or m==last else 0),m))
    scored.sort(reverse=True)
    if scored and scored[0][0]>=.76 and (len(scored)==1 or scored[0][0]-scored[1][0]>.12):
        return ledger.forms[side].get(scored[0][1],scored[0][1])
    if last and last in active and scored and scored[0][1]==last and scored[0][0]>=.70:
        return last


def stat_ids(text):
    names=re.split(r'\s+and\s+|\s*,\s*',text)
    result=[]
    for name in names:
        value=key(name)
        if value in ('stats','allstats'):
            result.extend(COMBAT_STATS)
        elif value in STATS:
            result.append(STATS[value])
        else:
            close={v for k,v in STATS.items() if len(k)>3 and SequenceMatcher(None,k,value).ratio()>=.8}
            if len(close)!=1:
                return ()
            result.append(close.pop())
    return tuple(dict.fromkeys(result))


class EffectReducer:
    def __init__(self):
        self.last = None
        self.pending = {}
        self.combos = {}
        self.effects = []

    def log(self, ledger, effect, evidence, **detail):
        row={'turn':ledger.turn,'effect':effect,'evidence':evidence,**detail}
        if not self.effects or row!=self.effects[-1]:
            self.effects.append(row)
            del self.effects[:-30]

    def infer_move(self, ledger, advisor, side, actor, move):
        registered=advisor.own_team if side=='own' else advisor.opponent_team
        if actor not in registered and actor not in ledger.slots[side].values() and actor not in ledger.forms[side].values():
            return
        since=(ledger.turn,side,actor,move['id'])
        if self.last==since or ('executed',*since) in ledger.seen:
            return
        ledger.seen.add(('executed',*since))
        self.last=since
        field = key(move.get('sideCondition') or move.get('pseudoWeather') or move.get('weather') or move.get('terrain') or '')
        field = 'snow' if field=='snowscape' else field
        if field in SIDE_TIMERS and move.get('target')=='allySide':
            if not ledger.sides[side].get(field):
                ledger.effect(field,side,list(SIDE_TIMERS[field]),source='inferred from move execution')
                self.pending[since]=(ledger.sides[side], field, None, ledger.sides[side][field])
                self.log(ledger,field,'inferred from move execution',side=side,actor=actor)
        elif field in FIELD_TIMERS or field in WEATHER or field in TERRAIN:
            key_='weather' if field in WEATHER else 'terrain' if field in TERRAIN else field
            previous = ledger.field.get(key_)
            toggle = field in ('trickroom', 'magicroom', 'wonderroom')
            if not previous or previous['id'] != field or toggle:
                if toggle and previous:
                    # If the prior timer straddles expiry, OCR cannot establish
                    # which direction the room toggled. Wait for a start/end banner.
                    if previous.get('remaining') and previous['remaining'][0] == 0:
                        return
                    ledger.field[key_] = None
                else:
                    length = (self.field_window(ledger, advisor, field)
                              if field in EXTENDERS else list(FIELD_TIMERS[field]))
                    ledger.effect(field,duration=length,source='inferred from move execution')
                self.pending[since] = (ledger.field, key_, previous, ledger.field[key_])
                self.log(ledger,field,'inferred from move execution',side=side,actor=actor,
                         transition='end' if ledger.field[key_] is None else 'start')
        boosts = move.get('self',{}).get('boosts') or (move.get('boosts') if move.get('target')=='self' and not move.get('callbacks') else None)
        if boosts:
            record=ledger.mon(side,actor)
            record['pending_stat_change']={'turn':ledger.turn,'move':move['id'],'stages':boosts,
                                           'reason':'Move read. Hit or stat banner unconfirmed.'}
        if move['id']=='haze':
            for records in ledger.mons.values():
                for rec in records.values():
                    rec['boosts'].clear()
                    rec.pop('pending_stat_change',None)
            self.log(ledger,'stat reset','observed Haze execution')
        if move['id'] in ('brickbreak','psychicfangs','ragingbull') and move['category']!='Status':
            self.log(ledger,'screen removal','requires hit or end banner',side=side,actor=actor)

    def boost(self, ledger, side, actor, stats, delta, *, effect, evidence):
        record=ledger.mon(side,actor)
        changed=[]
        for stat in stats:
            tag=('effect stat',ledger.turn,side,actor,effect,stat,delta)
            if tag not in ledger.seen:
                ledger.seen.add(tag)
                record['boosts'][stat]=max(-6,min(6,record['boosts'].get(stat,0)+delta))
                changed.append(stat)
        if changed:
            self.log(ledger,effect,evidence,side=side,actor=actor,stats=changed,delta=delta)

    def combos_active(self, ledger):
        return {side: pair for side,pair in self.combos.items()
                if not any(ledger.mon(side,m)['fainted'] for m in (pair['host'],pair['partner']))}

    def commander(self, ledger, advisor, side, host, partner):
        pair={'host':host,'partner':partner,'turn':ledger.turn,'source':'observed Commander activation'}
        existing=self.combos_active(ledger).get(side)
        if existing and (existing['host'],existing['partner'])==(host,partner):
            return
        self.combos[side]=pair
        advisor.note(partner,side=side,ability='commander',source=pair['source'])
        ledger.mon(side,host)['was_active']=True
        ledger.mon(side,partner)['was_active']=True
        self.boost(ledger,side,host,COMBAT_STATS,2,effect='commander',evidence=pair['source'])

    def expire(self, ledger, side, effect, container):
        for command, (group, name, _, _) in list(self.pending.items()):
            if group is container and name == effect:
                del self.pending[command]
        container[effect]=None
        self.log(ledger,effect,'observed expiry',side=side)

    @staticmethod
    def field_window(ledger, advisor, name):
        ability,item=EXTENDERS[name]
        confirmed=[]
        possible=[]
        for side,roster in (('own',advisor.own_team),('opponent',advisor.opponent_team)):
            active = set(ledger.slots[side].values())
            for mon in roster:
                form=ledger.forms[side].get(mon,mon)
                if len(active)==2 and not {mon,form} & active:
                    continue
                record=(side,form)
                known=advisor.known[side].get(form,{})
                options={key(v) for v in advisor.data['species'][form]['abilities'].values()}
                if known.get('ability')==ability:
                    confirmed.append(record)
                if ability in options and (not known.get('ability') or known['ability']==ability):
                    possible.append(record)
        prior=ledger.reducer.last
        if prior and prior[0]==ledger.turn and (prior[3]==name or name=='snow' and prior[3] in {'snowscape','chillyreception'}):
            side,mon=prior[1:3]
            actor=(side,ledger.forms[side].get(mon,mon))
        elif len(possible)==len(confirmed)==1:
            actor=confirmed[0]
        else:
            return [5,8]
        side,mon=actor
        if ledger.mons[side].get(mon,{}).get('item_active') is False:
            return [5,5]
        held=advisor.known[side].get(mon,{}).get('item')
        return [8,8] if held==item else [5,5] if held else [5,8]

    def read_live_effect(self, ledger, advisor, text, last):
        # A move use alone proves neither successful trapping nor a type change.
        change = re.fullmatch(r"(?:the (opposing) )?(.+?)(?:'s (?:protean|libero))? (?:changed (?:its )?type to|became (?:the )?)(?: )?([a-z]+)(?:[ -]type)?[!.]?", text)
        bind = re.fullmatch(r"(?:the (opposing) )?(.+?) (was (?:trapped in|caught in|surrounded by)|was freed from|was released from) (?:the |a )?(?:fiery vortex|fire spin)[!.]?", text)
        event = change or bind
        if not event:
            return False
        side = 'opponent' if event[1] else 'own'
        mon = roster_actor(ledger, advisor, event[2], side)
        if not mon or mon not in ledger.slots[side].values():
            return True
        volatile = ledger.mon(side,mon)['volatiles']
        if change:
            kind = advisor.data['type_chart'].get(change[3])
            options = {key(x) for x in advisor.data['species'][mon]['abilities'].values()} & {'protean','libero'}
            known = advisor.known[side].get(mon,{}).get('ability')
            if (kind and last and last[1:3] == (side,mon) and len(options)==1 and
                    (not known or known in options) and 'typechange' not in volatile and
                    advisor.data['moves'][last[3]]['type'] == kind['name']):
                ability = options.pop()
                advisor.note(mon,side=side,ability=ability,source='observed type change')
                volatile['typechange'] = dict(type=kind['name'],ability=ability,turn=ledger.turn,consumed=True)
                self.log(ledger,'typechange','observed type change',side=side,actor=mon,type=kind['name'])
        elif 'from' in bind[3]:
            volatile.pop('partiallytrapped',None)
        elif last and last[3]=='firespin' and 'partiallytrapped' not in volatile:
            source, actor = last[1:3]
            if actor in ledger.slots[source].values() and (source,actor)!=(side,mon):
                item = advisor.known[source].get(actor,{}).get('item')
                volatile['partiallytrapped'] = dict(side=source,actor=actor,move='firespin',
                    turn=ledger.turn,remaining=[5,6],divisors=[8] if item and item!='bindingband' else [6,8])
                self.log(ledger,'partiallytrapped','observed Fire Spin activation',side=side,actor=mon)
        return True

    def read(self, ledger, advisor, text):
        """Return true when a structured effect consumed this line."""
        compact=key(text)
        side=side_from(text)
        last=self.last if self.last and self.last[0]==ledger.turn else None
        if getattr(advisor,'live_md',False) and self.read_live_effect(ledger,advisor,text,last):
            return True
        # A successful Rest has an explicit sleep-and-heal banner. A move
        # name alone can fail (e.g. terrain, full HP); only the success banner
        # establishes status. Resolve the named side/subject exactly, never
        # assign sleep to a merely plausible or similarly named Pokémon.
        rested = re.fullmatch(r'(?:the (opposing)\s+)?(.+?)\s+(slept and restored its hp|is fast asleep|woke up)[!.]?', text)
        if rested:
            actor_side = 'opponent' if rested[1] else 'own'
            label = key(rested[2])
            roster = set(advisor.opponent_team if actor_side=='opponent' else advisor.own_team)
            roster.update(ledger.slots[actor_side].values())
            aliases = advisor.foe_aliases.get(label, set()) if actor_side=='opponent' else set()
            exact = {m for m in roster if label in (m, key(advisor.data['species'][m]['name']))}
            possible = {ledger.forms[actor_side].get(m,m) for m in exact | (aliases & roster)}
            resolved=len(possible)==1
            if resolved:
                actor = possible.pop()
                record = ledger.mon(actor_side,actor)
                if not record.get('confirmed_faint'):
                    known=advisor.known[actor_side].get(actor,{}).get('ability')
                    options={key(v) for v in advisor.data['species'][actor]['abilities'].values()}
                    decrement=(2,2) if known=='earlybird' or options=={'earlybird'} else (1,2) if not known and 'earlybird' in options else (1,1)
                    if rested[3]=='slept and restored its hp':
                        record.update(status='slp', status_known=True)
                        ledger.start_rest(record,ledger.turn,decrement)
                        self.log(ledger,'rest','observed successful sleep-and-heal banner',side=actor_side,actor=actor)
                    elif rested[3]=='woke up':
                        record.pop('rest_sleep',None)
                        record.update(status=None,status_known=True)
                    else:
                        record.update(status='slp',status_known=True)
                        # Early Bird consumes two native sleep ticks per
                        # attempted action. Unknown ability retains a range.
                        ledger.account_rest_turn(record,ledger.turn,decrement)
                # Do not set a precise HP from prose; later HUD readings remain
                # the source of current HP and the paired-plan guard is intact.
            # Keep existing generic status recognition for fuzzy/unknown
            # ordinary sleep text; only exact Rest success is consumed.
            if rested[3]=='slept and restored its hp' or resolved:
                return True
        if re.search(r'\bswallow(?:ed|s)?\b|wasswallowed',text) and ('dondozo' in compact or 'tatsugiri' in compact):
            for option in ([side] if side else ('own','opponent')):
                roster=advisor.own_team if option=='own' else advisor.opponent_team
                hosts=[m for m in roster if m=='dondozo']
                partners=[m for m in roster if m.startswith('tatsugiri')]
                if len(hosts)==len(partners)==1 and re.search('swallowed.?by|wasswallowed',compact):
                    # Never pick a side solely from preview if both rosters have it.
                    other=advisor.opponent_team if option=='own' else advisor.own_team
                    if side or 'dondozo' not in other:
                        self.commander(ledger,advisor,option,hosts[0],partners[0])
                        return True
        if 'firetype' in compact and compact.endswith('rose') and ('power' in compact or 'flashfire' in compact):
            subject,_,_=text.partition("'s")
            if "'s" in text:
                actor_side=side or 'own'
                actor=roster_actor(ledger,advisor,subject,actor_side)
                if actor is None and actor_side=='opponent':
                    holders=[m for m in ledger.slots[actor_side].values() if
                             advisor.known[actor_side].get(m,{}).get('ability')=='flashfire']
                    actor=holders[0] if len(holders)==1 else None
                if actor and any(key(a)=='flashfire' for a in advisor.data['species'][actor]['abilities'].values()):
                    advisor.note(actor, side=actor_side, ability='flashfire', source='observed fire power banner')
                    ledger.mon(actor_side,actor)['volatiles']['flashfire']={'turn':ledger.turn,'source':'observed fire power banner'}
                    self.log(ledger,'flashfire','observed first boost',actor=actor,side=actor_side)
                    return True
        if ('nothappen' in compact or 'butitfailed' in compact or 'protecteditselffrom' in compact or
                'attackmissed' in compact or 'avoidedtheattack' in compact or 'noeffect' in compact
                or 'doesntaffect' in compact) and last:
            if 'failed' in compact or 'nothappen' in compact:
                pending = self.pending.pop(last, None)
                if pending:
                    group, name, previous, proposed = pending
                    # A later direct observation wins over an inferred effect.
                    if group.get(name) is proposed and (proposed is None or
                            proposed.get('source') == 'inferred from move execution'):
                        group[name] = previous
                        self.log(ledger,last[3],'inference cancelled by failure',side=last[1])
            r=ledger.mon(last[1],last[2])
            if (r.get('pending_stat_change') or {}).get('move')==last[3]:
                r['pending_stat_change']['reason']='Failure or target avoidance observed. Spread result may be partial.'
        if last and any(x in compact for x in ('supereffective','notveryeffective','acriticalhit')):
            record=ledger.mon(last[1],last[2])
            pending=record.get('pending_stat_change')
            species=advisor.data['species'][last[2]]
            ability=advisor.known[last[1]].get(last[2],{}).get('ability')
            modifiers={'simple','contrary'} & {key(x) for x in species['abilities'].values()}
            if pending and pending['turn']==ledger.turn and pending['move']==last[3] and not (modifiers and not ability):
                deterministic=advisor.data['moves'][last[3]].get('self',{}).get('boosts')
                if deterministic:
                    factor=-1 if ability=='contrary' else 2 if ability=='simple' else 1
                    for stat,delta in deterministic.items():
                        self.boost(ledger,last[1],last[2],(stat,),factor*delta,
                                   effect=last[3],evidence='hit banner and deterministic move effect')
                    # Keep the resolved delta until a stat banner confirms it.
                    pending.update(stages={k:v*factor for k,v in deterministic.items()},reason='Hit confirmed',
                                   applied=True)
        if 'stat' in compact and ('eliminatedallstatchanges' in compact or 'allstatchangeswereeliminated' in compact):
            for roster in ledger.mons.values():
                for r in roster.values():
                    r['boosts'].clear()
                    r.pop('pending_stat_change',None)
            return True
        match=re.search(r"'s\s+(.+?)\s+(?:(sharply|drastically|harshly|severely)\s+)?(rose|fell)(?:\s+(sharply|drastically|harshly|severely))?[.!]?$",text)
        if match and (stats:=stat_ids(match[1])):
            prefix=text[:match.start()]
            if ' and ' in prefix:
                degree=match[2] or match[4]
                delta=(3 if degree in ('drastically','severely') else 2 if degree else 1)*(1 if match[3]=='rose' else -1)
                for label in prefix.split(' and '):
                    which=side_from(label) or ('opponent' if side_from(prefix)=='opponent' else 'own')
                    actor=roster_actor(ledger,advisor,label,which)
                    if actor:
                        self.boost(ledger,which,actor,stats,delta,effect='stat banner',evidence='observed multi-target stat banner')
                return True
            side=side_from(prefix) or (last[1] if last and 'oppos' in key(prefix) else 'own')
            actor=roster_actor(ledger,advisor,prefix,side,last[2] if last and last[1]==side else None)
            if not actor and side=='own' and not opposing(prefix):
                side='opponent'
                actor=roster_actor(ledger,advisor,prefix,side,last[2] if last and last[1]==side else None)
            if not actor:
                return False
            degree=match[2] or match[4]
            delta=(3 if degree in ('drastically','severely') else 2 if degree else 1)*(1 if match[3]=='rose' else -1)
            pair=self.combos_active(ledger).get(side)
            record=ledger.mon(side,actor)
            pending=record.get('pending_stat_change')
            explained_by_move=bool(pending and pending['turn']==ledger.turn and
                                   all(pending['stages'].get(s)==delta for s in stats))
            if (not explained_by_move and record.get('policy_boost_turn')==ledger.turn and
                    delta==2 and set(stats).issubset({'atk','spa'})):
                tag=('weakness policy corroboration',ledger.turn,side,actor)
                if tag not in ledger.seen:
                    ledger.seen.add(tag)
                    self.log(ledger,'weaknesspolicy','stat banner corroborates item activation',side=side,actor=actor)
                return True
            if pair and pair['turn']==ledger.turn and pair['host']==actor and delta==2 and set(stats).issubset(COMBAT_STATS):
                return True
            if explained_by_move:
                effect=pending['move']
                if set(pending['stages']).issubset(stats):
                    record.pop('pending_stat_change',None)
            elif last and last[1]==side and last[2]==actor and all(
                 advisor.data['moves'][last[3]].get('self',{}).get('boosts',{}).get(s)==delta for s in stats):
                effect=last[3]
            else:
                effect='stat banner'
            self.boost(ledger,side,actor,stats,delta,effect=effect,evidence='observed stat banner')
            return True
        for name,duration in SIDE_TIMERS.items():
            if not side or name not in compact or 'used' in compact or 'status' in compact and 'gives' in compact:
                continue
            if re.search(r'petered.?out|wore.?off|disappeared|stopped.?blowing|died.?down|shattered',compact):
                self.expire(ledger,side,name,ledger.sides[side]);return True
            if re.search(r'blowing|blew|strongeragainst|raised|protected|made|surrounded|guarded',compact):
                existing=ledger.sides[side].get(name)
                if existing and existing['source']=='inferred from move execution':
                    existing['source']='observed effect banner'
                    self.log(ledger,name,'observed effect banner',side=side)
                elif not existing or name!='tailwind' and existing['started_turn']!=ledger.turn:
                    ledger.effect(name,side,list(duration),source='observed effect banner')
                return True
        for name,phrases in WEATHER.items():
            start,continued,end,_=phrases
            if key(start) in compact:
                ability={'sunnyday':'drought','raindance':'drizzle','sandstorm':'sandstream','snow':'snowwarning'}[name]
                mega=any(ledger.mon(s,f).get('mega_turn')==ledger.turn and
                         advisor.known[s].get(f,{}).get('ability')==ability
                         for s,forms in ledger.forms.items() for f in forms.values())
                ledger.effect(name,duration=[5,5] if mega else self.field_window(ledger,advisor,name),source='observed effect banner')
                return True
            if key(end) in compact:
                if (ledger.field.get('weather') or {}).get('id') == name:
                    self.expire(ledger,None,'weather',ledger.field)
                return True
            if key(continued) in compact:
                if not ledger.field['weather'] or ledger.field['weather']['id']!=name:
                    ledger.effect(name,source='observed weather upkeep; remaining duration unknown')
                return True
        for name,(start,end) in TERRAIN.items():
            if key(start) in compact:
                ledger.effect(name,duration=self.field_window(ledger,advisor,name),source='observed effect banner');return True
            if key(end) in compact:
                if (ledger.field.get('terrain') or {}).get('id') == name:
                    self.expire(ledger,None,'terrain',ledger.field)
                return True
        if 'twistedthedimensions' in compact:
            ledger.effect('trickroom',duration=[5,5],source='observed effect banner');return True
        if 'dimensionsreturnedtonormal' in compact:
            self.expire(ledger,None,'trickroom',ledger.field);return True
        for name in ('gravity','magicroom','wonderroom','watersport','mudsport','fairylock'):
            if name in compact and 'used' not in compact:
                if any(x in compact for x in ('end','woreoff','normal','returned')):
                    self.expire(ledger,None,name,ledger.field);return True
                if any(x in compact for x in ('started','intensified','created','raised','began','surrounded')):
                    ledger.effect(name,duration=list(FIELD_TIMERS[name]),source='observed effect banner');return True
        if side:
            for hazard in sorted(HAZARDS,key=len,reverse=True):
                cap=HAZARDS[hazard]
                if hazard not in compact or 'used' in compact:
                    continue
                bank=ledger.sides[side]
                if any(x in compact for x in ('removed','blewaway','disappeared')):
                    self.expire(ledger,side,hazard,bank);return True
                if any(x in compact for x in ('scattered','floated','spread','laid','laidout')):
                    layers=min(cap,(bank.get(hazard) or {}).get('layers',0)+1)
                    tag=('hazard',ledger.turn,side,hazard,self.last)
                    if tag not in ledger.seen:
                        ledger.seen.add(tag)
                        ledger.effect(hazard,side,source='observed hazard placement')
                        bank[hazard]['layers']=layers
                    return True
        return False
