"""Manual doubles observations. Keep unknown slots separate from verified species."""
from copy import deepcopy
from difflib import SequenceMatcher
import re
from .advisor import identifier as key
from .form_identity import registered_source


def base(a, mon):
    if a.data['species'][mon].get('isMega'):
        return registered_source(a,mon)
    return key(a.data['species'][mon].get('baseSpecies') or mon)


def identify(a, label, candidates):
    name = key(label)
    if len(name)<3 or name in a.data['species'] or len(a.opponent_team)!=6:
        return
    pool = set(candidates) & set(a.opponent_team)
    if len(pool)==1:
        a.foe_aliases.setdefault(name,set()).update(pool)
        for slot,info in a.unresolved.items():
            if key(info['label'])==name and resolve(a,label) in info['possible']:
                mon=resolve(a,label)
                a.ledger.slots['opponent'][slot]=mon
                record=a.ledger.mon('opponent',mon)
                record['was_active']=True
                if info.get('hp') is not None:
                    record['hp']=info['hp']


def resolve(a, label):
    text=key(label)
    matches = a.foe_aliases.get(text,set())
    if len(matches)==1:
        return next(iter(matches))
    if matches or len(text)<5:
        return None
    nick=close_label(label,a.foe_aliases)
    if nick and len(a.foe_aliases[nick])==1:
        return next(iter(a.foe_aliases[nick]))
    return None


def close_label(label, candidates):
    value = key(label)
    if len(value) < 5:
        return None
    scores = sorted(((SequenceMatcher(None,value,mon).ratio(),mon) for mon in candidates),reverse=True)
    if scores and scores[0][0] >= .76 and (len(scores)==1 or scores[0][0]-scores[1][0] >= .14):
        return scores[0][1]


def mega_evolution_message(a, text):
    # OCR often drops letters in "Evolved". Require the transformation
    # grammar and agreement between the source and the named destination.
    hit = re.fullmatch(r'(.+?)\s+has\s+mega\s*[- ]?\s*(.+?)\s+mega\s+(.+?)[!.]?', text, re.I)
    if not hit or SequenceMatcher(None, key(hit[2]), 'evolvedinto').ratio() < .65:
        return text
    subject, _, destination = hit.groups()
    opposing = subject.lower().startswith('the opposing ')
    side = 'opponent' if opposing else 'own'
    label = re.sub(r'^the opposing ', '', subject, flags=re.I)
    roster = set(a.opponent_team if opposing else a.own_team)
    roster.update(registered_source(a, mon) for mon in a.ledger.slots[side].values())
    family = [mon for mon in roster if key(a.data['species'][mon]['baseSpecies']) == key(label)]
    inferred = (resolve(a, label) if opposing else None) or (
        key(label) if key(label) in roster else family[0] if len(family) == 1 else close_label(label, roster))
    possible = [row for mon, row in a.data['species'].items()
                if row.get('isMega') and registered_source(a, mon) == inferred]
    forms = {}
    for row in possible:
        suffix = key(row.get('forme', '').replace('Mega', ''))
        value = key(destination)
        name = key(row['baseSpecies'])
        # X, Y and Z are distinct forms even when all other letters agree.
        if suffix and value.endswith(suffix):
            value = value.removesuffix(suffix)
        elif suffix:
            if suffix in {'x','y','z'} or len(possible) != 1:
                continue
        elif re.search(r'\s[xyz]\s*$', destination, re.I):
            continue
        if SequenceMatcher(None, value, name).ratio() >= .80:
            forms[row['id']] = row
    if len(forms) != 1:
        return text
    row = next(iter(forms.values()))
    actor = a.data['species'][inferred]['name']
    name = row['baseSpecies'] + row.get('forme', '').replace('Mega', '').replace('-', ' ')
    return ('The opposing ' if opposing else '') + f'{actor} has Mega Evolved into Mega {name}!'


