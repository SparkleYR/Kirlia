"""Held-out, side-swapped policy comparisons on complete M-D games."""
import argparse
import hashlib
import json
import numpy as np
from md_selfplay import WORK,split,initial,batch


def compare(pool,policy,baseline,n,seed,workers,previews=None,stress=False):
    games=batch(pool,seed,n,workers,[policy,baseline],False,stress=stress,previews=previews)
    pairs={}
    turns,decisions,changed,ties=0,0,0,0
    exceptions=[]
    for game in games:
        _,x,y,s,swap=game['job']
        result=pairs.setdefault((x,y,s),{})
        if swap in result:
            raise ValueError('duplicate comparison')
        if game['retries'] or not game['ended'] or game['winner'] not in ('A','B',''):
            exceptions.append({k:game[k] for k in ['job','turns','ended','winner','retries']})
            result[swap]=None
        else:
            result[swap]=int(game['winner']=='A') if game['winner'] else .5
        turns+=game['turns']
        decisions+=game['stats'][0][0]
        changed+=game['stats'][0][1]
    if len(pairs)!=n or any(set(p)!={0,1} for p in pairs.values()):
        raise ValueError('unpaired comparison')
    retained=[r for r in pairs.values() if None not in r.values()]
    ties=sum(v==.5 for r in retained for v in r.values())
    n=len(retained)
    if not n:
        raise ValueError('No valid matchups')
    results=np.array([sum(r.values()) for r in retained])
    # Resample the paired trials, preserving both sides of each matchup.
    rng=np.random.default_rng(seed)
    means=np.concatenate([rng.choice(results,(250,n)).mean(axis=1)/2 for _ in range(40)])
    preview_stats={}
    if previews:
        for size,label in [(4,'changed_four'),(2,'changed_leads')]:
            preview_stats[label]=sum(set(g['order'][0][:size])!=set(g['prior'][0][:size]) for g in games)
    return dict(**preview_stats,seed=seed,pairs=n,games=n*2,attempted=len(games),excluded=exceptions,wins=int(sum(results)-ties*.5),ties=ties,paired_interval=np.quantile(means,[.025,.975]).tolist(),
                sweeps=int(sum(results==2)),splits=int(sum(results==1)),losses_both=int(sum(results==0)),
                decisions=decisions,non_heuristic=changed,turns=turns,trap_reselections=sum(g['disclosedTraps'] for g in games))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('round',type=int)
    parser.add_argument('--pairs',type=int,default=1024)
    parser.add_argument('--seed',type=int,default=825011)
    parser.add_argument('--workers',type=int,default=5)
    args=parser.parse_args()
    pools=split()
    path=WORK/f'round-{args.round-1:02}'
    actor=(path/'actor.json').read_bytes()
    policy=json.loads(actor)
    results=dict(actor_sha256=hashlib.sha256(actor).hexdigest(),round=args.round)
    for name,base in [('original',None),('untrained',initial())]:
        results[name]=compare(pools['holdout'],policy,base,args.pairs,args.seed,args.workers)
        print(name,results[name],flush=True)
    (path/'matches.json').write_text(json.dumps(results,indent=2),encoding='utf8')
