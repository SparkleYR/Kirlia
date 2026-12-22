"""Offline-only plan generator. Input is own registered six + visible opposing species.
Rank all 90 unordered-lead/unordered-reserve plans by coordinated matchup
utility over plausible public signature pairs, with explicit backline coverage.
No opponent evaluation sheet or battle state is accepted.
"""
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


def select_plan(a, field, own, visible):
    ownp={s['species']:resolved(a,s,s['species']) for s in own}
    enemy={m:[resolved(a,r,m,max_offense=True) for r in select_signatures(field.candidates(m,{},visible))]
           for m in visible}
    if any(not p for p in enemy.values()):
        return {'unsupported':True,'missing_signatures':[m for m,p in enemy.items() if not p]}
    def attacks(src,dst):
        vals=[]
        for m in src['moves']:
            info=a.data['moves'].get(m,{})
            if info.get('category') not in ('Physical','Special'):continue
            # Static damage proxy only; priority versus anti-priority and speed
            # control below are not treated as guaranteed execution.
            val=min(1.5,damage_ratio(a,src,dst,m))
            if info.get('priority',0)>0 and dst.get('ability') in {'armortail','dazzling','queenlymajesty'}:val=0
            vals.append(val)
        return max(vals,default=0)
    cache={}
    for m,p in ownp.items():
        for e,profiles in enemy.items():
            for i,q in enumerate(profiles):
                cache[m,e,i]=(attacks(p,q),attacks(q,p),p['stats']['spe']>q['stats']['spe'])
    def pair_value(lead,reserves,e,f):
        utilities=[]
        for i in range(len(enemy[e])):
            for j in range(len(enemy[f])):
                cells={m:[cache[m,e,i],cache[m,f,j]] for m in (*lead,*reserves)}
                # Worst coordinated incoming concentration versus each lead;
                # outgoing pressure is assigned to different targets or
                # combined (capped at one HP) so double targeting cannot
                # receive two fictitious KOs.
                x,y=lead
                def opportunity(m,k):
                    attack,_,faster=cells[m][k]
                    incoming=sum(v[1] for v in cells[m])
                    survival=1 if faster else max(.15,1-min(.85,incoming*.43))
                    return attack*survival
                hit=max(sum(min(1,opportunity(m,k)) for m,k in zip(lead,assignment))
                        if assignment[0]!=assignment[1] else min(1,sum(opportunity(m,k) for m,k in zip(lead,assignment)))
                        for assignment in ((0,0),(0,1),(1,0),(1,1)))
                danger=max(min(1.3,sum(v[1] for v in cells[m])) for m in lead)
                # A switch-in is useful only if the reserve both absorbs a
                # targeted pressure pattern and threatens the attackers later.
                pivot=mean(max(max(0,sum(v[1] for v in cells[m])-sum(v[1] for v in cells[r]))
                               *min(1,max(v[0] for v in cells[r])) for r in reserves) for m in lead)
                end=mean(max(min(1,cells[m][k][0])*(1-.4*min(1,cells[m][k][1])) for m in reserves)
                         for k in (0,1))
                # Explicit speed support only paired with a beneficiary, not
                # arbitrary utility for picking a support move.
                speed_support=0
                for m,n in ((x,y),(y,x)):
                    if 'tailwind' in ownp[m]['moves'] and any(not z[2] and z[0]>.4 for z in cells[n]):
                        speed_support=max(speed_support,.12*(1-min(.9,sum(v[1] for v in cells[m])*.35)))
                utilities.append(hit-.65*danger+.5*pivot+.45*end+speed_support)
        return min(utilities)*.65+mean(utilities)*.35
    plans=[]
    for lead in combinations(ownp,2):
        for reserves in combinations([m for m in ownp if m not in lead],2):
            scores=[pair_value(lead,reserves,e,f) for e,f in combinations(visible,2)]
            # Explicit entire opposing six coverage as a reserve/endgame
            # safety feature. Every alternate lead remains in scenario grid.
            coverage=mean(min(max(cache[m,e,i][0] for m in (*lead,*reserves))
                              for i in range(len(enemy[e]))) for e in visible)
            plans.append((.55*min(scores)+.45*mean(scores)+.28*coverage,lead,reserves))
    if len(plans)!=90:raise ValueError('Expected 90 complete distinct plans')
    score,lead,reserves=max(plans,key=lambda q:q[0])
    return {'command':list(lead+reserves),'plans':len(plans),'score':score,
            'enemy_signatures':sum(map(len,enemy.values()))}


PUBLIC_FIXTURE=ROOT/'tests/fixtures/competitive/md-tournament-preview-public-v1.json'
PUBLIC_HASH='424d4e5d56548101edab1d7510969667479e51675635e6aae6a95f3c5996ce6f'


def visible_roster(roster):
    raw=PUBLIC_FIXTURE.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=PUBLIC_HASH:raise ValueError('Changed canned public fixture')
    rows=json.loads(raw)['rosters']
    if roster not in rows:raise ValueError('Unsupported canned roster')
    return [identifier(m) for m in rows[roster]]


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--database',type=Path,required=True)
    p.add_argument('--arm',choices=['baseline','coherent'],required=True)
    p.add_argument('--roster',required=True)
    p.add_argument('--warm',action='store_true')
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
        if args.arm=='coherent':

            a=t.a
            a.reset();a.configure({'own_team':own},persist_team=False)
            sets=[dict(species=m,**{k:a.known['own'][m].get(k) for k in ('item','ability','nature','evs','moves')}) for m in a.own_team]
            result=select_plan(a,t.field,sets,visible)
        else:result=stock
        if args.warm:
            if args.arm=='coherent':print(json.dumps({'stage':'coherent',**result}),flush=True)
        else:print(json.dumps(result))


if __name__=='__main__':main()
