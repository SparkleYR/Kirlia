"""Inspect verified player setup and generate local proposals without applying them."""
import json
from pathlib import Path
from urllib.request import Request,urlopen
ROOT=Path(__file__).resolve().parents[1]
def get(path,payload=None):
    request=Request('http://127.0.0.1:8765'+path,data=json.dumps(payload).encode() if payload is not None else None,
        headers={'Content-Type':'application/json'})
    with urlopen(request,timeout=20) as response:return json.load(response)
profile=get('/api/player');state=get('/api/live');view=state.get('observation',{})
report={'status':state.get('status'),'phase':view.get('phase'),'scan':view.get('inventory_scan'),'ocr':state.get('ocr',{}).get('text','')[:2000],
    'active_team':profile.get('active_team'),'collection_entries':len(profile.get('collection',{})),
    'unique_species':len(profile.get('available_species',[])),'storage_total':profile.get('storage_total'),
    'items':profile.get('items'),'shop':profile.get('shop'),'vp':profile.get('vp'),
    'knowledge':[{'species':row['species'],'missing':row['missing']} for row in profile.get('knowledge',[])]}
print(json.dumps(report,indent=2),flush=True)
plans=get('/api/team-builder',{'budget_vp':profile.get('vp') or 0})
(ROOT/'out/player-proposals.json').write_text(json.dumps(plans,indent=2),encoding='utf-8')
print(json.dumps({'builder_status':plans['status'],'teams':[[row['species'] for row in plan['team']] for plan in plans['plans']]}))
