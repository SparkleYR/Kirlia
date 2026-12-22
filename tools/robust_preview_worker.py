"""Canned offline-only worker for the sealed robust preview campaign."""
from itertools import combinations
from statistics import mean
import argparse, hashlib
import json
from pathlib import Path
from time import perf_counter
from preview_stress_trial import (PreviewStressTrial, select_signatures, resolved,
                                  damage_ratio, ROOT)
from kirlia.advisor import identifier
from kirlia.simulator.client import SimulatorClient, MD_FORMAT


from tournament_preview_coherent import select_plan
from robust_preview_score import select_robust

PUBLIC_FIXTURE=ROOT/'tests/fixtures/competitive/md-robust-preview-public-v1.json'
PUBLIC_HASH='a0c616ff7a3f80cc681fd851d34850df20d979c4d959ac3f8dcb111142b406c1'


def visible_roster(roster):
    raw=PUBLIC_FIXTURE.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=PUBLIC_HASH:raise ValueError('Changed canned public fixture')
    rows=json.loads(raw)['rosters']
    if roster not in rows:raise ValueError('Unsupported canned roster')
    return [identifier(m) for m in rows[roster]]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--database',type=Path,required=True)
    p.add_argument('--arm',choices=['baseline','coherent','robust'],required=True)
    p.add_argument('--roster',required=True)
    p.add_argument('--warm',action='store_true',required=True)
    args=p.parse_args()
    import sys
    visible=visible_roster(args.roster)
    with SimulatorClient(format=MD_FORMAT,timeout=5) as client:
        t=PreviewStressTrial(client,args.database,ROOT/'tests/fixtures/engine/sources.json')
        own=client.validate(json.loads((ROOT/'src/python/kirlia/resources/md-practice.json').read_text())['paste'])['team']
        if args.warm:
            print('READY',flush=True)
            if sys.stdin.readline()!='GO\n':raise ValueError('Only GO is accepted in warmed canned worker')
        if args.warm or args.arm=='baseline':
            stock=t.evaluate(own,visible,'baseline')
            if args.warm:print(json.dumps({'stage':'stock',**stock}),flush=True)
        if args.arm in ('coherent','robust'):

            a=t.a
            a.reset();a.configure({'own_team':own},persist_team=False)
            sets=[dict(species=m,**{k:a.known['own'][m].get(k) for k in ('item','ability','nature','evs','moves')}) for m in a.own_team]
            result=(select_plan if args.arm=='coherent' else select_robust)(a,t.field,sets,visible)
        else:result=stock
        if args.warm:
            if args.arm in ('coherent','robust'):print(json.dumps({'stage':args.arm,**result}),flush=True)
        else:print(json.dumps(result))


if __name__=='__main__':main()
