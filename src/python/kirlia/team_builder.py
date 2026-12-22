"""Public-meta recommendations with optional inventory-constrained proposals.

These heuristics propose changes. They never become observed player sets.
"""
from copy import deepcopy
from datetime import datetime,timezone
from itertools import combinations
import json,math
import hashlib
from pathlib import Path
from .matchups import MatchupEngine, rank_compositions, scouting_field
from .player import key, role_hints
from .simulator import FORMAT

SPEED={'tailwind','trickroom','icywind','electroweb','thunderwave','nuzzle'}
REDIRECT={'followme','ragepowder'}
PROTECT={'protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','burningbulwark'}


class TeamBuilder:
    def __init__(self,catalog,meta,library=None,model=None):
        self.data,self.meta=catalog,meta
        resources=Path(__file__).with_name('resources')
        self.library=library if library is not None else json.loads((resources/'team-library.json').read_text(encoding='utf-8'))
        self.model=model if model is not None else json.loads((resources/'tournament-model.json').read_text(encoding='utf-8'))
        if self.library.get('format')!=FORMAT or self.model.get('format')!=FORMAT:raise ValueError('Team sources differ from current Champions regulation')
        self.mega_abilities={(key(form.get('baseSpecies','')),key(form.get('requiredItem',''))):key(next(iter(form['abilities'].values())))
            for form in catalog['species'].values() if form.get('isMega') and form.get('requiredItem')}
        self.threats=sorted(self.library.get('species_counts',{}),key=self.library['species_counts'].get,reverse=True)[:16]
        self.type_cache={}
        self.matchups = MatchupEngine(catalog, meta)
        self.field = scouting_field(self.library)

    def public_plan(self):
        """Recommend a complete coherent target without asserting player ownership."""
        preset=json.loads((Path(__file__).with_name('resources')/'public-meta-team.json').read_text(encoding='utf-8'))
        if preset['format']!=FORMAT:raise ValueError('Public team needs review for the current regulation')
        team=preset['team'];members={row['species'] for row in team}
        variants=[row for row in self.library['teams'] if {mon['species'] for mon in row['team']}==members]
        events={event for row in variants for event in row['events']}
        signature=lambda rows:sorted((row['species'],row['item'],row['ability'],tuple(sorted(row['moves']))) for row in rows)
        templates=[row for row in variants if signature(row['team'])==signature(team)]
        for row in team:
            row['item_source']=deepcopy(preset['item_sources'][row['item']])
            row['basis']='Complete community team template; recommended nature/stat-point adaptation'
        plan={**preset,'team':team,'roles':self.roles(team),'proposed_lead':preset['selection_modes'][0]['lead'],
            'pairs':[self.pair(a['species'],b['species']) for a,b in combinations(team,2)],
            'evidence':{'six_submissions':sum(row['submissions'] for row in variants),'six_events':len(events),
                'template_submissions':sum(row['submissions'] for row in templates),
                'template_events':len({event for row in templates for event in row['events']}),
                'events':[deepcopy(row) for row in self.library['events'] if row['id'] in events]},
            'public_shop_subtotal_vp':sum(row['price_vp'] or 0 for row in preset['item_sources'].values()),
            'export_text':self.export(team)}
        return {'mode':'meta','format':FORMAT,'status':'ready','message':preset['rationale'],
            'training_events':self.library['training_events'],'training_teams':self.library['training_teams'],
            'plans':[plan],'limits':['No collection, phone stats or shop scan is required.',
                'Public availability is not a claim of ownership. The shop subtotal excludes recruitment and training.']}

    def export(self,team):
        labels={'hp':'HP','atk':'Atk','def':'Def','spa':'SpA','spd':'SpD','spe':'Spe'}
        blocks=[]
        for row in team:
            name=lambda kind,value:self.data[kind][value]['name']
            blocks.append('\n'.join([name('species',row['species'])+' @ '+name('items',row['item']),
                'Ability: '+name('abilities',row['ability']),'Level: 50',
                'EVs: '+' / '.join(str(n)+' '+labels[s] for s,n in row['evs'].items() if n),
                row['nature']+' Nature',*['- '+name('moves',move) for move in row['moves']]]))
        return '\n\n'.join(blocks)+'\n'

    def opening_inputs(self, own, opponent_names):
        """Build one explicit opponent hypothesis for the offline simulator."""
        opponents = self.matchups.opponent(opponent_names)
        wanted = {row['species'] for row in opponents}
        exemplar = max(self.library['teams'], key=lambda entry: (
            len(wanted & {row['species'] for row in entry['team']}), entry['submissions']))
        template = {r['species']:r for r in exemplar['team']}
        used_items = set()
        for row in opponents:
            mon = row['species']
            candidates = ([template[mon]] if mon in template else []) + self.model.get(
                'profiles',{}).get(mon,{}).get('sets',[])
            chosen = next((s for s in candidates if s.get('ability') and
                           len(s.get('moves',[])) == 4 and s.get('item') not in used_items), None)
            if not chosen:
                raise ValueError('Insufficient compatible set evidence to simulate '+self.data['species'][mon]['name'])
            if chosen.get('item'):
                used_items.add(chosen['item'])
            spreads = self.meta.profile(mon).get('spreads',[])
            spread = next((s for s in spreads if s['nature']==chosen.get('nature')),
                          spreads[0] if spreads else {})
            row.update(moves=list(chosen['moves']), ability=chosen['ability'], item=chosen.get('item') or '',
                       level=50, nature=spread.get('nature') or chosen.get('nature') or 'Serious',
                       evs=spread.get('evs',{}))
        normalized = [{**row, 'species':key(row['species']), 'moves':[key(m) for m in row['moves']],
                       'item':key(row.get('item') or ''), 'ability':key(row.get('ability') or '')} for row in own]
        rosters = [normalized,opponents]
        candidates = [self.matchups.preview(*rosters), self.matchups.preview(*reversed(rosters))]
        commands = []
        for roster, plans in zip(rosters,candidates):
            order = [r['species'] for r in roster]
            commands.append([[order.index(mon)+1 for mon in plan['lead']+plan['back']] for plan in plans])
        return opponents, candidates, commands

    def pair(self,a,b):
        row=self.library.get('pairs',{}).get('|'.join(sorted((a,b))),{})
        count=row.get('teams',0);total=self.library.get('training_teams',0)
        singles=self.library.get('species_counts',{})
        expected=singles.get(a,0)*singles.get(b,0)/max(1,total)
        return {'species':[a,b],'teams':count,'events':len(row.get('events',[])),
            'lift':round((count+1)/(expected+1),3),'supported':count>=5 and len(row.get('events',[]))>=3}

    def roles(self,team):
        moves={move for row in team for move in row['moves']}
        roles={'speed_control':sorted(moves&SPEED),'fake_out':'fakeout' in moves,'redirection':sorted(moves&REDIRECT),
            'protect_users':sum(bool(set(row['moves'])&PROTECT) for row in team),
            'physical_users':sum(any(self.data['moves'][move]['category']=='Physical' and self.data['moves'][move].get('basePower',self.data['moves'][move].get('base_power',0))>=60 for move in row['moves']) for row in team),
            'special_users':sum(any(self.data['moves'][move]['category']=='Special' and self.data['moves'][move].get('basePower',self.data['moves'][move].get('base_power',0))>=60 for move in row['moves']) for row in team)}
        abilities=set()
        for row in team:
            ability=row.get('ability')
            ability=self.mega_abilities.get((row['species'],row.get('item')),ability)
            if ability:abilities.add(key(ability))
        modes=[]
        if 'trickroom' in moves:modes.append('Trick Room option')
        if 'tailwind' in moves:modes.append('Tailwind offense')
        if 'drizzle' in abilities:modes.append('Rain'+(' + Swift Swim' if 'swiftswim' in abilities else ''))
        if 'drought' in abilities:modes.append('Sun'+(' + Chlorophyll' if 'chlorophyll' in abilities else ''))
        if 'snowwarning' in abilities:modes.append('Snow'+(' + Aurora Veil' if 'auroraveil' in moves else ''))
        if 'psychicsurge' in abilities and 'expandingforce' in moves:modes.append('Psychic Terrain offense')
        roles['modes']=modes or ['Flexible balance; no dedicated field mode confirmed']
        return roles

    def effectiveness(self,type_name,mon):
        if (type_name,mon) in self.type_cache:return self.type_cache[type_name,mon]
        value=1.
        for type_ in self.data['species'][mon]['types']:
            code=self.data['type_chart'][key(type_)]['damage_taken'].get(type_name,0)
            value*={0:1,1:2,2:.5,3:0}.get(code,1)
        self.type_cache[type_name,mon]=value
        return value

    def score(self,team):
        species=[row['species'] for row in team];roles=self.roles(team)
        value=sum(math.log1p(self.library.get('species_counts',{}).get(mon,0))*.12 for mon in species)
        for a,b in combinations(species,2):
            pair=self.pair(a,b)
            if pair['supported']:value+=min(.35,.12*math.log1p(pair['lift']))
        value+=.7*bool(roles['speed_control'])+.35*roles['fake_out']+.3*bool(roles['redirection'])
        value+=.12*min(3,roles['protect_users'])+.2*bool(roles['physical_users'] and roles['special_users'])
        value+=.3*bool(roles['physical_users']>=2 and roles['special_users']>=2)
        value+=.35*bool('tailwind' in roles['speed_control'])
        value+=.45*any((row['species'],row.get('item')) in self.mega_abilities for row in team)
        value-=.35*sum(bool(set(row['moves'])&{'hyperbeam','hydrocannon','blastburn','frenzyplant','gigaimpact'}) for row in team)
        value-=.2*max(0,sum(bool(set(row['moves'])&{'calmmind','nastyplot','swordsdance','dragondance','irondefense','clangoroussoul'}) for row in team)-1)
        value-=.06*sum('item adaptation' in row.get('basis','') for row in team)
        for type_name in ('Fire','Water','Electric','Grass','Ice','Fighting','Ground','Rock','Ghost','Dark','Steel','Fairy'):
            weak=sum(self.effectiveness(type_name,mon)>1 for mon in species)
            value-=.2*max(0,weak-2)
        # This is typing coverage, not damage, KO coverage or measured win rate.
        threats=self.threats
        attacks=[self.data['moves'][move]['type'] for row in team for move in row['moves'] if self.data['moves'][move]['category']!='Status']
        if attacks and threats:value+=.25*sum(min(2,max(self.effectiveness(t,mon) for t in attacks)) for mon in threats)/len(threats)
        # Do not reward sets whose defining field support is absent from the six.
        if not any('Rain' in mode for mode in roles['modes']):
            value-=sum('electroshot' in row['moves'] for row in team)*.65
        terrain=any(row.get('ability')=='psychicsurge' for row in team)
        if not terrain:value-=sum('expandingforce' in row['moves'] for row in team)*.4
        if not any('Sun' in mode for mode in roles['modes']):
            value-=sum('solarbeam' in row['moves'] for row in team)*.5
        return value

    def box_plan(self,profile,*,budget_vp=None,opponent_team=None,core=None):
        """Hard species constraint; public acquisition facts replace shop OCR gates."""
        original=deepcopy(profile);work=deepcopy(profile)
        sources=json.loads((Path(__file__).with_name('resources')/'box-item-sources.json').read_text(encoding='utf-8'))
        stamp=datetime.now(timezone.utc).isoformat();item_sources={}
        work['shop']={}
        for item in sources['starting_items']:
            if item not in self.data['items']:continue
            work['shop'][item]={'price_vp':0,'at':stamp}
            item_sources[item]={'acquisition':'Starting item; no purchase expected','price_vp':0,'source':sources['source']}
        for item,price in sources['shop_prices'].items():
            if item not in self.data['items']:continue
            work['shop'][item]={'price_vp':price,'at':stamp}
            item_sources[item]={'acquisition':'Frontier Shop if needed','price_vp':price,'source':sources['shop_source']}
        if budget_vp is None:budget_vp=min(5000,work['vp']) if type(work.get('vp'))==int else 5000
        result=self.build(work,mode='collection',budget_vp=budget_vp,beam_width=48,_box=True,opponent_team=opponent_team,core=core)
        result.update(mode='box',recruits_required=0,public_items_reviewed_on=sources['reviewed_on'])
        result['message']='Recommended from your saved box. No new Pokémon recruitment required.' if result['plans'] else 'No team fits the saved box and item budget. Add or correct box entries, or increase the optional item budget.'
        result['limits']=['Species must be in your saved collection; trial-only entries and unresolved forms are excluded.',
            'Public starting/shop item sources are estimates, not claims of verified ownership. No shop scan required.',
            'Set and pair evidence plus role/typing heuristics rank candidates; the score is not a win rate.',
            'Item estimates exclude training costs. All proposed changes remain separate from actual team facts.']
        for plan in result['plans']:
            for row in plan['team']:
                row['item_source']=deepcopy(item_sources.get(row['item'],{'acquisition':'Recorded owned item','price_vp':0,'source':sources['source']}))
                if original.get('items',{}).get(row['item'],{}).get('count',0)>0:row['item_source'].update(acquisition='Recorded owned item',price_vp=0)
                row['item_status']=row['item_source']['acquisition']
                mega=self.mega_abilities.get((row['species'],row['item']))
                if mega:row['mega_ability']=self.data['abilities'][mega]['name']
            digest=hashlib.sha256(json.dumps(plan['team'],sort_keys=True).encode()).hexdigest()[:12]
            plan.update(id='box-'+digest,name='Build from your box: '+(' / '.join(plan['roles']['modes'])),format=FORMAT,
                reviewed_on=sources['reviewed_on'],recruits_required=0,export_text=self.export(plan['team']),
                set_basis='Tournament/usage sets adapted to your owned species and distinct available items. This six is a custom proposal, not a claimed tournament-winning team.',
                sources=[{'title':'Public Champions item acquisition','url':sources['source']},
                    {'title':'Frontier Shop prices','url':sources['shop_source']}])
            plan['upgrades']=self.upgrades(plan['team'],original)
            names = lambda ids: ' + '.join(self.data['species'][mon]['name'] for mon in ids)
            plan['selection_modes'] = [
                {'name': 'Facing '+names(match['opponent']), 'lead':match['lead'], 'back':match['back'],
                 'when':'The toughest modeled opposing lead is '+names(match['danger_lead'])+'.'}
                for match in plan['matchups']]
            plan['proposed_lead'] = plan['selection_modes'][0]['lead']
            for row in plan['team']:
                row['role'] = ' · '.join(role_hints(row, self.data))
        return result

    def upgrades(self,team,profile):
        """One-at-a-time opportunities, without pretending recruitment is guaranteed."""
        owned={row['species'] for row in profile.get('collection',{}).values() if row.get('access')!='trial'}
        selected={row['species'] for row in team};ranked=[]
        for mon in self.threats:
            if mon in owned:continue
            support=sum(self.pair(mon,ally)['teams'] for ally in selected)
            if not support:continue
            reasons=[]
            if mon=='incineroar':reasons.append('Intimidate, Fake Out and Parting Shot add physical damage control and pivoting missing from many box teams.')
            if mon=='rillaboom':reasons.append('Fake Out, Grassy Terrain and Grass pressure offer a support upgrade.')
            if not reasons:reasons.append('Repeated tournament co-occurrence with members of your current proposal; reassess the full six if acquired.')
            ranked.append({'species':mon,'pair_submissions':support,'reason':' '.join(reasons),'recruits_required':1})
        ranked.sort(key=lambda row:(row['species']=='incineroar',row['pair_submissions']),reverse=True)
        return ranked[:3]

    def build(self,profile,*,mode='box',budget_vp=None,include_trial=False,beam_width=64,_box=False,opponent_team=None,core=None):
        if mode=='box':return self.box_plan(profile,budget_vp=budget_vp,opponent_team=opponent_team,core=core)
        field = self.field if opponent_team is None else [
            {'team': self.matchups.opponent(opponent_team), 'weight': 1}]
        if mode=='meta':
            result = self.public_plan()
            plan = result['plans'][0]
            plan['matchups'] = [{**self.matchups.preview(plan['team'], entry['team'])[0],
                'opponent':[r['species'] for r in entry['team']], 'weight':entry['weight']} for entry in field]
            return result
        if mode!='collection':raise ValueError('Choose box, meta or collection building mode')
        profile=deepcopy(profile);collection=profile.get('collection',{})
        available={row['species'] for row in collection.values() if include_trial or row.get('access')!='trial'}
        available={mon for mon in available if mon in self.data['species'] and self.data['species'][mon]['format_legal'] and not self.data['species'][mon].get('isMega')}
        if core is not None and (not isinstance(core, list) or len(core)>6 or not all(isinstance(n,str) for n in core)):
            raise ValueError('Enter up to six owned core members')
        required = {key(name) for name in core or []}
        if len(required) != len(core or []) or required - available:
            raise ValueError('Core members must be distinct and available in your box')
        if budget_vp is None:budget_vp=profile.get('vp') or 0
        if type(budget_vp)!=int or not 0<=budget_vp<=100_000_000:raise ValueError('Use a nonnegative VP budget')
        if type(profile.get('vp'))==int:budget_vp=min(budget_vp,profile['vp'])
        costs={item:0 for item,row in profile.get('items',{}).items() if row.get('count',0)>0 and item in self.data['items']}
        for item,row in profile.get('shop',{}).items():
            try:age=(datetime.now(timezone.utc)-datetime.fromisoformat(row['at'])).total_seconds()
            except (KeyError,ValueError,TypeError):continue
            if item in self.data['items'] and 0<=age<=86400 and item not in costs:costs[item]=row['price_vp']
        metadata={'format':FORMAT,'training_events':self.library['training_events'],'training_teams':self.library['training_teams'],
            'available_species':len(available),'verified_items_or_shop_entries':len(costs),'budget_vp':budget_vp,
            'collection_complete':profile.get('collection_complete',False),
            'limits':['Proposals are separate from your verified current sets; nothing is applied to the game.',
                'Pair support is co-occurrence on submitted sixes, not pair win rate or observed leads.',
                'Budget covers verified held-item purchases only; training/recruitment costs remain unverified.',
                'Finite heuristic beam search; tournament strength and optimality are unverified.']}
        clause=lambda mon:key(self.data['species'][mon].get('baseSpecies') or self.data['species'][mon]['name'])
        if len({clause(mon) for mon in available})<6 or len(costs)<6:
            return {**metadata,'status':'needs_inventory','plans':[],
                'message':'Read or enter at least six available Pokémon and six distinct owned/shop-verified held items.'}
        saved=profile.get('teams',{}).get(profile.get('active_team','default'),{}).get('sets',{})
        candidates=[]
        for mon in sorted(available):
            catalog=self.data['species'][mon];pool=[]
            record=saved.get(mon,{})
            if len(record.get('moves',[]))==4:pool.append({**record,'basis':'saved verified set'})
            sets=self.model.get('profiles',{}).get(mon,{}).get('sets',[])
            pool.extend({**row,'basis':'tournament set proposal'} for row in sets[:8])
            if _box and mon=='scizor' and {'bulletpunch','bugbite','closecombat'}<=set(record.get('moves',[])):
                pool.insert(0,{'species':mon,'moves':['bulletpunch','bugbite','closecombat','tailwind'],
                    'item':'scizorite','ability':'technician','nature':'Adamant','evs':{'hp':32,'atk':32,'spd':2},
                    'basis':'Box adaptation: keep three saved attacks and Technician; replace Swords Dance with Tailwind'})
            if _box and mon=='raichu':pool.insert(0,{'species':mon,'moves':['fakeout','nuzzle','encore','voltswitch'],
                'item':'focussash','ability':'lightningrod','nature':'Timid','evs':{'hp':32,'def':2,'spe':32},'basis':'Base Raichu support adaptation; no Mega stone required'})
            prior=self.meta.profile(mon)
            if not pool:
                moves=[move for move in sorted(prior.get('moves',{}),key=prior.get('moves',{}).get,reverse=True) if move in catalog['learnset'] and move in self.data['moves']][:4]
                if len(moves)==4:pool.append({'species':mon,'moves':moves,'basis':'usage-based adaptation; no complete tournament set'})
            per_mon=[];seen=set()
            for row in pool:
                moves=list(dict.fromkeys(row.get('moves',[])))
                if len(moves)!=4 or any(move not in catalog['learnset'] or move not in self.data['moves'] for move in moves):continue
                ability=row.get('ability')
                legal_abilities={key(a) for a in catalog['abilities'].values()}
                if ability not in legal_abilities:
                    ability=next((a for a,_ in self.meta.ranked(mon,'abilities',0) if a in legal_abilities),sorted(legal_abilities)[0])
                if _box and (mon,row.get('item')) in self.mega_abilities and row.get('item') not in costs:continue
                # Keep the empirical item first, then at most two available adaptations.
                items=([row['item']] if row.get('item') in costs else [])
                ranked=[item for item,_ in self.meta.ranked(mon,'items',0) if item in costs]
                special=sum(self.data['moves'][move]['category']=='Special' for move in moves)
                physical=sum(self.data['moves'][move]['category']=='Physical' for move in moves)
                generic=[item for item in ('lifeorb','focussash','leftovers','expertbelt','wiseglasses' if special>=2 else 'lumberry',
                    'muscleband' if physical>=2 else 'sitrusberry') if item in costs]
                items=list(dict.fromkeys(items+ranked+generic))
                for item in items[:(2 if _box else 8)]:
                    if _box and (mon,row.get('item')) in self.mega_abilities and item!=row.get('item'):continue
                    if _box and item=='choicescarf' and set(moves)&(PROTECT|{'nastyplot','calmmind','swordsdance','irondefense','bulkup','trickroom','tailwind','helpinghand','fakeout','encore','nuzzle','sleeppowder','yawn'}):continue
                    signature=(tuple(sorted(moves)),item,ability)
                    if signature in seen:continue
                    seen.add(signature)
                    sample=next((spread for spread in prior.get('spreads',[]) if spread['nature']==row.get('nature')),
                        next(iter(prior.get('spreads',[])),{'nature':'Serious','evs':{}}))
                    nature=row.get('nature') or sample['nature'];evs=row.get('evs',sample['evs'])
                    if _box and 'evs' not in row and nature in ('Quiet','Brave','Relaxed','Sassy') and 'trickroom' in moves:
                        evs={'hp':32,'spa' if special>=physical else 'atk':32,'def' if special>=physical else 'spd':2}
                    bulky_pivot=ability=='intimidate' and 'partingshot' in moves
                    if _box and 'evs' not in row and not bulky_pivot and ((physical>=2 and special==0 and evs.get('atk',0)<16) or (special>=2 and physical==0 and evs.get('spa',0)<16)):
                        offense='atk' if physical>=2 else 'spa'
                        evs=({'hp':32,offense:32,'spd' if offense=='atk' else 'def':2} if nature in ('Quiet','Brave','Relaxed','Sassy') else {'hp':2,offense:32,'spe':32})
                    if _box and {'bodypress','irondefense'}<=set(moves):evs={'hp':32,'def':32,'spd':2}
                    per_mon.append({'species':mon,'moves':moves,'item':item,'ability':ability,'nature':nature,'evs':evs,
                        'cost_vp':costs[item],'item_status':'owned' if costs[item]==0 and profile.get('items',{}).get(item,{}).get('count',0)>0 else 'verified shop',
                        'basis':row['basis']+(' · item adaptation' if item!=row.get('item') else ''),
                        'source_sets':self.model.get('profiles',{}).get(mon,{}).get('raw_sets',0)})
            candidates.extend(per_mon[:(18 if _box else 10)])
        # Canonical species order avoids multiplying the same team by permutations.
        def can_finish(last,used_items,used_species,remaining,budget):
            if not remaining:return True
            options={}
            for candidate in candidates:
                if candidate['species']>last and clause(candidate['species']) not in used_species and candidate['item'] not in used_items and candidate['cost_vp']<=budget:
                    options.setdefault(clause(candidate['species']),set()).add(candidate['item'])
            all_items=set().union(*options.values()) if options else set()
            if len(options)<remaining or len(all_items)<remaining:return False
            if sum(sorted(costs[item] for item in all_items)[:remaining])>budget:return False
            # Maximum matching preserves item-clause feasibility during pruning.
            matched={}
            def augment(mon,visited):
                for item in sorted(options[mon]):
                    if item in visited:continue
                    visited.add(item)
                    if item not in matched or augment(matched[item],visited):matched[item]=mon;return True
                return False
            for mon in sorted(options):
                augment(mon,set())
                if len(matched)>=remaining:return True
            return False
        # Condition the beam itself on a named opponent. A specialist discarded
        # during roster generation cannot be recovered by reranking finalists.
        coverage = {}
        if opponent_team is not None:
            foe = [self.matchups._set(row, True) for row in field[0]['team']]
            for row in candidates:
                actor = self.matchups._set(row, False)
                coverage[id(row)] = [self.matchups._pressure(actor, target) -
                    .35*self.matchups._pressure(target, actor) for target in foe]
        beam=[([],0.,0)]
        for depth in range(6):
            expanded=[]
            for team,_,spent in beam:
                used_items={row['item'] for row in team};last=team[-1]['species'] if team else ''
                used_species={clause(row['species']) for row in team}
                for row in candidates:
                    if (not _box and row['species']<=last) or clause(row['species']) in used_species or row['item'] in used_items or spent+row['cost_vp']>budget_vp:continue
                    if _box and (row['species'],row.get('item')) in self.mega_abilities and any((mon['species'],mon.get('item')) in self.mega_abilities for mon in team):continue
                    if not _box and not can_finish(row['species'],used_items|{row['item']},used_species|{clause(row['species'])},5-depth,budget_vp-spent-row['cost_vp']):continue
                    # Place the required box core before filling open slots. The
                    # unordered box search still explores set and item variants.
                    if _box and depth < len(required) and row['species'] not in required:
                        continue
                    proposal = team + [row]
                    if len(required - {member['species'] for member in proposal}) > 5-depth:
                        continue
                    score = self.score(proposal)
                    if coverage:
                        scores = [max(coverage[id(member)][j] for member in proposal) for j in range(6)]
                        score += sum(scores)/6 + .35*min(scores)
                    expanded.append((proposal, score, spent+row['cost_vp']))
            if _box:
                unique={}
                for entry in expanded:
                    signature=tuple(sorted((row['species'],row['item'],row['ability'],tuple(row['moves'])) for row in entry[0]))
                    unique.setdefault(signature,entry)
                expanded=list(unique.values())
            ordered=sorted(expanded,key=lambda row:(-row[1],row[2]))
            if _box:
                # Preserve distinct sixes instead of letting item/move variants
                # of a single partial roster occupy the whole beam.
                counts={};diverse=[]
                for entry in ordered:
                    roster=tuple(sorted(row['species'] for row in entry[0]))
                    if counts.get(roster,0)>=2:continue
                    counts[roster]=counts.get(roster,0)+1;diverse.append(entry)
                    if len(diverse)>=beam_width:break
                ordered=diverse
            beam=ordered[:beam_width]
            if not beam:break
        plans=[];seen_species=set()
        for team,score,spent in beam:
            if len(team)!=6:continue
            signature=tuple(sorted(row['species'] for row in team))
            if signature in seen_species:continue
            seen_species.add(signature);roles=self.roles(team);warnings=[]
            if not roles['speed_control']:warnings.append('No speed-control move in this proposal.')
            if roles['protect_users']<3:warnings.append('Few Protect/Detect users; double targeting and stalling field turns are harder.')
            if not roles['redirection']:warnings.append('No redirection option; setup depends more on positioning and Fake Out.')
            sparse=[self.data['species'][row['species']]['name'] for row in team if row['source_sets']<5]
            if sparse:warnings.append('Sparse tournament set evidence: '+', '.join(sparse)+'.')
            trial={row['species'] for row in collection.values() if row.get('access')=='trial' and
                not any(other['species']==row['species'] and other.get('access')!='trial' for other in collection.values())}
            if any(row['species'] in trial for row in team):warnings.append('Trial Pokémon may expire and cannot be trained during the trial.')
            pairs=sorted([self.pair(a['species'],b['species']) for a,b in combinations(team,2)],key=lambda row:(row['supported'],row['teams']),reverse=True)
            lead=sorted(combinations(team,2),key=lambda pair:self.score(list(pair)),reverse=True)[0]
            game_plan=[]
            if 'tailwind' in roles['speed_control']:game_plan.append('Create a Tailwind turn, then pressure with its attacking partner; assess opposing speed control before committing.')
            if 'trickroom' in roles['speed_control']:game_plan.append('Use the Trick Room option when the chosen four benefit from reversed speed order; the submitted six need not all enter.')
            if roles['fake_out']:game_plan.append('Fake Out can create a positioning or setup turn against susceptible targets; immunity and protection still matter.')
            if any('calmmind' in row['moves'] for row in team):game_plan.append('A Calm Mind option offers a slower setup route when its partner can contain immediate pressure.')
            if any('swordsdance' in row['moves'] for row in team):game_plan.append('A Swords Dance option threatens later physical pressure; do not expose it to a double target without support.')
            plans.append({'team':team,'score':round(score,3),'item_purchase_vp':spent,'roles':roles,'pairs':pairs[:4],
                'proposed_lead':[row['species'] for row in lead],'warnings':warnings,'game_plan':game_plan,
                'shopping_list':[{'item':row['item'],'price_vp':row['cost_vp']} for row in team if row['item_status']=='verified shop']})
            if len(plans)==12:break
        plans = rank_compositions(plans, field, self.matchups)
        return {**metadata,'status':'ready' if plans else 'no_feasible_team','plans':plans,
            'message':'Proposed changes for review; verified current team is preserved.' if plans else 'No six-member set combination meets the current item and budget constraints. Expand the verified inventory or shop list.'}
