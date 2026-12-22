"""Compare the existing OFFLINE experimental static screen to sealed native controls.
No model changes. A hypothetical item is not an observation or a posterior.
"""
from pathlib import Path
import json
from kirlia.advisor import LiveAdvisor
from tools.bench_risk_worlds import speed

ROOT=Path(__file__).resolve().parents[1]

def check():
    a=LiveAdvisor(ROOT/'out/champions-md.db')
    scarf=dict(species='garchomp',ability='roughskin',item='choicescarf',nature='Adamant',evs={'atk':32,'spe':32,'hp':2})
    field_cases={
        'ordinary':{},
        'known_item_lost':{'pokemon':{'opponent':{'garchomp':{'item_active':False}}}},
        'magic_room':{'field':{'magicroom':{'id':'magicroom','remaining':[2,2]}}},
        'uncertain_tailwind':{'sides':{'opponent':{'tailwind':{'remaining':[0,1]}}}},
        'quick_feet':{'pokemon':{'opponent':{'garchomp':{'status':'par'}}}},
    }
    return {k:speed(a,{**scarf,**({'ability':'quickfeet'} if k=='quick_feet' else {})},'opponent',v) for k,v in field_cases.items()}

if __name__=='__main__': print(json.dumps(check(),indent=2))
