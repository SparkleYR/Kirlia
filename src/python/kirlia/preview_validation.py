"""Score all legal lead and reserve combinations against the visible archetypes."""
from itertools import combinations

SETTERS={'snowwarning':'snow','drizzle':'rain','sandstream':'sand','drought':'sun',
         'snow':'snow','snowscape':'snow','raindance':'rain','sandstorm':'sand','sunnyday':'sun'}
WEATHER_BALL={'snow':'Ice','rain':'Water','sand':'Rock','sun':'Fire'}
TERRAIN={'psychicsurge':'Psychic Terrain','grassysurge':'Grassy Terrain',
         'electricsurge':'Electric Terrain','mistysurge':'Misty Terrain'}
SETUP={'swordsdance','nastyplot','calmmind','dragondance','irondefense','bulkup','shellsmash','stockpile'}
STALL={'recover','roost','slackoff','shoreup','synthesis','substitute','leechseed'}


def attack_profile(catalog, field, mon, types, moves, weather):
    """Possible coverage, not a prediction of a move or an in-game damage roll."""
    power={t:1 for t in types}
    for m in moves:
        info=catalog['moves'][m]
        rate=field.frequency(mon,m) or 0
        if info['category']=='Status' or rate<.20:
            continue
        if m=='weatherball' and weather:
            for w in weather:
                t=WEATHER_BALL[w]
                power[t]=max(power.get(t,0),.55+min(.3,rate*.45))
        elif info.get('basePower',0)>=75:
            power[info['type']]=max(power.get(info['type'],0),.55+min(.3,rate*.45))
    # A weather speed ability cannot add an attacking type or boost its damage.
    return {t:weight*(1.4 if ('sun' in weather and t=='Fire' or
                 'rain' in weather and t=='Water') else 1)
            for t,weight in power.items()}


