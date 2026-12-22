"""Strict report of frozen-preview, balanced-order evaluation, no new selection."""
import argparse
import itertools
import json
from pathlib import Path
from statistics import mean

ROSTERS={'arena7b':['1345','1345'],'fight114b':['1245','1625'],'arena8b':['2514','1623']}
ORDERS=['1234','3456','5612']
SEEDS=[64711,64723]
ARMS=['baseline','coherent']
SHA='f2f6d48915a26e3f803c27f93c019c93993e63bd4fdac399412befe7ec55854b'


def report(data):
    if data['panel_sha256']!=SHA or data['frozen_orders']!=ROSTERS or data['opposing_orders']!=ORDERS or data['seeds']!=SEEDS:raise ValueError('Changed sealed protocol')
    expected=set(itertools.product(ROSTERS,ORDERS,SEEDS,[1,2],ARMS))
    rows={}
    for row in data['rows']:
        k=tuple(row[x] for x in ('id','order','seed','seat','arm'))
        if k not in expected or k in rows or row['score'] not in (0,.5,1) or row['pick']!=ROSTERS[k[0]][ARMS.index(k[4])]:raise ValueError('Invalid, duplicate or reselected cell')
        rows[k]=row['score']
    if set(rows)!=expected:raise ValueError('Incomplete schedule')
    by_cell={}
    for roster,order in itertools.product(ROSTERS,ORDERS):
        by_cell[roster,order]={arm:sum(rows[roster,order,seed,seat,arm] for seed in SEEDS for seat in (1,2)) for arm in ARMS}
    per_roster={r:{arm:sum(by_cell[r,o][arm] for o in ORDERS) for arm in ARMS} for r in ROSTERS}
    per_order={o:{arm:sum(by_cell[r,o][arm] for r in ROSTERS) for arm in ARMS} for o in ORDERS}
    deltas=[(v['coherent']-v['baseline'])/12 for v in per_roster.values()]
    return {'games':len(rows),'by_roster_and_order':[dict(roster=r,order=o,**v) for (r,o),v in by_cell.items()],
            'roster_scores':per_roster,'order_scores':per_order,'total':{arm:sum(v[arm] for v in per_roster.values()) for arm in ARMS},
            'roster_deltas':deltas,'mean_paired_score_difference':mean(deltas),
            'scope':'Three reused roster clusters, three artificial unweighted bring orders per roster; not 72 independent trials.'}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('result',type=Path);a=p.parse_args()
    print(json.dumps(report(json.loads(a.result.read_text())),indent=2))
