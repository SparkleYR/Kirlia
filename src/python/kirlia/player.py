"""Local player knowledge: verified sets, collection access and observed shop stock."""
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import time
import unicodedata

STATIC_FIELDS=('moves','item','ability','nature','evs')

def key(value):
    return re.sub('[^a-z0-9]','',unicodedata.normalize('NFKD',str(value)).encode('ascii','ignore').decode().lower())

def now():return datetime.now(timezone.utc).isoformat()

def role_hints(record,catalog):
    moves=set(record.get('moves',[]));hints=[]
    if {'irondefense','bodypress'}<=moves:hints.append('Defense setup with Iron Defense + Body Press')
    if 'calmmind' in moves:hints.append('Calm Mind special setup')
    if 'swordsdance' in moves:hints.append('Swords Dance physical setup')
    if moves&{'tailwind','trickroom','icywind','electroweb','nuzzle','thunderwave'}:hints.append('Speed control')
    if moves&{'uturn','voltswitch','partingshot','flipturn'}:hints.append('Pivoting')
    if moves&{'fakeout','followme','ragepowder','wideguard','helpinghand'}:hints.append('Partner support')
    if moves&{'bulletpunch','extremespeed','suckerpunch','aquajet','firstimpression'}:hints.append('Priority pressure')
    for category,label in (('Special','Special coverage'),('Physical','Physical pressure')):
        if sum(catalog['moves'].get(move,{}).get('category')==category for move in moves)>=3:hints.append(label)
    return hints


