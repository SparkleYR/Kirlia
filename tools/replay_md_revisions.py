"""Replay completed local traces. Archived portrait and HP readings stand in for images."""
import argparse
import gzip
import json
from pathlib import Path
from types import SimpleNamespace

from kirlia.md_live import MDAdvisor
from kirlia.server import practice_sheet
from kirlia.simulator.client import SimulatorClient, MD_FORMAT
from kirlia import manual_state

TRACES={'rain': ('172952',[160,280,381,506,625,766]),'snow':('175037',[80,285,376,537,656,754])}


def audit(kind,client,output,deep,selected=None):
    key,positions=TRACES[kind]
    positions=selected or positions
    trace=next(Path('out/live').glob('*'+key+'*/trace.jsonl.gz'))
    advisor=MDAdvisor(Path('out/champions-md.db'),client,Path('out/engine/md/audit-v2/validated/models'))
    team=client.validate(practice_sheet()['paste'])['team']
    advisor.configure(dict(own_team=team))
    advisor.full_own_bar=lambda *_: False
    advisor.icons=SimpleNamespace(preview=lambda *_,**kw:old.get('preview_icons',[]),
        hud=lambda *_:{m['slot']:m['species'] for m in old['active']['opponent'] if m.get('source')=='HUD portrait'})
    advisor.bar_health=lambda image,x:next((m['hp'] for m in old['active']['opponent'] if m.get('hp') is not None and abs(x-m.get('x',0))<.05),None)
    observe,search=advisor._observe,advisor.battle_advice
    advisor._observe=lambda ocr,image,streaming:observe(ocr,True,streaming)
    index=-1
    seen=False
    for line in gzip.open(trace,'rt',encoding='utf8'):
        event=json.loads(line)
        if event['kind']=='event_ocr':
            advisor.observe_manual_events(event['ocr'])
            continue
        if event['kind']!='engine_observation':
            continue
        index+=1
        old=event['observation']
        if old['phase']=='preview' and len(old.get('brought',[]))==4:
            advisor.brought=list(old['brought'])
        advisor.battle_advice=search if index in positions else lambda view:manual_state.pending_slot(advisor,view)
        view=advisor.observe_manual(event['ocr'])
        if view['phase']=='preview' and view.get('suggestions') and not seen and len(view['opponent_team'])==6:
            seen=True
            print('preview',kind,view['suggestions'][0]['title'],view['preview_engine'].get('tactical_validation',{}).get('archetypes'),flush=True)
            (output/(kind+'-preview.json')).write_text(json.dumps(view['preview_engine']),encoding='utf8')
        if old['phase']=='preview' and len(old.get('brought',[]))==4:
            advisor.brought=list(old['brought'])
        if index not in positions:
            continue
        print(kind,index,view['battle_state']['turn'],
            view.get('analysis',{}).get('status'),[s['title'] for s in view.get('suggestions',[])],
            [(m['species'],m['battle']['boosts'],m['battle']['volatiles']) for m in view['active']['opponent'] if m.get('species')],
            view['battle_state']['sides'],view['battle_state']['interactions'],view.get('unknown_slot'),
            view.get('analysis',{}).get('error'),flush=True)
        (output/(kind+'-'+str(index)+'.json')).write_text(json.dumps(view),encoding='utf8')
        if (kind,index) in {('rain',625),('snow',537)}:
            advisor.manual_policy=True
            scenarios,_=advisor.planner.scenarios(advisor,view['active'],view)
            for s in scenarios:
                s['use_actor']=True
            (output/(kind+'-position.json')).write_text(json.dumps(
                {'scenarios':scenarios,'ledger':view['battle_state']}),encoding='utf8')
            advisor.manual_policy=False
            if not deep:
                continue
            opts=['earthpower','flashcannon','protect','hypervoice','haze','heatwave','moonblast'] if kind=='snow' else [
                  'earthpower','flashcannon','protect','grassyglide','woodhammer','highhorsepower','switch']
            result=client.request('live-model',scenarios=scenarios,ledger=view['battle_state'],audit_moves=opts,depth=2)
            advisor.manual_policy=False
            (output/(kind+'-exhaustive.json')).write_text(json.dumps(result),encoding='utf8')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('game',choices=TRACES)
    parser.add_argument('--output',type=Path,default=Path('out/md-revisions'))
    parser.add_argument('--deep',action='store_true')
    parser.add_argument('--position',type=int,action='append')
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    with SimulatorClient(format=MD_FORMAT,timeout=60) as client:
        audit(args.game,client,args.output,args.deep,args.position)
