"""Offline public-data audit of a reported preview blind spot; no private trace."""
from itertools import combinations
from pathlib import Path
from types import SimpleNamespace
import json
from kirlia.advisor import LiveAdvisor
from kirlia.engine.catalog import load_catalog
from kirlia.md_live import MDAdvisor, MDField
from kirlia.preview_validation import attack_profile, validate_preview
from kirlia.simulator.client import SimulatorClient

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'tests/fixtures/engine/sources.json'
FOE=['regidrago','camerupt','torkoal','farigiraf','excadrill','tyranitar']

def audit():
    c=load_catalog(json.loads(SOURCE.read_text())['rules'],SOURCE)
    sheet=json.loads((ROOT/'src/python/kirlia/resources/md-practice.json').read_text())
    with SimulatorClient(format='gen9championsvgc2026regmd') as client:
        a=MDAdvisor.__new__(MDAdvisor)
        LiveAdvisor.__init__(a,ROOT/'out/champions-md.db')
        f=MDField(c)
        a.planner=SimpleNamespace(client=client,tournaments=f)
        six=client.validate(sheet['paste'])['team']
        a.configure(dict(own_team=six))
        sets=[dict(species=m,**{k:a.known['own'][m].get(k) for k in ('item','ability','nature','evs','moves')}) for m in a.own_team]
        plan=client.request('policy-preview',own=sets,foe=FOE,include_all=True)
        # Reuse exact untouched stock validator, once for each plan, to retain complete risk results.
        all_plans=plan.get('all_plans',plan['alternatives'])
        results=[]
        for p in all_plans:
            one=validate_preview(a,FOE,{**plan,'recommended':p,'alternatives':[p],'all_plans':[p]})['recommended']
            results.append({k:one[k] for k in ('lead','reserve','policy_score','preview_risk','preview_reasons','expected_score')})
        results.sort(key=lambda r:-r['expected_score'])
        candidates=f.candidates('regidrago',{},FOE)
        topmoves={m for x in candidates[:5] for m in x['moves']}
        drago=attack_profile(a.data,f,'regidrago',{'Dragon'},topmoves,set())
        chosen=[r for r in results if set(r['lead'])=={'salamence','rillaboom'} and 'primarina' in r['reserve']]
        # No hidden build estimates are assigned probability. The key type calculation is exact.
        assert drago['Dragon']==1
        assert a.effectiveness('Dragon',a.data['species']['salamence'])==2
        assert a.effectiveness('Dragon',a.data['species']['rillaboom'])==1
        assert a.effectiveness('Dragon',a.data['species']['primarina'])==0
        print(json.dumps(dict(catalog=c.checksum,
             public_drago_move_frequency=f.frequency('regidrago','dragonenergy'),
             public_drago_set_count=f.counts['regidrago'],top_drago_moves=sorted(topmoves),
             dragon_profile=drago,stock_top=results[:5],reported_lead_with_fairy_reserve=chosen,
             one_best_per_lead=[next(x for x in results if set(x['lead'])==set(lead)) for lead in combinations(a.own_team,2)]),indent=2))
if __name__=='__main__': audit()
