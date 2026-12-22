"""Reproducible complete-field planning latency, with no phone connection."""
import json
from pathlib import Path
import sys
import time
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.advisor import LiveAdvisor
from kirlia.live_planner import LivePlanner
from kirlia.simulator import SimulatorClient

def main():
    advisor=LiveAdvisor(ROOT/'out/champions.db')
    advisor.configure({'own_team':[
        {'species':'Corviknight','moves':['Body Press','Iron Head','Iron Defense','Roost'],'ability':'Pressure','item':'Leftovers'},
        {'species':'Primarina','moves':['Hyper Voice','Moonblast','Calm Mind','Protect'],'ability':'Liquid Voice','item':'Wise Glasses'}],
        'opponent_team':['Venusaur','Gyarados']})
    active={side:[{'species':mon,'hp':.8,'x':x} for mon,x in mons] for side,mons in (
        ('own',[('corviknight',.1),('primarina',.3)]),('opponent',[('venusaur',.65),('gyarados',.82)]))}
    advisor.ledger.update_active(active)
    client=SimulatorClient(timeout=15);planner=LivePlanner(client,advisor.meta)
    try:
        view={'phase':'move_selection','active':active,'selecting':'corviknight','visible_moves':[],
            'warnings':[],'suggestions':[],'opponent_options':[]}
        start=time.perf_counter();planner.analyze(advisor,view);elapsed=time.perf_counter()-start
        report={'seconds':elapsed,'analysis':view['analysis']['status'],'scenarios':view['analysis'].get('scenario_count'),
            'search':view['analysis'].get('search'),'coverage':view['analysis'].get('coverage'),
            'suggestions':[row['title'] for row in view['suggestions']],
            'limits':'One synthetic position; runtime and behavioral smoke check, not strategic strength or phone latency.'}
        (ROOT/'out/planner-benchmark.json').write_text(json.dumps(report,indent=2),encoding='utf-8');print(json.dumps(report,indent=2))
        if report['analysis']!='ready' or elapsed>=15:raise SystemExit('Planner failed its service time budget')
    finally:planner.close()

if __name__=='__main__':main()