def battle_message(a, text):
    # Preserve raw OCR separately. Correct only structured messages with
    # unambiguous subjects, using the HUD and the actor's legal moves.
    hit = re.match(r"(.+?)\s+(used|fainted|tainted)\b(.*)",text,re.I)
    if not hit:
        return text
    label, verb, tail = hit.groups()
    opposing = bool(re.search(r'opp\w{0,5}ing|oppos',text[:hit.start(2)],re.I))
    side = 'opponent' if opposing else 'own'
    if opposing:
        label = re.split(r'opp\w{0,5}ing\s+|oppos\S*\s+',label,flags=re.I)[-1]
    active = set(a.ledger.slots[side].values())
    active = {base(a,m) if a.data['species'][m].get('isMega') else m for m in active}
    mon = resolve(a,label) if opposing else None
    exact = a.match('species',label)
    if not mon and len(exact)==1:
        mon = exact[0]['id']
        if mon not in active:
            variants = [m for m in active if base(a,m)==mon]
            if len(variants)==1:
                mon = variants[0]
        if not opposing and mon not in a.own_team and a.ledger.forms['opponent'].get(mon,mon) in a.ledger.slots['opponent'].values():
            opposing = True
    if not mon and key(label) not in a.data['species']:
        mon = close_label(label,active)
    if not mon:
        return text
    actor = ('The opposing ' if opposing else '') + a.data['species'][mon]['name']
    if verb.lower() == 'tainted' and (mon not in active or key(tail)):
        return text
    if verb.lower() in ('fainted','tainted'):
        return actor+' fainted!'
    pool = a.data['species'][mon].get('learnset',[])
    move = key(tail) if key(tail) in pool else close_label(tail,pool)
    if move and move in a.data['moves']:
        return actor+' used '+a.data['moves'][move]['name']+'!'
    # Retain undecodable text in raw OCR only. A prefix such as "Psychic"
    # inside "Psychic Fang" must not add a different move to a closed sheet.
    return ''


def item_banner(a, row, rows):
    side = 'own' if row['x'] < .26 else 'opponent'
    roster = set(a.ledger.slots[side].values())
    roster.update(m for m,form in a.ledger.forms[side].items() if form in roster)
    mon = resolve(a,row['text'][:-2]) if side=='opponent' else None
    mon = mon or key(row['text'][:-2])
    if mon not in roster:
        return
    items = {key(r['text']) for r in rows if .40<r['y']<.45 and abs(r['x']-row['x'])<.13}
    items &= a.data['items'].keys()
    if len(items)!=1:
        return
    item = items.pop()
    a.note(mon,side=side,item=item,source='split item activation')
    if item.endswith('berry') or item in {'focussash','whiteherb','mentalherb','powerherb','grassyseed',
                                         'electricseed','psychicseed','mistyseed','weaknesspolicy'}:
        record=a.ledger.mon(side,mon)
        if record['item_active'] is not False and item=='weaknesspolicy':
            record['policy_boost_turn']=a.ledger.turn
            already={s for s in ('atk','spa') if ('effect stat',a.ledger.turn,side,
                     a.ledger.forms[side].get(mon,mon),'stat banner',s,2) in a.ledger.seen}
            a.ledger.reducer.boost(a.ledger,side,mon,tuple(s for s in ('atk','spa') if s not in already),2,
                                   effect='weaknesspolicy',evidence='observed item activation')
        a.ledger.lose_item(side,mon)