class PlayerProfile:
    def __init__(self,path=None):
        self.path=Path(path) if path else None
        self.data={'schema_version':1,'active_team':'default','teams':{},'collection':{},'items':{},'shop':{},'vp':None,'review':[],
            'scan_inventory':False,'target_team':None}
        if self.path:
            try:
                loaded=json.loads(self.path.read_text(encoding='utf-8'))
                if loaded.get('schema_version')==1:self.data.update(loaded)
            except (OSError,ValueError):pass
        uncertain=[item for item,row in self.data['items'].items() if row.get('source')=='observed items rows; repeated']
        if uncertain:
            audit=self.data.setdefault('retracted_observations',[])
            for item in uncertain:audit.append({'kind':'item','id':item,'observation':self.data['items'].pop(item),
                'reason':'Legacy page detector could confuse shop listings with ownership','at':now()})
            self.save()

    def save(self):
        if self.path:
            self.path.parent.mkdir(parents=True,exist_ok=True)
            temporary=self.path.with_suffix('.tmp');temporary.write_text(json.dumps(self.data,indent=2),encoding='utf-8')
            for attempt in range(5):
                try:temporary.replace(self.path);break
                except PermissionError:
                    if attempt==4:raise
                    time.sleep(.02*(attempt+1))

    def team(self):
        return self.data['teams'].setdefault(self.data['active_team'],{'roster':[],'sets':{}})

    def select_team(self,team_id):
        team_id=key(team_id)
        if not team_id or len(team_id)>40:raise ValueError('Supply a short team name or slot')
        changed=team_id!=self.data['active_team'];self.data['active_team']=team_id;self.team()
        if changed:self.save()
        return changed

    def roster(self,members):
        members=list(dict.fromkeys(members))
        if self.team()['roster']!=members:self.team()['roster']=members;self.save()

    def remember(self,species,values,source):
        fields={field:deepcopy(values[field]) for field in STATIC_FIELDS if field in values}
        if not fields:return
        record=self.team()['sets'].setdefault(species,{'species':species,'evidence':{}})
        changed=False
        for field,value in fields.items():
            old=record['evidence'].get(field,{})
            if record.get(field)!=value or not old.get('verified') or old.get('source')!=source:
                record[field]=value;record['evidence'][field]={'verified':True,'source':source,'at':now()};changed=True
        if changed:
            record['source']='verified local team'
            record['revision']=hashlib.sha256(json.dumps({k:record.get(k) for k in STATIC_FIELDS},sort_keys=True).encode()).hexdigest()[:12]
            self.save()

    def restore(self,catalog):
        records={}
        for mon,record in self.team()['sets'].items():
            if mon not in catalog['species']:continue
            clean={'species':mon,'moves':[],'item':None,'ability':None,'source':'saved verified team','evidence':{}}
            for field in STATIC_FIELDS:
                if not record.get('evidence',{}).get(field,{}).get('verified'):continue
                value=record.get(field)
                if field=='moves' and (not isinstance(value,list) or len(value)>4 or any(move not in catalog['species'][mon]['learnset'] or move not in catalog['moves'] for move in value)):continue
                if field in ('item','ability') and value and value not in catalog['items' if field=='item' else 'abilities']:continue
                if field=='ability' and value and value not in {key(a) for a in catalog['species'][mon]['abilities'].values()}:continue
                if field=='nature' and key(value) not in catalog['natures']:continue
                if field=='evs' and (not isinstance(value,dict) or any(k not in ('hp','atk','def','spa','spd','spe') or type(v)!=int or not 0<=v<=32 for k,v in value.items()) or sum(value.values())>66):continue
                clean[field]=deepcopy(value);clean['evidence'][field]=deepcopy(record['evidence'][field])
            records[mon]=clean
        roster=[mon for mon in self.team()['roster'] if mon in catalog['species']]
        return roster,{mon:records[mon] for mon in roster if mon in records}

    def inventory(self,payload,catalog,source='user supplied inventory'):
        updated=deepcopy(self.data);stamp=now()
        if 'planned_pokemon' in payload:
            entries=payload['planned_pokemon']
            if not isinstance(entries,list) or len(entries)>100:raise ValueError('Supply a list of planned acquisitions')
            for entry in entries:
                entry={'species':entry} if isinstance(entry,str) else entry
                mon=key(entry.get('species',''))
                if mon not in catalog['species'] or not catalog['species'][mon]['format_legal'] or catalog['species'][mon].get('isMega'):raise ValueError('Choose an available base Pokémon for a planned acquisition')
                reason=entry.get('reason','')
                if not isinstance(reason,str) or len(reason)>500:raise ValueError('Use a short acquisition note')
                updated.setdefault('planned_pokemon',{})[mon]={'species':mon,'reason':reason,'source':source,'at':stamp}
        if 'remove_pokemon' in payload:
            entries=payload['remove_pokemon']
            if not isinstance(entries,list) or len(entries)>1000:raise ValueError('Supply Pokémon names to remove from the available box')
            removed={key(mon) for mon in entries}
            if any(mon not in catalog['species'] for mon in removed):raise ValueError('Unrecognized Pokémon name')
            updated['collection']={instance:row for instance,row in updated['collection'].items() if row['species'] not in removed}
            updated.setdefault('collection_changes',[]).append({'removed_species':sorted(removed),'source':source,'at':stamp})
        if 'pokemon' in payload:
            if not isinstance(payload['pokemon'],list) or len(payload['pokemon'])>1000:raise ValueError('Supply a list of available Pokémon')
            for index,entry in enumerate(payload['pokemon']):
                entry={'species':entry} if isinstance(entry,str) else entry
                mon=key(entry.get('species',''))
                if mon not in catalog['species'] or not catalog['species'][mon]['format_legal'] or catalog['species'][mon].get('isMega'):raise ValueError('Supply an available base Pokémon; Mega forms depend on its held stone: '+mon)
                instance=str(entry.get('instance_id') or 'manual:'+mon)
                if len(instance)>100:raise ValueError('Instance label too long')
                access=entry.get('access','available')
                if access not in ('available','permanent','trial','seen_on_team'):raise ValueError('Use available, permanent, trial or seen_on_team access')
                updated['collection'][instance]={'species':mon,'access':access,'source':source,'at':stamp}
                if access in ('available','permanent'):updated.get('planned_pokemon',{}).pop(mon,None)
        for field in ('items','shop'):
            if field not in payload:continue
            entries=payload[field]
            if not isinstance(entries,list) or len(entries)>500:raise ValueError('Supply an item list')
            for entry in entries:
                entry={'item':entry} if isinstance(entry,str) else entry
                item=key(entry.get('item',''))
                if item not in catalog['items']:raise ValueError('Unknown or unavailable Champions item: '+item)
                record={'source':source,'at':stamp}
                if field=='items':
                    count=entry.get('count',1)
                    if type(count)!=int or not 0<=count<=999:raise ValueError('Item quantity must be 0–999')
                    record['count']=count
                    if entry.get('at_least'):record['at_least']=True
                else:
                    price=entry.get('price_vp')
                    if type(price)!=int or not 0<=price<=1_000_000:raise ValueError('Shop entries need a verified VP price')
                    record['price_vp']=price
                updated[field][item]=record
        if 'vp' in payload:
            if type(payload['vp'])!=int or not 0<=payload['vp']<=100_000_000:raise ValueError('VP must be a nonnegative integer')
            updated['vp']=payload['vp'];updated['vp_source']={'source':source,'at':stamp}
        if 'collection_complete' in payload:updated['collection_complete']=payload['collection_complete'] is True
        self.data=updated;self.save()
        return self.summary(catalog)

    def summary(self,catalog):
        data=deepcopy(self.data)
        data['available_species']=sorted({row['species'] for row in data['collection'].values()})
        data['knowledge']=[]
        for mon in self.team()['roster']:
            record=self.team()['sets'].get(mon,{});missing=[field for field in STATIC_FIELDS if not record.get('evidence',{}).get(field,{}).get('verified')]
            if len(record.get('moves',[]))<4 and 'moves' not in missing:missing.insert(0,'complete moves')
            data['knowledge'].append({'species':mon,'name':catalog['species'][mon]['name'],'record':deepcopy(record),'missing':missing,
                'role_hints':role_hints(record,catalog)})
        return data
