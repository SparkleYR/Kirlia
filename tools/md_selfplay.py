"""Collect on-policy public games and paired held-out matches for Kirlia."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import random
import subprocess
from pathlib import Path
import numpy as np
from md_games import ROOT, MD, OUT, public_pool
from kirlia.engine.trajectories import parse, probability, RESOURCE

WORK=OUT/'actor-v2'
PIN='362d3972f02ecc7a1cf69de7d4415e37754202df'


def split(bulky=False):
    rev=subprocess.check_output(['git','rev-parse','HEAD'],cwd=MD/'upstream',text=True).strip()
    if rev!=PIN:
        raise ValueError('unsupported simulator')
    subprocess.run(['git','diff','--quiet','HEAD','--','sim','data','lib','config/formats.ts'],cwd=MD/'upstream',check=True)
    events=public_pool(bulky)
    # Avoid training a move policy against the exact winning sixes used for box scoring.
    excluded=set()
    for entries in sorted(events.values(),key=lambda e:-e[0]['size']):
        if entries[0]['place']==1:
            excluded.add(entries[0]['roster'])
        if len(excluded)>=40:
            break
    holdout={t['roster'] for e in events.values() for t in e if t['date']>='2026-12-14'}
    pools={'train':{},'holdout':{}}
    for event,e in events.items():
        for t in e:
            group='holdout' if t['date']>='2026-12-14' else 'train'
            if group=='train' and t['roster'] in (holdout|excluded):
                continue
            pools[group].setdefault(event,[]).append(t)
    return pools


def initial():
    return json.loads(subprocess.check_output(['node','tools/md_policy.cjs'],cwd=ROOT))


def batch(pool,seed,n,workers,policies,training,stress=False,previews=None,move_training=False):
    rng=random.Random(seed)
    teams={}
    jobs=[]
    events=sorted(pool)
    for _ in range(n):
        while True:
            a,b=rng.sample(events,2)
            first,second=rng.choice(pool[a]),rng.choice(pool[b])
            if first['roster']!=second['roster']:
                break
        keys=[]
        for t in [first,second]:
            key=hashlib.sha256(t['paste'].encode()).hexdigest()[:16]
            teams[key]=t
            keys.append(key)
        game_seed=rng.randrange(1,2**31)
        for swap in ([rng.randrange(2)] if training else [0,1]):
            jobs.append(['self' if training else 'match',*keys,game_seed,swap])
    config=dict(policies=policies,sample=training,train=training,brief=not training)
    if move_training:
        if not training or not previews:
            raise ValueError('Move refinement requires frozen previews and sampled actions')
        config.update(previews=previews,previewTrain=False)
    elif previews:
        config.update(previews=previews,previewTrain=training,sample=False,train=False,brief=True)
    def worker(i):
        pieces=jobs[i::workers]
        needed={k for j in pieces for k in j[1:3]}
        obj=dict(teams={k:v for k,v in teams.items() if k in needed},jobs=pieces,config=config,stress=stress)
        data=subprocess.check_output(['node','tools/md_battles.cjs'],cwd=ROOT,input=json.dumps(obj).encode())
        results=[json.loads(x) for x in data.splitlines()]
        if [r['job'] for r in results]!=pieces:
            raise ValueError('incomplete worker')
        return results
    with ThreadPoolExecutor(max_workers=workers) as executor:
        return [r for block in executor.map(worker,range(workers)) for r in block]


def experience(games,policy):
    # TD(lambda), no terminal truncation. The frozen public evaluator is a
    # variance-reducing state baseline, never an input to either player's action.
    value=json.loads(RESOURCE.read_bytes())
    samples=[]
    dropped=0
    for r in games:
        if not r['ended'] or r['winner'] not in ('A','B') or r['retries']:
            dropped+=1
            continue
        target=int(r['winner']=='A')
        v=[.5]*(r['turns']+1)+[target]
        try:
            label,boards=parse(r['log'])
            assert target==label
            for turn,values,_ in boards:
                v[turn]=probability(value['weights'],values)
        except ValueError:
            # Pure terminal return is valid for boards the evaluator cannot parse.
            v=None
        advantages={}
        adv=0.
        for t in reversed(range(1,r['turns']+1)):
            adv=(v[t+1]-v[t]+.83*adv) if v else target-.5
            advantages[t]=adv
        for seat,(_,_,trace) in enumerate(r['stats']):
            for turn,choice,count,logp,block in trace:
                advantage=advantages[turn]*(1-2*seat)
                features=np.frombuffer(base64.b64decode(block),dtype='<f4')
                samples.append((choice,count,logp,advantage,features))
    if not samples:
        raise ValueError('no valid decisions')
    arr=np.empty((len(samples),4+len(policy['features'])*policy['k']),dtype=np.float32)
    for i,row in enumerate(samples):
        arr[i,:4]=row[:4]
        arr[i,4:]=row[4]
    arr[:,3]=(arr[:,3]-arr[:,3].mean())/max(.01,arr[:,3].std())
    if not np.isfinite(arr).all():
        raise ValueError('nonfinite trace')
    return arr,dropped


def record(path,pool,policy,seed,count,workers,preview=None,stress=False):
    games=batch(pool,seed,count,workers,[policy,policy],True,stress=stress,
                previews=[preview,preview] if preview else None,move_training=bool(preview))
    data,dropped=experience(games,policy)
    np.save(path/'actions.npy',data)
    info=dict(seed=seed,requested=count,games=count-dropped,decisions=len(data),dropped=dropped,
              turns=sum(r['turns'] for r in games),start=policy['weights'])
    (path/'rollout.json').write_text(json.dumps(info))
    print('self-play',seed,count-dropped,'games',len(data),'decisions',flush=True)
    return info


if __name__=='__main__':
    folder=WORK/'round-00'
    folder.mkdir(parents=True,exist_ok=True)
    pools=split()
    p=initial()
    (WORK/'initial.json').write_text(json.dumps(p))
    print({k:sum(map(len,g.values())) for k,g in pools.items()},flush=True)
    record(folder,pools['train'],p,182000,1024,5)
