"""Verified event boundaries, patch-aware team-set learning and correlated priors."""
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import random
import re

from .advisor import identifier


def compatibility(details, rules):
    name=details.get('name','').lower()
    if details.get('game')!='VGC' or details.get('isPublic') is not True:
        return 'excluded_nonpublic_or_wrong_game',0
    if details.get('bannedCards') or details.get('specialRules') or re.search(r'\b(monotype|draft|random|spooky|uu|under\s*\d+|off.meta)\b',name):
        return 'custom_rules_review_required',0
    if details.get('format')!=rules['current_regulation']:
        return 'legacy_regulation_transfer_only',0
    date=datetime.fromisoformat(details['date'].replace('Z','+00:00'))
    if date < datetime.fromisoformat(rules['regulation_start']):return 'inconsistent_regulation_date',0
    if date.date().isoformat()<rules['current_patch_date']:
        return 'prior_patch_revalidated_sets_only',.35
    return 'current_regulation_date_inferred_patch',1.


def clean_team(raw,catalog):
    if not isinstance(raw,list) or len(raw)!=6:raise ValueError('need_six_submitted_sets')
    result=[]
    for entry in raw:
        mon=identifier(entry.get('id') or entry.get('name',''))
        if mon not in catalog['species'] or not catalog['species'][mon]['format_legal']:
            raise ValueError('unavailable_species')
        row=catalog['species'][mon]
        moves=[identifier(move) for move in entry.get('attacks',entry.get('moves',[]))]
        if len(set(moves))!=4 or any(move not in row['learnset'] or move not in catalog['moves'] for move in moves):
            raise ValueError('incomplete_or_illegal_current_moves')
        item=identifier(entry.get('item') or '') or None
        ability=identifier(entry.get('ability') or '') or None
        if item and item not in catalog['items']:raise ValueError('unavailable_current_item')
        mega={}
        if ability and ability not in {identifier(value) for value in row['abilities'].values()}:
            forms=[form for form in catalog['species'].values() if form.get('isMega') and
                identifier(form.get('baseSpecies',''))==identifier(row.get('baseSpecies',row['name'])) and
                identifier(form.get('requiredItem',''))==item and ability in {identifier(a) for a in form['abilities'].values()}]
            if len(forms)!=1:raise ValueError('unavailable_ability')
            mega={'mega_form':forms[0]['id'],'mega_ability':ability}
            base_abilities={identifier(value) for value in row['abilities'].values()}
            ability=next(iter(base_abilities)) if len(base_abilities)==1 else None
        nature=identifier(entry.get('nature') or '')
        result.append({'species':mon,'moves':sorted(moves),'item':item,'ability':ability,
                       'nature':catalog['natures'].get(nature,{}).get('name'),**mega})
    if len({row['species'] for row in result})!=6:raise ValueError('duplicate_species')
    items=[row['item'] for row in result if row['item']]
    if len(set(items))!=len(items):raise ValueError('duplicate_held_items')
    return sorted(result,key=lambda row:row['species'])