def messages(a, lines, full):
    """Correlate split ability banners and explicit uses with the six at preview."""
    rows = [dict(r) for r in lines]
    roster = a.opponent_team
    stamina = set()
    for row in rows:
        text = row['text'].strip()
        banner=re.match(r"(.+?)['’]s(?:$|\s+)",text)
        if .32<row['y']<.40 and (row['x']<.26 or row['x']>.74) and banner:
            item_banner(a,{**row,'text':banner[1]+"'s"},rows)
        if .32<row['y']<.40 and row['x']>.74 and banner:
            name = banner[1]
            labels = [key(r['text']) for r in rows if r['x']>.74 and .40<r['y']<.45]
            for ability in labels:
                if ability not in a.data['abilities']:
                    ability=close_label(ability,a.data['abilities'])
                if ability not in a.data['abilities']:
                    continue
                candidates = [m for m in roster if ability in map(key,a.data['species'][m]['abilities'].values())]
                identify(a,name,candidates)
                mon = resolve(a,name) or key(name)
                if mon not in roster:
                    continue
                if mon in candidates:
                    a.note(mon,side='opponent',ability=ability,source='observed ability banner')
                    if ability=='flashfire':
                        a.ledger.mon('opponent',mon)['volatiles']['flashfire']={
                            'source':'observed activation banner','turn':a.ledger.turn}
                    if ability=='stamina':
                        stamina.add(mon)
                else:
                    # A split Mega name can omit X/Y. An observed exclusive ability resolves the form.
                    forms = [m for m,s in a.data['species'].items() if s.get('isMega') and
                             base(a,m)==mon and ability in map(key,s['abilities'].values())]
                    if len(forms)==1 and mon in a.mega_pending:
                        a.ledger.set_form('opponent',mon,forms[0])
                        a.note(forms[0],side='opponent',ability=ability,source='observed Mega ability')
        if not .5<row['y']<.87:
            continue
        text = re.sub(r'^(?:[•\W]*the|he|e)\s+[o]?pposing\s+', 'The opposing ',text,flags=re.I)
        text = re.sub(r'^(The opposing .+?) (?:sed|us|use) ',r'\1 used ',text,flags=re.I)
        use = re.match(r'^The opposing (.+?) used (.+?)[!.]?$',text,re.I)
        if use:
            moves = a.match('moves',use[2])
            if len(moves)==1:
                identify(a,use[1],[m for m in roster if a.legal_moves(m,[moves[0]['id']])])
        mega = re.match(r'^The opposing (.+?) has .?ega[ -]evolved into Mega (.+?)[!.]?$',text,re.I)
        if mega:
            mons = a.match('species',mega[2])
            if len(mons)==1:
                mon = base(a,mons[0]['id'])
                identify(a,mega[1],[mon])
                if mon in roster:
                    a.mega_pending.add(mon)
        def canonical(hit):
            mon = resolve(a,hit[1])
            return 'the opposing '+a.data['species'][mon]['name'] if mon else hit[0]
        text = re.sub(r"\bthe\s*opposing\s+(.+?)(?=['’]s\b|\s+(?:used|fainted|protected|put in|lost|was)\b|[!.]|$)",
                      canonical,text,flags=re.I)
        row['text'] = battle_message(a,mega_evolution_message(a,text))
    if full:
        # Two separate hits can activate Stamina twice in one turn. Repeated
        # OCR frames of the same banner count only once.
        for mon in stamina:
            if a.banner_gap.get(mon,0)>=2 and a.banner_turn.get(mon)==a.ledger.turn:
                a.ledger.seen = {k for k in a.ledger.seen if not (
                    (len(k)==2 and k[1]=='theopposing'+mon+'sdefenserose') or
                    (len(k)==7 and k[:4]==('effect stat',a.ledger.turn,'opponent',mon) and k[5]=='def'))}
            a.banner_gap[mon]=0
            a.banner_turn[mon]=a.ledger.turn
        for mon in a.banner_gap.keys()-stamina:
            a.banner_gap[mon]+=1
    return rows


