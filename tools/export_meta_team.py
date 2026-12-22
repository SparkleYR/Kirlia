"""Validate and export the public current-regulation target, without account input."""
import json
from pathlib import Path
from kirlia.advisor import LiveAdvisor
from kirlia.team_builder import TeamBuilder
from kirlia.simulator import SimulatorClient

root=Path(__file__).resolve().parents[1]
advisor=LiveAdvisor(root/'out/champions.db')
plan=TeamBuilder(advisor.data,advisor.meta).public_plan()['plans'][0]
with SimulatorClient() as client:
    result=client.validate(plan['export_text'])
if not result['valid']:raise SystemExit('; '.join(result['problems']))
(root/'examples/champions-mc-sun-balance.txt').write_text(plan['export_text'],encoding='utf-8')
print(json.dumps({'valid':True,'format':plan['format'],'evidence':{k:v for k,v in plan['evidence'].items() if k!='events'},
    'shop_subtotal_vp':plan['public_shop_subtotal_vp']}))