def build_corpus(root,catalog,rules):
    root=Path(root);events=[];excluded=Counter();invalid=Counter()
    for directory in sorted((root/'raw').glob('*')):
        try:
            details=json.loads((directory/'details.json').read_text(encoding='utf-8'))
            standings=json.loads((directory/'standings.json').read_text(encoding='utf-8'))
            pairings=json.loads((directory/'pairings.json').read_text(encoding='utf-8'))
        except (OSError,ValueError):continue
        classification,weight=compatibility(details,rules)
        if not weight:excluded[classification]+=1;continue
        # Exclude provisional standings. A scheduled date alone proves no finish.
        if not any(row.get('placing') is not None for row in standings):
            excluded['no_final_placing']+=1;continue
        if any(row.get('player2') and row.get('winner') is None for row in pairings):
            excluded['unresolved_pairings']+=1;continue
        teams=[]
        for row in standings:
            if not row.get('decklist'):
                invalid['missing_team_sheet']+=1;continue
            try:team=clean_team(row['decklist'],catalog)
            except (ValueError,TypeError,KeyError) as error:invalid[str(error)]+=1;continue
            teams.append({'team':team,'team_hash':hashlib.sha256(json.dumps(team,sort_keys=True).encode()).hexdigest(),
                          'player_group':hashlib.sha256(('limitless:'+str(row.get('player',''))).encode()).hexdigest()})
        if not teams:excluded['no_valid_full_team_sheets']+=1;continue
        sources=[]
        for endpoint in ('details','standings','pairings'):
            sources.append({'url':f'https://play.limitlesstcg.com/api/tournaments/{details["id"]}/{endpoint}',
                'sha256':hashlib.sha256((directory/(endpoint+'.json')).read_bytes()).hexdigest()})
        events.append({'id':details['id'],'name':details['name'],'date':details['date'],'players':details.get('players',len(standings)),
            'organizer':details.get('organizer',{}).get('id'),'platform':details.get('platform'),
            'classification':classification,'patch_weight':weight,'teams':teams,'sources':sources,
            'matches':sum(bool(row.get('player2')) for row in pairings)})
    return sorted(events,key=lambda row:(row['date'],row['id'])),dict(excluded),dict(invalid)


def fit(events):
    counts=defaultdict(lambda:{'weight':0.,'raw_sets':0,'moves':Counter(),'items':Counter(),'abilities':Counter(),'sets':{}})
    for event in events:
        weight=event['patch_weight']*min(20,math.sqrt(event['players']))/len(event['teams'])
        for team in event['teams']:
            for mon in team['team']:
                row=counts[mon['species']];row['weight']+=weight;row['raw_sets']+=1
                for move in mon['moves']:row['moves'][move]+=weight
                if mon['item']:row['items'][mon['item']]+=weight
                if mon['ability']:row['abilities'][mon['ability']]+=weight
                key=json.dumps(mon,sort_keys=True)
                record=row['sets'].setdefault(key,{**mon,'weight':0.,'events':set(),'teammates':Counter()})
                record['weight']+=weight;record['events'].add(event['id'])
                record['teammates'].update({other['species']:weight for other in team['team'] if other['species']!=mon['species']})
    profiles={}
    for species,row in counts.items():
        profiles[species]={'weight':row['weight'],'raw_sets':row['raw_sets']}
        for kind in ('moves','items','abilities'):
            denominator=row['weight'] if kind=='moves' else sum(row[kind].values())
            profiles[species][kind]={key:value/denominator for key,value in row[kind].items()} if denominator else {}
        profiles[species]['sets']=[{**record,'events':sorted(record['events']),'teammates':dict(record['teammates'])}
            for record in sorted(row['sets'].values(),key=lambda row:-row['weight'])[:24]]
    return profiles


def predict(profile,prior,kind,pool):
    weight=profile.get('weight',0)
    return {key:(weight*profile.get(kind,{}).get(key,0)+8*prior.get(kind,{}).get(key,.001))/(weight+8) for key in pool}


