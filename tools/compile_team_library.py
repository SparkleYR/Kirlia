"""Package only the leakage-purged training teams for inventory-constrained proposals."""
from collections import Counter,defaultdict
import hashlib,json,math
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.simulator import FORMAT

def main():
    corpus=json.loads((ROOT/'out/tournaments/corpus.json').read_text(encoding='utf-8'))
    model=json.loads((ROOT/'src/python/kirlia/resources/tournament-model.json').read_text(encoding='utf-8'))
    testing=[event for event in corpus if event['id'] in model['test_event_ids']]
    players={row['player_group'] for event in testing for row in event['teams']}
    hashes={row['team_hash'] for event in testing for row in event['teams']}
    library={};pair_counts=Counter();pair_events=defaultdict(set);species_counts=Counter();total=0
    events=[]
    for event in corpus:
        if event['id'] not in model['train_event_ids']:continue
        rows=[row for row in event['teams'] if row['player_group'] not in players and row['team_hash'] not in hashes]
        if not rows:continue
        events.append({k:v for k,v in event.items() if k not in ('teams',)})
        for row in rows:
            total+=1;members=sorted(mon['species'] for mon in row['team']);species_counts.update(members)
            for i,a in enumerate(members):
                for b in members[i+1:]:pair_counts[a+'|'+b]+=1;pair_events[a+'|'+b].add(event['id'])
            record=library.setdefault(row['team_hash'],{'team':row['team'],'events':[],'submissions':0})
            record['submissions']+=1
            if event['id'] not in record['events']:record['events'].append(event['id'])
    assert total==model['train_teams'],'Training-library split differs from the evaluated model'
    result={'schema_version':1,'format':FORMAT,'created_at':model['created_at'],'training_events':len(events),'training_teams':total,
        'species_counts':dict(species_counts),'pairs':{key:{'teams':n,'events':sorted(pair_events[key])} for key,n in pair_counts.items()},
        'teams':list(library.values()),'events':events,
        'limits':['Co-occurrence measures team submission association, not pair win rate or preferred leads.',
            'Community tournament sheets, player/team purged chronological training partition only; no action labels.']}
    path=ROOT/'src/python/kirlia/resources/team-library.json';path.write_text(json.dumps(result,separators=(',',':')),encoding='utf-8')
    print(json.dumps({'events':len(events),'submissions':total,'unique_teams':len(library),'pairs':len(pair_counts),'bytes':path.stat().st_size}))

if __name__=='__main__':main()