def complete_hud(a, active, labels):
    """Carry a slot only within this command window. Never copy a prior turn's board."""
    previous_unknown=a.unresolved
    a.unresolved = {}
    for side,mons in active.items():
        for slot in (0,1):
            if any(m['slot']==slot for m in mons):
                ids={m['species'] for m in mons if m['slot']==slot}
                if len(ids)==1:
                    a.decision_names[side,slot]=next(iter(ids))
                continue
            labels_here = [r['text'] for r in labels if r['side']==side and r['slot']==slot]
            label = next((t for t in labels_here if len(key(t))>=3 and key(t).isalpha()),None)
            mon = a.decision_names.get((side,slot))
            if side=='opponent' and not label and not mon and slot in previous_unknown and previous_unknown[slot].get('epoch')==a.decision_epoch:
                a.unresolved[slot]=previous_unknown[slot]
            if side=='opponent' and label and not mon:
                # Keep a stable slot for a nicknamed opponent even before we
                # know its identity. Never add guesses to the observed ledger.
                possible = [m for m in a.opponent_team if not a.ledger.mon(side,m).get('was_active')
                            and not a.ledger.mon(side,m).get('fainted')
                            and m not in {base(a,r['species']) for r in mons}]
                if len(a.opponent_team)==6 and 1<=len(possible)<=5:
                    prior=previous_unknown.get(slot,{})
                    if prior.get('epoch')==a.decision_epoch and key(prior['label'])==key(label):
                        a.unresolved[slot]=dict(prior,possible=possible)
                    else:
                        a.unresolved[slot]={'label':label,'possible':possible,'epoch':a.decision_epoch}
            if not mon or any(r['species']==mon for r in mons) or a.ledger.mon(side,mon)['fainted']:
                continue
            info = a.data['species'][mon]
            mons.append(dict(species=mon,name=info['name'],types=info['types'],slot=slot,
                             x=(.118 if side=='own' else .665)+slot*.166,source='same decision HUD'))


def opposing_hp(lines,slot):
    # Do not assign the left percentage to the right nickname. English OCR
    # commonly renders the percent sign as two zeroes at this precise anchor.
    anchor=.726+slot*.166
    reads=[]
    for line in lines:
        if abs(line['x']-anchor)>.046 or not .093<line['y']<.143:
            continue
        hit=re.fullmatch(r'(\d{1,3})\s*(%|00)?[.,]?',line['text'].strip())
        if not hit:
            continue
        digits=hit[1]
        if int(digits)>100 and digits.endswith('00') and not hit[2]:
            digits=digits[:-2]
        if 0<=int(digits)<=100 and (hit[2] or abs(line['x']-anchor)<.02):
            reads.append((0 if hit[2]=='%' else 1,int(digits)))
    if reads:
        quality,n=min(reads)
        return n/100,('≈' if quality else '')+str(n)+'%'


def pending_slot(a, result):
    missing = getattr(a,'unresolved',{})
    foes = result['active']['opponent']
    if len(foes)!=1 or len(missing)!=1 or result['phase']=='target_selection':
        return
    slot,info = next(iter(missing.items()))
    if foes[0].get('slot')==slot:
        return
    names = [a.data['species'][m]['name'] for m in info['possible']]
    result['warnings'].insert(0,dict(level='warning',text=f"{info['label']} is unconfirmed. Testing "+' / '.join(names)+'.'))
    result['unknown_slot'] = dict(slot=slot,**info)


def hypothetical(result):
    active=deepcopy(result['active'])
    info=result['unknown_slot']
    active['opponent'].insert(info['slot'],dict(species=info['possible'][0],slot=info['slot'],
        hypotheses=info['possible'],hp=info.get('hp')))
    return active