def train(events,catalog,meta):
    split=max(1,int(len(events)*.8));training=events[:split];testing=events[split:]
    test_players={row['player_group'] for event in testing for row in event['teams']}
    test_teams={row['team_hash'] for event in testing for row in event['teams']}
    purged=0;filtered=[]
    for event in training:
        teams=[row for row in event['teams'] if row['player_group'] not in test_players and row['team_hash'] not in test_teams]
        purged+=len(event['teams'])-len(teams)
        if teams:filtered.append({**event,'teams':teams})
    training=filtered;profiles=fit(training);records=[];test_sets=0
    for event in testing:
        values={'model_recall4':0.,'baseline_recall4':0.,'model_nll':0.,'baseline_nll':0.,'n':0}
        for team in event['teams']:
            for mon in team['team']:
                species=mon['species'];pool=catalog['species'][species]['learnset'];prior=meta.profile(species)
                predicted=predict(profiles.get(species,{}),prior,'moves',pool)
                baseline={move:prior.get('moves',{}).get(move,.001) for move in pool}
                for label,probabilities in (('model',predicted),('baseline',baseline)):
                    ranked=sorted(probabilities,key=probabilities.get,reverse=True)[:4]
                    values[label+'_recall4']+=len(set(ranked)&set(mon['moves']))/4
                    values[label+'_nll']+=sum(-math.log(max(.00001,probabilities.get(move,0))) for move in mon['moves'])/4
                values['n']+=1;test_sets+=1
        if values['n']:
            records.append({key:value/values['n'] for key,value in values.items() if key!='n'})
    metrics={key:sum(record[key] for record in records)/len(records) for key in records[0]} if records else {}
    rng=random.Random(20261029);bootstrap=[]
    for _ in range(1000 if records else 0):
        sample=[rng.choice(records) for _ in records]
        bootstrap.append(sum(row['baseline_nll']-row['model_nll'] for row in sample)/len(sample))
    bootstrap.sort();interval=[bootstrap[25],bootstrap[974]] if bootstrap else [None,None]
    eligible=bool(len(training)>=10 and len(testing)>=3 and test_sets>=200 and interval[0] is not None and interval[0]>0 and
        metrics['model_recall4']>=metrics['baseline_recall4'])
    return {'schema_version':1,'format':'gen9championsvgc2026regmc','created_at':datetime.now(timezone.utc).isoformat(),
        'target':'submitted four-move set inclusion, not next-action prediction','deployed':eligible,
        'train_events':len(training),'test_events':len(testing),'train_teams':sum(len(event['teams']) for event in training),
        'test_teams':sum(len(event['teams']) for event in testing),'test_pokemon_sets':test_sets,
        'purged_overlapping_players_or_teams':purged,'metrics':metrics,'nll_improvement_event_bootstrap_ci95':interval,
        'split':'Chronological event split; remove training teams and players present in any test event.',
        'gate':'10 train events, 3 test events, 200 test Pokemon sets; event-cluster NLL improvement interval positive; Recall@4 no regression.',
        'profiles':profiles,'train_event_ids':[event['id'] for event in training],'test_event_ids':[event['id'] for event in testing],
        'limits':['Submitted team sheets do not reveal the four brought, selected actions, targets or switches.',
            'No exact stat points learned when absent from sheets. Patch version is date-inferred.',
            'Players/identical teams are separated; organizers and similar cores can overlap.',
            'Current-regulation prior-patch team sets are downweighted; older regulation actions are never relabeled current.']}


class TournamentSets:
    def __init__(self,path=None):
        self.model={}
        try:
            data=json.loads(Path(path or Path(__file__).with_name('resources')/'tournament-model.json').read_text(encoding='utf-8'))
            age=(datetime.now(timezone.utc)-datetime.fromisoformat(data['created_at'])).total_seconds()
            if data.get('deployed') and data.get('format')=='gen9championsvgc2026regmc' and 0<=age<30*86400:self.model=data
        except (OSError,ValueError,KeyError,TypeError):pass

    def metadata(self):
        return {key:value for key,value in self.model.items() if key!='profiles'}

    def candidates(self,species,revealed,visible_team,form=None):
        pool=self.model.get('profiles',{}).get(species,{}).get('sets',[])
        if form:
            pool=[{**row,'ability':row.get('mega_ability')} for row in pool if row.get('mega_form')==form]
        compatible=[row for row in pool if set(revealed.get('moves',[]))<=set(row['moves']) and
            (not revealed.get('item') or revealed['item']==row.get('item')) and
            (not revealed.get('ability') or revealed['ability']==row.get('ability'))]
        def score(row):
            mates=row.get('teammates',{});overlap=sum(mates.get(mon,0) for mon in visible_team if mon!=species)
            return row['weight']+overlap/5
        return sorted(compatible,key=score,reverse=True)
