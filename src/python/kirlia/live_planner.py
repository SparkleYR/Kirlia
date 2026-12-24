"""Finite Champions counterfactual analysis with explicit hidden-set assumptions."""
from copy import deepcopy
from datetime import datetime, timezone
import json
import math
from pathlib import Path

from .form_identity import registered_source
from .simulator import SimulatorClient, SimulatorError
from .replay_learning import ReplayMoveModel, context_key
from .tournaments import TournamentSets


def rank_options(rows):
    """Relative shares of displayed utilities, at one score unit per log weight."""
    rows.sort(key=lambda row: -row['score'])
    del rows[3:]
    if not rows:
        return
    best = rows[0]['score']
    weights = [math.exp(row['score']-best) for row in rows]
    total = sum(weights)
    shares = [100 * weight / total for weight in weights]
    for index, row in enumerate(rows):
        row.update(rank=index+1, share_pct=round(shares[index],2),
                   gap_to_first_pp=round(shares[0]-shares[index],2),
                   score_gap=round(best-row['score'],4))


class LivePlanner:
    def __init__(self, client, meta, *, experimental_first_entry_coverage=False):
        self.client, self.meta = client, meta
        self.experimental_first_entry_coverage = experimental_first_entry_coverage
        self.cache_key = None
        self.cache = None
        self.tournaments = TournamentSets()
        self.replay = ReplayMoveModel.load(Path(__file__).with_name('resources')/'replay-model.json')
        try:
            age = (datetime.now(timezone.utc)-datetime.fromisoformat(self.replay.model['created_at'])).total_seconds()
            if not self.replay.model.get('deployment_eligible') or not 0 <= age < 30*86400:
                self.replay = ReplayMoveModel()
        except (ValueError, KeyError, TypeError):
            self.replay = ReplayMoveModel()

    def predictions(self, advisor, mon, active):
        counts = self.replay.model.get('species_counts', {}).get(mon, {})
        if sum(counts.values()) < 20:
            return {}
        status = advisor.ledger.mon('opponent', mon)['status']
        context = context_key(mon, [row['species'] for row in active['own']], status, advisor.ledger.turn)
        pool = advisor.legal_moves(mon, advisor.data['species'][mon]['learnset'])
        return self.replay.distribution(mon, context, pool, self.meta.profile(mon).get('moves', {}))

    def close(self):
        self.client.close()

    def evaluate_position(self, scenarios, state, joint, depth=2, *, practice_context=None, review='standard'):
        budget = {}
        if getattr(self.client,'live_md',False):
            if joint:
                budget['budget_ms'] = getattr(self,'budget_ms',8000)
            if practice_context == 'verified-private-doubles':
                budget['practice_context']=practice_context
                if joint:
                    budget['review']=review
        try:
            return self.client.request('live-model', scenarios=scenarios, ledger=state, joint=joint,
                                       depth=depth, **budget)
        except SimulatorError:
            if self.client.running:
                raise
            # Live position requests are stateless. Replacing a timed-out worker
            # does not replay any phone input or training event.
            old = self.client
            self.client = SimulatorClient(path=old.path, format=old.format, timeout=old.timeout,
                                          live_md=getattr(old,'live_md',False))
            old.close()
            if getattr(old,'live_md',False):
                raise
            return self.client.request('live-model', scenarios=scenarios, ledger=state, joint=joint, depth=1)

    def confirmed_bench(self, advisor, active, side):
        """Preview and an imported six never establish the four actually brought."""
        active_ids={row['species'] for row in active[side]}
        forms=advisor.ledger.forms[side]
        active_ids.update(base for base,form in forms.items() if form in active_ids)
        picks = set(advisor.brought)
        if side=='own' and getattr(advisor,'manual_policy',False):
            # Discard stale selection tabs if the actual lead or a switch
            # disproves the reading. A suggestion never confirms a reserve.
            seen = {mon for mon,state in advisor.ledger.mons[side].items() if state.get('was_active')}
            if (seen | active_ids) - picks - set(forms.values()):
                picks.clear()
        rows=[]
        for mon,state in sorted(advisor.ledger.mons[side].items()):
            brought = side == 'own' and mon in picks
            if mon in active_ids or mon in forms or not (brought or state.get('was_active')) or state.get('fainted'):
                continue
            base=registered_source(advisor,mon) if advisor.data['species'][mon].get('isMega') else ''.join(c.lower() for c in advisor.data['species'][mon].get('baseSpecies','') if c.isalnum())
            record=advisor.known[side].get(mon,advisor.known[side].get(base,{}))
            if side=='own' and len(advisor.legal_moves(mon,record.get('moves',[])))!=4:
                continue
            rows.append({'species':mon,'hp':state.get('hp')})
        # Conflicting history cannot establish an expanded ranked roster.
        return rows if len(rows)<=2 and len(rows)+len(active[side])<=4 else []

    def scenarios(self, advisor, active, result=None):
        scenarios, assumptions = [], set()
        potential=[]
        if (getattr(advisor,'manual_policy',False) and len(advisor.opponent_team)==6 and
                len(active['opponent'])==2 and not (result or {}).get('unknown_slot')):
            seen={registered_source(advisor,m) for m,r in advisor.ledger.mons['opponent'].items() if r.get('was_active') or r.get('fainted')}
            seen.update(registered_source(advisor,m['species']) for m in active['opponent'])
            if len(seen)<4:
                # Stress-test a switch into the most threatening coverage.
                # No hidden reserve is written to the player's observations.
                attacks=[advisor.data['moves'][move]['type'] for row in active['own']
                    for move in advisor.known['own'].get(row['species'],{}).get('moves',[])
                    if advisor.data['moves'][move]['category']!='Status']
                def cover(mon):
                    return sum(max(0,max(advisor.effectiveness(t,advisor.data['species'][r['species']])
                        for r in active['opponent'])-advisor.effectiveness(t,advisor.data['species'][mon])) for t in attacks)
                def reserve_risk(mon):
                    on_board={registered_source(advisor,r['species']) for r in active['opponent']}
                    combo=(mon=='dondozo' and any(m.startswith('tatsugiri') for m in on_board) or
                           mon.startswith('tatsugiri') and 'dondozo' in on_board)
                    return cover(mon)+(3 if combo else 0)
                potential=sorted((m for m in advisor.opponent_team if m not in seen),key=reserve_risk,reverse=True)
        traps = [v['volatiles']['partiallytrapped'] for records in advisor.ledger.mons.values()
                 for v in records.values() if v.get('volatiles',{}).get('partiallytrapped')]
        worlds=max(4 if traps else 3,len(((result or {}).get('unknown_slot') or {}).get('possible',[])))
        if traps:
            assumptions.add('Fire Spin duration and residual damage are sampled from the remaining possibilities.')
        live = getattr(advisor,'live_md',False)
        matching = self.matching_teams(advisor) if live else []
        inferred_items = {}
        if live:
            for read in self.team_reads(advisor,advisor.opponent_team):
                if read.get('item'):
                    from .advisor import identifier
                    inferred_items[read['species']] = identifier(read['item'])
        if matching:
            assumptions.add(f'{len(matching)} compatible registrations match this six. Top-eight finishes are sampled first.')
        for index in range(worlds):
            scenario = {'allow_mega': {side:not bool(advisor.ledger.forms[side]) for side in ('own','opponent')},
                        'bench':{'own':[],'opponent':[]}}
            for side in ('own', 'opponent'):
                scenario[side] = []
                assigned_items=set()
                bench=self.confirmed_bench(advisor,active,side)
                if side=='opponent' and index and potential and len(bench)<2:
                    scenario['possible_switch']=potential[(index-1)%len(potential)]
                    bench.append({'species':scenario['possible_switch'],'hypothetical':True})
                for number,row in enumerate(active[side]+bench):
                    benched=number>=len(active[side])
                    choices = row.get('hypotheses') or [row['species']]
                    mon = choices[index%len(choices)]
                    species = advisor.data['species'][mon]
                    base = (registered_source(advisor,mon) if species.get('isMega') else
                            ''.join(c.lower() for c in species.get('baseSpecies', '') if c.isalnum()))
                    record = advisor.known[side].get(mon, advisor.known[side].get(base, {}))
                    profile = self.meta.profile(mon)
                    reserved_items={value.get('item') for key,value in advisor.known[side].items() if key not in (mon,base) and value.get('item')}
                    if live and side=='opponent':
                        if index>=len(matching):
                            reserved_items.update(value for key,value in inferred_items.items() if key!=mon)
                        record = dict(record,excluded_items=reserved_items | assigned_items)
                    candidates = self.tournaments.candidates(base if species.get('isMega') else mon, record,
                        advisor.opponent_team, form=mon if species.get('isMega') else None) if side == 'opponent' else []
                    candidates=[value for value in candidates if not value.get('item') or value['item'] not in assigned_items|reserved_items or value['item']==record.get('item')]
                    submitted = candidates[min(index,len(candidates)-1)] if candidates else {}
                    registration = base if species.get('isMega') else mon
                    if index<len(matching) and side=='opponent' and registration in matching[index]:
                        signature = matching[index][registration]
                        submitted = dict(ability=signature[0],item=signature[1],nature=signature[2],
                                         moves=signature[3:],md=True)
                    elif live and candidates:
                        # Stratified sampling keeps the most supported build
                        # first. A rare tail item no longer gets a whole world.
                        threshold = sum(c['weight'] for c in candidates)*index/worlds
                        for candidate in candidates:
                            threshold -= candidate['weight']
                            if threshold < 0:
                                submitted = candidate
                                break
                    if live and side == 'opponent' and not benched and index == worlds - 1:
                        submitted, tactic = self.tactical_build(advisor, mon, record, active, submitted)
                        if tactic:
                            name = advisor.data['moves'][tactic]['name']
                            assumptions.add(f'{species["name"]}: checking {name} from a compatible registration.')
                    # Reserve one existing uncertainty world for a plausible
                    # first-entry-exclusive response that prevalence ranking
                    # otherwise drops. Use an actual compatible set, not a
                    # fabricated reveal or an added fourth simulation world.
                    if (self.experimental_first_entry_coverage and side=='opponent' and not benched
                            and index==worlds-1 and candidates
                            and all(candidate.get('md') for candidate in candidates)
                            and advisor.ledger.mon(side,mon).get('active_turns')==0
                            and len(record.get('moves',()))<4):
                        entry={move for move in advisor.legal_moves(mon,['fakeout','firstimpression'])
                               if record.get('move_pp',{}).get(move)!=0}
                        covered={m for candidate in candidates[:worlds] for m in candidate['moves']}
                        missing=entry-covered-set(record.get('moves',()))
                        variant=next((candidate for candidate in candidates if missing.intersection(candidate['moves'])
                                      and len(advisor.legal_moves(mon,candidate['moves']))==len(candidate['moves'])),None)
                        if variant:
                            submitted=variant
                            label=', '.join(sorted(missing.intersection(variant['moves'])))
                            assumptions.add(f'{species["name"]}: first-entry {label} coverage hypothesis from a compatible registration.')
                    if submitted.get('md'):
                        assumptions.add(f'{species["name"]} uses a compatible M-D registration hypothesis. Stat points are sampled.')
                        if getattr(advisor,'live_md',False) and not record.get('item') and submitted.get('item') and advisor.ledger.mon(side,mon).get('item_active') is not False:
                            assumptions.add(f'{species["name"]} may hold {advisor.data["items"][submitted["item"]]["name"]}.')
                    elif submitted:
                        assumptions.add(f'{species["name"]}: correlated tournament set hypothesis from {len(submitted["events"])} training event(s); revealed moves/items take precedence.')
                    if row.get('hp') is None:
                        assumptions.add(f'{species["name"]}: current HP unread; any calculation is conditional on the last known or full-HP baseline.')
                    profile_id, mega_item = mon, None
                    if side == 'opponent' and index and not submitted and not live and not advisor.ledger.forms['opponent'] and not species.get('isMega') and not record.get('item') and advisor.ledger.mon(side, mon).get('item_active') is not False:
                        forms = [row for row in advisor.data['species'].values() if row.get('isMega') and
                                 registered_source(advisor,row['id']) == mon and row.get('requiredItem')]
                        forms.sort(key=lambda row:-self.meta.profile(row['id']).get('usage',0))
                        if forms and not (index==1 and species['baseStats']['spe']>=100 and 'tailwind' in species['learnset']):
                            form = forms[min(index-1,len(forms)-1)]
                            candidate_item = ''.join(c.lower() for c in form['requiredItem'] if c.isalnum())
                            if candidate_item in advisor.data['items']:
                                profile_id, mega_item = form['id'], candidate_item
                                profile = self.meta.profile(profile_id)
                                assumptions.add(f'{species["name"]}: {form["name"]} with {form["requiredItem"]} is an unconfirmed Mega-response hypothesis.')
                    moves = advisor.legal_moves(mon, record.get('moves', []))
                    if side=='own' and record.get('moves_conflict'):
                        moves=[]
                        assumptions.add(f'{species["name"]}: current menu differs from the saved set; waiting for a second clear reading before updating it.')
                    if side == 'own' and result and result.get('phase') == 'target_selection' and result.get('selecting') == mon and result.get('visible_moves'):
                        moves = [move for move in moves if move in result['visible_moves']]
                    if side == 'opponent':
                        predictions = self.predictions(advisor, mon, active)
                        prior_moves = [move for move, frequency in self.meta.ranked(profile_id, 'moves', .03)
                                       if move in species['learnset'] and move not in moves]
                        if submitted:
                            prior_moves = [move for move in submitted['moves'] if move not in moves]
                        elif predictions:
                            ranked = sorted(predictions, key=predictions.get, reverse=True)
                            prior_moves = list(dict.fromkeys([m for m in ranked if m not in moves][:4]+prior_moves))
                        if index and not submitted and len(prior_moves) > 4-len(moves):
                            # Retain the strongest common moves while varying coverage/support.
                            offset = min(index, len(prior_moves)-1)
                            prior_moves = prior_moves[:2]+prior_moves[2+offset:]+prior_moves[2:2+offset]
                        if index==2 and not submitted and len(moves)<4 and {'irondefense','bulkup','calmmind','amnesia'} & set(moves):
                            recovery = advisor.legal_moves(mon,['roost','recover','slackoff','softboiled','synthesis','shoreup'])
                            prior_moves = list(dict.fromkeys([m for m in recovery if m not in moves]+prior_moves))
                        if not submitted and predictions and 'swordsdance' in moves and len(moves)<4:
                            # A generic execution forecast can fill every attack
                            # slot with special moves even after Swords Dance.
                            physical = [m for m in ranked if m not in moves and
                                        advisor.data['moves'][m]['category']=='Physical' and
                                        advisor.data['moves'][m].get('basePower',0)>=60]
                            stab = [m for m in physical if advisor.data['moves'][m]['type'] in species['types']]
                            prior_moves = list(dict.fromkeys(stab[:1]+physical[:1]+prior_moves))
                        moves = list(dict.fromkeys(moves+prior_moves))[:4]
                        if not moves:
                            assumptions.add(f'{species["name"]}: no measured move profile; opponent responses unavailable.')
                    spread = profile.get('spreads', []) if side=='opponent' else []
                    sample = spread[min(index, len(spread)-1)] if spread else {'nature': 'Serious', 'evs': {}}
                    if side=='opponent' and not spread and (not submitted or submitted.get('md')) and index:
                        # Bracket plausible speed and bulk where the closed-sheet
                        # format supplies no measured spread. Never store as a reveal.
                        special = species['baseStats']['spa']>species['baseStats']['atk']
                        if getattr(advisor,'live_md',False) and submitted:
                            categories = [advisor.data['moves'][m]['category'] for m in moves]
                            special = categories.count('Special') > categories.count('Physical')
                        offense = 'spa' if special else 'atk'
                        if index==1:
                            sample={'nature':'Timid' if special else 'Jolly','evs':{'spe':32,offense:32,'hp':2}}
                        else:
                            bulk = 'def' if 'bodypress' in moves or 'irondefense' in moves else offense
                            sample={'nature':{'def':'Impish','spa':'Modest','atk':'Adamant'}[bulk],
                                    'evs':{'hp':32,bulk:32,'spd':2}}
                    evs = deepcopy(record.get('evs', sample['evs']))
                    nature = record.get('nature') or submitted.get('nature') or sample['nature']
                    if 'evs' not in record or 'nature' not in record:
                        assumptions.add(f'{species["name"]}: stats use '+('sampled source spreads' if spread else
                            'unmeasured fast-offense and bulky alternatives' if sample['evs'] else 'neutral zero-point baseline')+'.')
                    # Own numerical maximum HP is direct evidence for Champions HP points.
                    health = advisor.ledger.mon(side, mon).get('health') or ''
                    if side == 'own' and '/' in health and 'evs' not in record:
                        try:
                            points = int(health.split('/')[1])-species['baseStats']['hp']-75
                            if 0 <= points <= 32:
                                evs['hp'] = points
                                excess = max(0, sum(evs.values())-66)
                                for stat in sorted((s for s in evs if s != 'hp'), key=lambda s: -evs[s]):
                                    remove = min(excess, evs[stat]); evs[stat] -= remove; excess -= remove
                        except ValueError:
                            pass
                    values = {}
                    for field, kind in (('item', 'items'), ('ability', 'abilities')):
                        prior = self.meta.ranked(mon, kind, .1)
                        if side=='own':prior=[]
                        if field=='item':prior=[(value,frequency) for value,frequency in prior if value not in assigned_items|reserved_items]
                        if field in record and record[field] is not None:
                            value = record[field]
                        elif submitted.get(field) and not (field=='ability' and species.get('isMega')):
                            value = submitted[field]
                        elif prior:
                            value, frequency = prior[min(index, len(prior)-1)]
                            assumptions.add(f'{species["name"]}: {advisor.data[kind].get(value, {}).get("name", value)} is a {frequency:.0%} source-set {field} assumption.')
                        elif side=='opponent' and field=='ability' and species.get('abilities'):
                            abilities=[name for name in species['abilities'].values()
                                       if ''.join(c.lower() for c in name if c.isalnum()) in advisor.data['abilities']]
                            assumed=abilities[index % len(abilities)] if abilities else None
                            value=''.join(c.lower() for c in assumed if c.isalnum()) if assumed else None
                            if assumed:
                                assumptions.add(f'{species["name"]}: {assumed} is a legal ability hypothesis.')
                        else:
                            value = None
                            assumptions.add(f'{species["name"]}: unknown {field}; neutral assumption.')
                        values[field] = value
                    if mega_item:
                        values['item'] = mega_item
                    if (side=='opponent' and index==1 and not live and not submitted and not record.get('item')
                            and 'tailwind' in moves and species['baseStats']['spe']>=100
                            and 'focussash' not in assigned_items|reserved_items
                            and advisor.ledger.mon(side,mon)['item_active'] is not False):
                        values['item']='focussash'
                        assumptions.add(f'{species["name"]}: checking a possible Focus Sash on a fast Tailwind setter.')
                    if advisor.ledger.mon(side, mon).get('item_active') is False:
                        values['item'] = None
                    if values.get('item'):assigned_items.add(values['item'])
                    destination=scenario['bench'][side] if benched else scenario[side]
                    if row.get('hypothetical'):
                        assumptions.add(f'{species["name"]} is a possible opposing switch from preview. Its selection is unknown.')
                    elif benched:
                        assumptions.add(f'{species["name"]}: confirmed reserve; off-screen HP and status use the last observation or a full-HP baseline.')
                    destination.append({'species': mon, 'moves': moves, 'evs': evs, 'nature': nature,
                                           'move_pp': record.get('move_pp', {}),
                                           'move_weights': predictions if side == 'opponent' else {}, **values})
            if traps or scenario not in scenarios:
                scenarios.append(scenario)
        for scenario in scenarios:
            known_four = {}
            for side in ('own','opponent'):
                forms = advisor.ledger.forms[side]
                fainted = {forms.get(mon,mon) for mon,row in advisor.ledger.mons[side].items() if row.get('fainted')}
                visible = {row['species'] for row in scenario[side]+scenario['bench'][side]}
                known_four[side] = len(visible | fainted)==4 and not (visible & fainted) and not (
                    side=='opponent' and (scenario.get('possible_switch') or (result or {}).get('unknown_slot')))
            scenario['known_four'] = known_four
        return scenarios, sorted(assumptions)

    def analyze(self, advisor, result):
        active = result['active']
        unknown = result.get('unknown_slot')
        if unknown:
            from .manual_state import hypothetical
            active = hypothetical(result)
        result['analysis'] = {'backend': 'Pokemon Showdown Champions', 'status': 'waiting'}
        if not active['own'] or not active['opponent']:
            return
        if any(row.get('hp') == 0 for side in active.values() for row in side):
            result['warnings'].insert(0, {'level': 'info', 'text': 'A fainted slot is still on screen. Waiting for replacement selection or the next clear decision frame.'})
            return
        # Never make a joint recommendation using an unassigned move menu.
        if result['phase'] in ('move_selection', 'target_selection') and not result['selecting']:
            result['warnings'].insert(0, {'level': 'warning', 'text': 'Move-menu ownership is ambiguous or conflicts with a Champions learnset. Move recommendations are withheld.'})
            return
        scenarios, assumptions = self.scenarios(advisor, active, result)
        complete = all(row['moves'] for row in scenarios[0]['own'])
        enemy_complete = all(row['moves'] for row in scenarios[0]['opponent'])
        state = advisor.ledger.snapshot()
        if unknown and 'hp' in unknown:
            for mon in unknown['possible']:
                state['pokemon']['opponent'].setdefault(mon,{})['hp']=unknown['hp']
        # No full paired recommendation unless both own slots are identified,
        # or the other slot has been explicitly observed to faint.
        def accounted(side):
            lost = {advisor.ledger.forms[side].get(m,m) for m,r in state['pokemon'][side].items() if r.get('fainted')}
            interaction=state.get('interactions',{}).get(side,{})
            return len(active[side])==2 or len(lost)>=3 or any(m['species']==interaction.get('host') for m in active[side])
        own_alive,foe_alive = accounted('own'),accounted('opponent')
        hp_complete = all(row.get('hp') is not None or row.get('commanding') for row in active['own'])
        joint = complete and enemy_complete and own_alive and foe_alive and hp_complete and result['phase'] != 'target_selection'
        manual = getattr(advisor,'manual_policy',False)
        if manual and joint:
            if advisor.previous_preview and state['turn']==1:
                for side,rows in active.items():
                    for row in rows:
                        seen = state['pokemon'][side].get(row['species'],{})
                        if seen.get('active_turns') is None and not seen.get('last_move'):
                            seen['active_turns']=0
            if all(len(row['moves'])==4 for row in scenarios[0]['own']):
                for scenario in scenarios:
                    scenario['use_actor']=True
        seconds=result.get('controls',{}).get('seconds_remaining')
        short_clock=manual and isinstance(seconds,int) and 0<seconds<=18
        depth=1 if len(scenarios)>3 or short_clock else 2
        if getattr(self.client,'live_md',False):
            self.budget_ms = min(2500,max(500,(seconds-2)*1000)) if short_clock else 8000
        live_practice = bool(getattr(self.client,'live_md',False)) and manual
        context = getattr(advisor,'practice_context',None) or ('verified-private-doubles' if live_practice else None)
        kwargs = (dict(practice_context=context,review=getattr(advisor,'practice_review','standard'))
                  if live_practice and context=='verified-private-doubles' else {})
        key = json.dumps({'scenarios': scenarios, 'state': state, 'joint': joint, 'depth':depth,
                          'scope':kwargs,'generation':getattr(advisor,'match_generation',None) if kwargs else None}, sort_keys=True)
        try:
            if key != self.cache_key:
                model = self.evaluate_position(scenarios, state, joint, depth, **kwargs)
                self.cache_key, self.cache = key, model
            else:
                model = deepcopy(self.cache)
        except (SimulatorError, OSError, ValueError) as error:
            result['analysis'].update(status='unavailable', error=str(error))
            result['warnings'].insert(0, {'level': 'warning', 'text': 'Champions analysis unavailable; recommendations withheld. '+str(error)})
            return
        result['analysis'] = {'status': 'ready', 'backend': model['backend'], 'scenario_count': len(model['scenarios']),
            'assumptions': assumptions, 'limits': model['limitations'], 'coverage': [
                {'legal': row['legal_joint'], 'screened': row['screened_joint']} for row in model['scenarios']]}
        if not hp_complete and complete and enemy_complete and own_alive and foe_alive and result['phase'] != 'target_selection':
            # Current HP must be observed for a joint plan. Retain conditional
            # damage/speed evidence, but don't label an ineligible plan ready.
            result['analysis'].update(status='conditional', reason_code='own_hp_unread')
        result['analysis']['tournament_model'] = self.tournaments.metadata()
        result['analysis']['search'] = model.get('search',{})
        if short_clock:
            result['analysis']['search']['clock_limited']=True
        if manual:
            result['analysis']['top_recommendations'] = model['recommendations']
            result['analysis']['sampled_replies'] = [
                dict(scenario=world['index'], responses=world['responses']) for world in model['scenarios']]
            result['analysis']['state_uncertainty'] = [
                dict(side=side,species=mon,**record['pending_stat_change'])
                for side,records in state.get('pokemon',{}).items() for mon,record in records.items()
                if record.get('pending_stat_change') and not record['pending_stat_change'].get('applied')
                and mon in {m['species'] for m in active[side]}]
        if manual:
            result['analysis']['possible_switches'] = list(dict.fromkeys(
                s['possible_switch'] for s in scenarios if s.get('possible_switch')))
        policy = model.get('policy') or {}
        basis = 'Champions simulation'
        if manual and joint:
            if not policy:
                policy = {'active':False,'kind':'move','reason':'Confirm all four moves for each active Pokémon'}
            result['analysis']['policy'] = policy
            if model.get('search',{}).get('fallback'):
                basis = 'Legal shortlist fallback'
                result['warnings'].append({'level':'info','text':policy['reason']+'. Showing a legal option without rollout scores.'})
            elif policy['active']:
                basis = 'Self-play moves + simulation'
            else:
                basis = 'Simulation fallback'
                result['warnings'].append({'level':'info','text':f"Self-play moves unavailable. {policy['reason']}"})
        for foe in result.get('opponent_options', []):
            species=advisor.data['species'][foe['species']]
            base=registered_source(advisor,foe['species']) if species.get('isMega') else foe['species']
            record=advisor.known['opponent'].get(foe['species'],advisor.known['opponent'].get(base,{}))
            sets=self.tournaments.candidates(base if species.get('isMega') else foe['species'],record,
                advisor.opponent_team,form=foe['species'] if species.get('isMega') else None)
            if sets:
                denominator=sum(row['weight'] for row in sets)
                existing={row['id']:row for row in foe['moves'] if row.get('revealed')}
                frequencies={move:sum(row['weight'] for row in sets if move in row['moves'])/denominator
                    for row in sets for move in row['moves']}
                for move,frequency in sorted(frequencies.items(),key=lambda row:-row[1])[:6]:
                    existing.setdefault(move,{'id':move,'move':advisor.data['moves'][move]['name'],
                        'category':advisor.data['moves'][move]['category'],'revealed':False,
                        'set_frequency':frequency,'effect':'Tournament set hypothesis; simulated effect depends on position'})
                foe['moves']=list(existing.values())
                foe['set_model']='Compatible tournament training sets; inclusion frequencies, not next-action probabilities.'
            probabilities = self.predictions(advisor, foe['species'], active)
            if not probabilities:
                continue
            existing = {row['id']: row for row in foe['moves']}
            for move in sorted(probabilities, key=probabilities.get, reverse=True)[:4]:
                existing.setdefault(move, {'id': move, 'move': advisor.data['moves'][move]['name'],
                    'category': advisor.data['moves'][move]['category'], 'revealed':False,
                    'set_frequency':self.meta.profile(foe['species']).get('moves', {}).get(move), 'effect':'replay-ranked option'})
            for move in existing.values():
                move['model_weight'] = probabilities.get(move['id'], 0)
            foe['moves'] = sorted(existing.values(), key=lambda row:(not row.get('revealed'),-row['model_weight']))[:6]
            accuracy = self.replay.model.get('metrics', {}).get('model', {}).get('top1', 0)
            foe['action_model'] = f'Replay move-choice baseline; relative weights, not calibrated action probabilities. Held-out top-1 {accuracy:.1%}.'
        result['analysis']['opponent_model'] = 'Replay move-choice baseline where at least 20 species actions exist; otherwise finite unweighted responses.'
        if result['phase'] == 'target_selection':
            result['warnings'].append({'level': 'info', 'text': 'Showing targets for the selected move. The other slot’s commitment is still unknown.'})
        result['damage_estimates'] = self.damage_summary(model)
        result['speed_estimates'] = self.speed_summary(model)
        result['limits'] = ['Partial screen observations can miss effects. Unknowns are sampled assumptions.', *model['limitations']]
        for recommendation in model['recommendations']:
            actions = recommendation['actions']
            if not all(action.get('kind')=='switch' or action['move'] in advisor.legal_moves(action['actor'], [action['move']]) for action in actions):
                continue
            targets = len(active['opponent']) - int(bool(state.get('interactions',{}).get('opponent')) and len(active['opponent'])==2)
            title = ' + '.join(self.action_title(advisor, action, targets) for action in actions)
            if unknown:
                target = advisor.data['species'][unknown['possible'][0]]['name']
                slot = ('left','right')[unknown['slot']]
                title = title.replace('→ '+target,'→ '+unknown['label']+' ('+slot+')')
                reasons = ['Paired line across possible identities for the '+slot+' slot. Confirm the portrait before committing.']
            else:
                reasons = [self.reason(advisor, result, action) for action in actions]
            review = model.get('search', {}).get('review', {})
            if review.get('changed') and recommendation is model['recommendations'][0]:
                reasons.insert(0,review['reason'])
            save=recommendation.get('preservation',{})
            if save:
                actor=advisor.data['species'][save['actor']]['name']
                if save.get('cover') and not unknown:
                    reasons.append('The single-target attack can KO on a low roll in a sampled set and bypass Wide Guard. A switch or Protect can deny it.')
                if any(x.get('move')=='dracometeor' for x in actions):
                    reasons.append('Draco Meteor has 90% base accuracy and drops Special Attack two stages on a hit.')
                if save.get('confused'):
                    reasons.insert(0,'Switching clears confusion on '+actor+'.')
                if save.get('counter'):
                    threat=advisor.data['species'][save['counter']]['name']
                    reasons.insert(0,f'Preserve {actor} for {threat} in back. It has your only known 4× coverage by type.')
            if manual and any(a.get('spread') for a in actions):
                blockers = {m['species'] for s in scenarios for m in s['opponent'] if 'wideguard' in m['moves']}
                if blockers:
                    reasons.insert(0,'Wide Guard from '+', '.join(advisor.data['species'][m]['name'] for m in sorted(blockers))+
                                   ' can block the spread attack. A single-target attack bypasses it.')
            if manual and any(a.get('priority', 0) > 0 and a.get('target_side') == 'foe' for a in actions):
                blockers = {m['species'] for s in scenarios for m in s['opponent'] if 'quickguard' in m['moves']}
                if blockers:
                    names = ', '.join(advisor.data['species'][m]['name'] for m in sorted(blockers))
                    reasons.insert(0, f'Quick Guard from {names} can block the priority attack.')
            threats = recommendation.get('incoming',[])
            if any(action.get('move')=='haze' for action in actions):
                reasons.append('Haze clears stat stages on both sides, including opposing Attack drops from Intimidate.')
            if recommendation.get('policy_cost',0)>.02:
                reasons.append('A surviving opponent can activate a sampled Weakness Policy.')
            if recommendation.get('ability_cost',0)>.01:
                reasons.append('This line can activate the opponent’s Flash Fire in a sampled reply.')
            for hit in recommendation.get('guarded',[]):
                foe = advisor.data['species'][hit['actor']]['name']
                move = advisor.data['moves'][hit['move']]['name']
                actor = advisor.data['species'][hit['target']]['name']
                reasons.insert(0,f'Protect covers a possible faster {move} from {foe} into {actor} '
                                 f'({hit["min"]:.0%}–{hit["max"]:.0%} before switches).')
            for action in actions:
                threat = next((hit for hit in threats if hit['target']==action['actor']),None)
                if threat:
                    foe = advisor.data['species'][threat['actor']]['name']
                    move = advisor.data['moves'][threat['move']]['name']
                    actor = advisor.data['species'][action['actor']]['name']
                    reasons.append(f'{foe} can move first or tie with {move} in a sampled set '
                                   f'(Speed {threat["foe_speed"]} vs {actor}’s {threat["own_speed"]}, including move priority and field order). '
                                   f'Raw damage {threat["min"]:.0%}–{threat["max"]:.0%} vs {threat["hp"]:.0%} HP remaining.')
            reply = recommendation.get('adverse_reply', [])
            if reply:
                labels = ' + '.join(self.action_title(advisor, action, len(active['own'])) for action in reply)
                reasons.append('Watch for '+labels+' (adverse simulated reply).')
            detail = '' if model.get('search',{}).get('fallback') else f' · {model.get("search",{}).get("requested_turns",1)}-turn search'
            result['suggestions'].append({'title': title, 'why': ' '.join(reasons), 'adverse_reply': reply,
                'basis': f'{basis} · {len(model["scenarios"])} assumed sets{detail}',
                **({k:recommendation[k] for k in ('search_score','actor_weight')} if policy.get('active') else {}),
                **({'preservation_bonus':save['bonus']} if save else {}),
                **({'rollout_bonus':1.5*recommendation['continuation_value']} if 'continuation_value' in recommendation else {}),
                'score': recommendation['score'], 'actions': actions, 'plan_kind':'joint',
                'score_components':recommendation.get('score_components',{}),
                'first_turn_mean':recommendation.get('mean'), 'first_turn_worst':recommendation.get('worst')})
        if not complete:
            result['warnings'].insert(0, {'level': 'info', 'text': 'Open each active Pokémon’s Fight menu or import its full set. Paired simulation needs confirmed moves for both slots.'})
        elif not own_alive:
            result['warnings'].insert(0, {'level': 'info', 'text': 'The second own slot is unreadable and has not been confirmed fainted. Paired recommendations are withheld.'})
        elif not foe_alive:
            result['warnings'].insert(0, {'level': 'info', 'text': 'The second opposing slot is unreadable. Paired recommendations are withheld until the active field is confirmed.'})
        elif not hp_complete:
            result['warnings'].insert(0, {'level': 'info', 'text': 'Current own HP is unreadable. Damage and speed estimates are conditional; a paired plan needs a clear HUD.'})
        if not result['suggestions'] and not manual:
            self.single_options(advisor, result)
        rank_options(result['suggestions'])
        if assumptions:
            result['warnings'].append({'level': 'info', 'text': 'Damage and speed use assumed spreads and any unrevealed abilities/items. Open Model assumptions to inspect them; import your own full set for better accuracy.'})

    @staticmethod
    def damage_summary(model):
        records = {}
        for scenario in model['scenarios']:
            for row in scenario['damage']:
                key = (row['side'], row['actor'], row['move'], row['target'])
                record = records.setdefault(key, {**row})
                record['min'] = min(record['min'], row['min'])
                record['max'] = max(record['max'], row['max'])
                record['available'] = record.get('available', False) and row.get('available', False)
        return list(records.values())

    @staticmethod
    def speed_summary(model):
        records = {}
        for scenario in model['scenarios']:
            for row in scenario['speeds']:
                key = (row['side'], row['actor'],row.get('conditional_mega'))
                record = records.setdefault(key, {**row, 'min': row['speed'], 'max': row['speed']})
                record['min'], record['max'] = min(record['min'], row['speed']), max(record['max'], row['speed'])
        return list(records.values())

    @staticmethod
    def action_title(advisor, action, foes=2):
        name = advisor.data['species'][action['actor']]['name']
        if action.get('kind')=='switch':
            return name+': switch → '+advisor.data['species'][action['switch_to']]['name']
        move = advisor.data['moves'][action['move']]['name']
        target = advisor.data['species'].get(action.get('target'), {}).get('name')
        if target and action.get('target_side') == 'ally':
            target = 'ally '+target
        spread = (' → both foes' if foes==2 else ' → opposing slot') if action.get('spread') else ''
        return f'{name}: '+('Mega + ' if action.get('mega') else '')+move+(' → '+target if target else spread)

    def reason(self, advisor, result, action):
        if action.get('kind')=='switch':
            return 'Reposition into '+advisor.data['species'][action['switch_to']]['name']+'; incoming damage and entry abilities are simulated. Bench state uses the last confirmed observation.'
        move = advisor.data['moves'][action['move']]
        label = advisor.data['species'][action['actor']]['name']
        if action.get('mega'):
            return f'{label}: Mega changes stats/ability and possibly typing; the paired simulation applies these changes. Requires Mega Evolution still to be available.'
        if move['category'] == 'Status':
            reasons = {'protect': 'blocks most incoming moves this turn. Consecutive uses can fail', 'detect': 'blocks most incoming moves this turn. Consecutive uses can fail',
                'tailwind': 'doubles your side’s Speed for four turns', 'trickroom': 'changes speed order; priority brackets still apply',
                'calmmind': 'raises Sp. Atk and Sp. Def', 'swordsdance': 'raises Attack two stages', 'irondefense': 'raises Defense two stages and strengthens Body Press',
                'roost': 'restores HP; temporary type changes are handled in the simulated turn', 'substitute': 'spends HP to block many status and damage effects',
                'spore': 'threatens sleep; immunity and terrain depend on the assumed set/state', 'sleeppowder': 'threatens sleep with an accuracy risk',
                'willowisp': 'burn weakens most physical attacks', 'thunderwave': 'paralysis cuts Speed and can stop actions',
                'taunt': 'blocks most status moves', 'followme': 'redirects eligible single-target attacks away from its partner',
                'ragepowder': 'redirects eligible attacks; Grass types and powder immunity can bypass it', 'wideguard': 'guards against opposing spread attacks',
                'helpinghand': 'boosts its partner’s attack damage this turn'}
            reason = reasons.get(move['id'], 'support effect is included in the simulated turn')
            if move['id'] in ('protect','detect'):
                ledger=result.get('battle_state',{})
                seen=ledger.get('pokemon',{}).get('own',{}).get(action['actor'],{})
                if seen.get('protect_chain') and seen.get('protected_turn')==ledger.get('turn',0)-1:
                    denominator=3**min(seen['protect_chain'],6)
                    reason+=f'. Following the observed successful guard, this attempt has a 1 in {denominator} chance to succeed'
            if move['id'] in ('protect','detect') and len(result['active']['own'])==1:
                reason += '. This uses the only visible allied action and deals no direct damage'
            return f'{label}: '+reason+'.'
        cells = [row for row in result.get('damage_estimates', []) if action.get('target_side') != 'ally' and row['side'] == 0 and row['actor'] == action['actor'] and
                 row['move'] == action['move'] and (not action.get('target') or row['target'] == action['target'])]
        estimates = ', '.join(f'{advisor.data["species"][row["target"]]["name"]} {100*row["min"]:.0f}–{100*row["max"]:.0f}% HP'+(' per hit' if row.get('per_hit') else '') for row in cells)
        text = f'{label}: '+(estimates+' under modeled assumptions.' if estimates else 'damage and effects compared in the simulated turn.')
        if move['id'] == 'suckerpunch':
            text += ' Fails against non-attacking choices.'
        if move['id'] in ('fakeout', 'firstimpression'):
            text += ' Requires the first turn after entering; entry history may be incomplete.'
        if move.get('target') == 'allAdjacent' and len(result['active']['own']) > 1:
            text += ' Also hits its ally; ally damage is included in paired simulation.'
        return text

    def single_options(self, advisor, result):
        cells = [row for row in result.get('damage_estimates', []) if row['side'] == 0 and row['max'] > 0 and row.get('available')]
        if result['selecting']:
            cells = [row for row in cells if row['actor'] == result['selecting'] and
                     (result['phase'] != 'target_selection' or row['move'] in result['visible_moves'])]
        choices = {}
        for row in cells:
            spread = advisor.data['moves'][row['move']].get('target') in ('allAdjacent','allAdjacentFoes')
            key = (row['actor'],row['move'], None if spread else row['target'])
            choices[key] = choices.get(key,0) + (row['min']+row['max'])/2
        for (actor, move, target), score in sorted(choices.items(), key=lambda entry:-entry[1])[:3]:
            action = {'actor':actor, 'move':move, 'target':target, 'spread':target is None}
            result['suggestions'].append({'title': self.action_title(advisor, action,len(result['active']['opponent'])), 'why': self.reason(advisor, result, action),
                'basis': 'Conditional damage estimate on the visible target', 'actions': [action],
                'score': score, 'plan_kind':'damage_only'})