def party_readings(a,view,lines):
    """Read the four party cards, including when the popup hides one name."""
    layout=view.get('ranked_controls',{})
    names=dict(layout.get('rows',{}))
    hp=dict(layout.get('hp',{}))
    for row in lines:
        if not .12<row['x']<.34:
            continue
        i=round((row['y']-.235)/.117)
        if not 0<=i<4:
            continue
        if abs(row['y']-(.235+.117*i))<.03:
            matches=a.nameplate(row['text'],a.own_team)
            if len(matches)==1:
                names[i]=matches[0]['id']
        ratio=re.fullmatch(r'(\d{1,3})\s*/\s*(\d{1,3})',row['text'].strip())
        if ratio and 0<=int(ratio[1])<=int(ratio[2]) and int(ratio[2]):
            hp[i]=int(ratio[1])
            if i in names:
                mon=a.ledger.forms['own'].get(names[i],names[i])
                record=a.ledger.mon('own',mon)
                if record.get('confirmed_faint'):
                    hp[i] = 0
                else:
                    record.update(hp=hp[i]/int(ratio[2]),health=ratio[0],fainted=hp[i]==0)
    if any(a.party_rows.get(i,m)!=m for i,m in names.items()):
        a.party_rows={}
    a.party_rows.update(names)
    names=dict(a.party_rows)
    if len(names)==4 and len(set(names.values()))==4 and set(names.values())<=set(a.own_team):
        a.brought=list(names.values())
    if len(names)==3 and len(set(a.brought))==4 and set(names.values())<set(a.brought):
        names[next(iter(set(range(4))-set(names)))]=next(iter(set(a.brought)-set(names.values())))
    return names,hp


def matchup(a,mon,opponents):
    """Fast replacement advice while the board and simulator menu are hidden."""
    species=a.data['species']
    sheet=a.known['own'].get(mon,{})
    state=a.ledger.mon('own',mon)
    score=state.get('hp') if state.get('hp') is not None else .65
    evidence=[]
    for foe in opponents:
        enemy=a.known['opponent'].get(foe,{})
        attacks=[a.data['moves'][m] for m in enemy.get('moves',[]) if a.data['moves'][m]['category']!='Status']
        defender = a.current_species('opponent',foe)
        ability = enemy.get('ability')
        if getattr(a,'live_md',False) and not ability:
            builds=a.planner.tournaments.candidates(foe,enemy,a.opponent_team)
            if builds:
                ability=builds[0]['focus'].get('ability')
        def pressure(t):
            if (t,sheet.get('ability')) in {('Fire','flashfire'),('Water','waterabsorb'),('Ground','levitate'),
                                             ('Electric','voltabsorb'),('Water','stormdrain')}:
                return 0
            return a.effectiveness(t,species[mon])
        hits=[(pressure(m['type']),m['name']) for m in attacks]
        if hits:
            risk,move=max(hits)
            score-=.65*risk
            evidence.append(f'{move} into {species[mon]["name"]} ×{risk:g}')
        score-=.25*max(pressure(t) for t in defender['types'])
        offense=[]
        for mid in sheet.get('moves',[]):
            m=a.data['moves'][mid]
            if m['category']=='Status' or mid=='fakeout' or sheet.get('move_pp',{}).get(mid)==0:
                continue
            t='Water' if mid=='hypervoice' and sheet.get('ability')=='liquidvoice' else m['type']
            coverage=a.effectiveness(t,defender)
            if (t,ability) in {('Ground','levitate'),('Fire','flashfire'),('Water','waterabsorb'),
                               ('Electric','voltabsorb'),('Water','stormdrain')}:
                coverage=0
            if m['category']=='Physical' and a.ledger.mon('opponent',foe)['boosts'].get('def',0)>0:
                coverage*=.5
            offense.append((coverage,m['name']))
        if offense:
            edge,move=max(offense)
            score+=.36*min(2,edge)
            if edge>1:
                evidence.append(move+' threatens '+species[foe]['name'])
    if sheet.get('ability')=='intimidate':
        score+=.15
    return score,evidence