def validate_preview(advisor, foe, plan):
    field=advisor.planner.tournaments
    catalog=advisor.data
    profiles={}
    for mon in foe:
        species=catalog['species'][mon]
        rows=field.candidates(mon,{},foe)
        forms=[s for s in catalog['species'].values() if s.get('isMega') and
               s.get('baseSpecies')==species['name'] and s.get('requiredItem')]
        forms=[f for f in forms if any(
            x['item']==''.join(c.lower() for c in f['requiredItem'] if c.isalnum()) for x in rows[:6])]
        types=set(species['types'])
        abilities={a.lower().replace(' ','') for h in [species,*forms] for a in h['abilities'].values()}
        if rows and rows[0].get('focus',{}).get('ability'):
            abilities={rows[0]['focus']['ability']} | {a.lower().replace(' ','') for h in forms for a in h['abilities'].values()}
        moves=set(m for x in rows[:5] for m in x['moves'])
        profiles[mon]=(species,types,abilities,moves)
    modes=set()
    pairs=[]
    observed=field.public.get('leads',{})
    for left,right in combinations(foe,2):
        members=(left,right)
        rows=[profiles[m] for m in members]
        weather={SETTERS[s] for _,_,abilities,moves in rows for s in abilities|moves if s in SETTERS}
        combo='dondozo' in members and any(m.startswith('tatsugiri') for m in members)
        room=any('trickroom' in r[3] for r in rows) and min(r[0]['baseStats']['spe'] for r in rows)<70
        screen=any(r[3]&{'auroraveil','reflect','lightscreen'} for r in rows)
        terrain={TERRAIN[s] for _,_,abilities,_ in rows for s in abilities if s in TERRAIN}
        setup=any(r[3]&SETUP for r in rows)
        defensive=any(r[3]&STALL for r in rows)
        if combo:
            modes.add('Commander')
        if room:
            modes.add('Trick Room')
        if screen:
            modes.add('screens')
        if setup:
            modes.add('setup')
        if defensive:
            modes.add('defensive')
        modes.update(weather)
        modes.update(terrain)
        attacks={}
        weight=1+min(2,(observed.get('/'.join(sorted(members)),0))**.5*.35)
        if combo or weather:
            weight+=.85
        for mon,(species,types,abilities,moves) in zip(members,rows):
            attacks[mon]=attack_profile(catalog,field,mon,types,moves,weather)
        pairs.append((members,weight,attacks,combo,screen,room,terrain,setup,defensive))
    if not pairs:
        return plan

    def effectiveness(type_,mon,record):
        if (type_=='Fire' and record.get('ability') in ('flashfire','wellbakedbody') or
                type_=='Ground' and record.get('ability') in ('levitate','eartheater') or
                type_=='Water' and record.get('ability') in ('waterabsorb','stormdrain')):
            return 0
        return advisor.effectiveness(type_,catalog['species'][mon])

    def lead_risk(mon,attack):
        record=advisor.known['own'][mon]
        return max((weight*effectiveness(t,mon,record) for t,weight in attack.items()),default=0)

    ranked=[]
    for row in plan.pop('all_plans',plan['alternatives']):
        lead,reserve=row['lead'],row['reserve']
        losses=[]
        notes=[]
        disruption={'haze','clearsmog','perishsong','encore','taunt','knockoff'}
        equipped=set(move for m in row['command'] for move in advisor.known['own'][m].get('moves',[]))
        for members,weight,attacks,combo,screen,room,terrain,setup,defensive in pairs:
            outcome=0
            for source,attack in attacks.items():
                danger=[lead_risk(m,attack) for m in lead]
                backup=min(lead_risk(m,attack) for m in reserve)
                shared=min(danger)
                if shared>=1.9:
                    penalty=.40*sum(danger)+.42*shared
                    outcome+=penalty
                    notes.append((penalty*weight,'Both leads exposed to '+catalog['species'][source]['name']))
                elif max(danger)>=3.8:
                    outcome+=.52*max(danger)
                for mon,risk in zip(lead,danger):
                    if risk>=1.9 and backup>=1.9:
                        outcome+=.32*risk
            if combo:
                hard=any(set(advisor.known['own'][m].get('moves',[])) & {'haze','clearsmog','perishsong','encore'} for m in row['command'])
                early=any(set(advisor.known['own'][m].get('moves',[])) & {'haze','clearsmog','perishsong','encore'} for m in lead)
                outcome+=.2 if early else .65 if hard else 2.3
                if not hard:notes.append((3,'Commander with no reset or disruption in the selected four'))
            if screen and not any(set(advisor.known['own'][m].get('moves',[])) & {'brickbreak','psychicfangs','ragingbull','taunt','encore'} for m in row['command']):
                outcome+=.15
            if room and all(catalog['species'][m]['baseStats']['spe']>=90 for m in lead):
                outcome+=.25
            if 'Psychic Terrain' in terrain and sum('fakeout' in advisor.known['own'][m].get('moves',[]) for m in lead)>1:
                outcome+=.24
            if (setup or defensive) and not equipped&disruption:
                outcome+=.24
            losses.append((outcome,weight))
        worst=max(x for x,_ in losses)
        mean=sum(x*w for x,w in losses)/sum(w for _,w in losses)
        penalty=.72*mean+.92*worst
        ranked.append({**row,'policy_score':row['expected_score'],'preview_risk':penalty,
                       'preview_reasons':list(dict.fromkeys(note for _,note in sorted(notes,reverse=True)))[:3],
                       'expected_score':row['expected_score']-penalty})
    ranked.sort(key=lambda row:-row['expected_score'])
    base=plan['recommended']
    plan.update(recommended=ranked[0],alternatives=ranked[:3],
                tactical_validation={'archetypes':sorted(modes),'opponent_pairs':len(pairs),
                'unadjusted_recommendation':base,'unadjusted_risk':next(x['preview_risk'] for x in ranked if x['command']==base['command']),
                'rejected':ranked[3:9]},score_kind=plan['score_kind']+' · lead risk check')
    return plan