def switch_advice(a,view,lines):
    names,hp=party_readings(a,view,lines)
    # The opponent column follows preview order, even on the replacement menu.
    if len(a.opponent_team)==6:
        for row in lines:
            i=round((row['y']-.27)/.117)
            hit=re.fullmatch(r'(\d{1,3})\s*%',row['text'].strip())
            if hit and .82<row['x']<.88 and 0<=i<6 and abs(row['y']-.27-.117*i)<.027 and int(hit[1])<=100:
                foe=a.opponent_team[i]
                foe=a.ledger.forms['opponent'].get(foe,foe)
                if foe in a.ledger.slots['opponent'].values() and int(hit[1])>0 and not a.ledger.mon('opponent',foe)['fainted']:
                    a.ledger.mon('opponent',foe).update(hp=int(hit[1])/100,health=hit[0])
    view['warnings']=[]
    view['battle_state']=a.ledger.snapshot()
    form=lambda m:a.ledger.forms['own'].get(m,m)
    name=lambda m:a.data['species'][m]['name']
    fainted=lambda i:hp.get(i)==0 or a.ledger.mon('own',form(names[i]))['fainted']
    lost=[names[i] for i in (0,1) if i in names and fainted(i)]
    pivots={'uturn','partingshot','voltswitch','flipturn','batonpass','chillyreception','teleport','shedtail'}
    pivot=next((m for i,m in names.items() if i<2 and
        a.ledger.mon('own',form(m)).get('last_move') in pivots and
        a.ledger.mon('own',form(m)).get('last_move_turn')==a.ledger.turn),None)
    # The party can open again before a fresh HUD after a switch. Trust both
    # current front rows over a previous turn's occupants when available.
    field={names[i] for i in (0,1) if i in names}
    if len(field)<2:
        field.update(base(a,m) for m in a.ledger.slots['own'].values())
        if a.last_active:
            field.update(base(a,r['species']) for r in a.last_active['own'])
    bench=[names[i] for i in (2,3) if i in names and names[i] not in field and
           names[i] not in (names.get(0),names.get(1)) and not fainted(i)]
    if len(set(names.values()))!=len(names) or not bench:
        view['warnings'].append(dict(level='info',text='Reading reserves. Keep the party list open so I can verify who is available.'))
        return
    foes=[m for m in a.ledger.slots['opponent'].values() if not a.ledger.mon('opponent',m)['fainted']]
    view['active']={side:[dict(species=m,name=name(m),types=a.data['species'][m]['types'],
        health=a.ledger.mon(side,m).get('health'),hp=a.ledger.mon(side,m).get('hp'))
        for m in mons] for side,mons in [('own',[form(names[i]) for i in (0,1) if i in names and not fainted(i)]),('opponent',foes)]}
    choices=[]
    for mon in bench:
        score,why=matchup(a,form(mon),foes)
        choices.append((score,mon,why))
    choices.sort(key=lambda row:-row[0])
    if lost or pivot:
        a.decision_plan=None
        a.decision_hp.clear()
        a.decision_names.clear()
    elif a.decision_plan and not a.ledger.resolving:
        saved,_,plans,_=a.decision_plan
        if saved[:4]==a.position_key()[:4] and plans and plans[0].get('plan_kind')=='joint':
            switches=[s for s in plans[0]['actions'] if s.get('kind')=='switch']
            if all(base(a,s['switch_to']) in bench for s in switches):
                view['suggestions']=[dict(plans[0],title=('Switch as planned · ' if switches else 'Stay in · ')+plans[0]['title'])]
                return
    if len(lost)>1 and len(choices)>1:
        picks=' + '.join(name(m) for _,m,_ in choices)
        view['suggestions']=[dict(title='Send in '+picks,why='Both slots need replacements. Use each healthy reserve once.',
            basis='Forced replacements',plan_kind='replacement',actions=[])]
        return
    for score,mon,why in choices:
        outgoing=' / '.join(name(m) for m in lost)
        title=('Replace '+outgoing+' with ' if lost else 'Switch option · ')+name(mon)
        if pivot and not lost:
            title='Pivot from '+name(pivot)+' to '+name(mon)
        if len(choices)==1 and len(names)==4:
            why.insert(0,'Only available reserve')
        why.append('Select '+name(mon)+' and choose Switch in')
        view['suggestions'].append(dict(title=title,why='. '.join(why)+'.',
            basis=('Forced replacement' if lost else 'Pivot' if pivot else 'Party selection')+' · HP, typing and revealed attacks',
            plan_kind='replacement' if lost else 'switch_option',score=score,
            actions=[dict(kind='switch',switch_to=mon,actor=lost[0] if lost else None)]))
