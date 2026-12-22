"""Learn a joint bring-four and lead-pair policy from terminal self-play results."""
import argparse
import base64
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
from md_selfplay import split, batch, OUT, ROOT
from train_md_actor import update
from evaluate_md_actor import compare

ACTOR=ROOT/'src/python/kirlia/resources/md-actor.json'
BASE=ACTOR.with_name('md-preview.json')
WORK=OUT/'preview-v1-rerun'


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def initial():
    return json.loads(subprocess.check_output(['node','tools/md_preview.cjs'],cwd=ROOT))


def experience(games,policy):
    k=policy['k']
    rows=np.empty((len(games)*2,4+k*len(policy['features'])),dtype=np.float32)
    i=0
    for g in games:
        if not g['ended'] or g['retries'] or g['winner'] not in ('A','B'):
            continue
        if len(g['traces'])!=2:
            raise ValueError('missing preview')
        for seat,(choice,logp,data) in enumerate(g['traces']):
            rows[i,:4]=(choice,k,logp,1 if g['winner']=='AB'[seat] else -1)
            rows[i,4:]=np.frombuffer(base64.b64decode(data,validate=True),dtype='<f4')
            i+=1
    if not i or not np.isfinite(rows[:i]).all():
        raise ValueError('bad preview samples')
    return rows[:i]


def train(pool,actor,args,bulky=None):
    policy=initial()
    shared=ROOT/'src/python/kirlia/simulator'
    obj=dict(actor=sha(ACTOR),preview=sha(shared/'md_preview.cjs'),runner=sha(ROOT/'tools/md_battles.cjs'),
             actions=sha(shared/'md_actions.cjs'),encoder=sha(shared/'md_policy.cjs'),
             pool=hashlib.sha256(json.dumps(pool,sort_keys=True).encode()).hexdigest(),
             optimizer=sha(ROOT/'tools/train_md_actor.py'),seed=args.seed,count=args.count,workers=args.workers)
    if bulky:
        base=json.loads(BASE.read_bytes())
        if base['actor_sha256']!=obj['actor'] or base['features']!=policy['features']:
            raise ValueError('Incompatible preview warm start')
        policy.update(weights=base['weights'],prior_rounds=base['round'])
        obj.update(base=sha(BASE),bulky=hashlib.sha256(json.dumps(bulky,sort_keys=True).encode()).hexdigest())
    WORK.mkdir(parents=True,exist_ok=True)
    provenance=WORK/'config.json'
    if provenance.exists() and json.loads(provenance.read_bytes())!=obj:
        raise ValueError('Incompatible preview run, choose a new directory')
    provenance.write_text(json.dumps(obj,indent=2))
    adam=dict(initial=np.array(policy['weights']),step=0,m=0.,s=0.)
    report=[]
    for j in range(args.rounds):
        path=WORK/f'round-{j+1:02}'
        path.mkdir(exist_ok=True)
        target=path/'checkpoint.json'
        if target.exists():
            checkpoint=json.loads(target.read_bytes())
            policy=checkpoint['policy']
            adam.update(m=np.array(checkpoint['m']),s=np.array(checkpoint['s']),step=checkpoint['step'])
            report.append(checkpoint['report'])
            continue
        seed=args.seed+j
        alternate=bool(bulky and j%4 in (1,2))
        games=batch(bulky if alternate else pool,seed,args.count,args.workers,[actor,actor],True,stress=j%2==1,previews=[policy,policy])
        rows=experience(games,policy)
        policy,info=update(policy,rows,adam,j+policy.get('prior_rounds',0))
        info['alternate_sp']=alternate
        policy.update(round=j+1,actor_sha256=obj['actor'])
        info.update(seed=seed,stress=j%2==1,games=len(rows)//2,decisions=len(rows),dropped=len(games)-len(rows)//2,
                    turns=sum(g['turns'] for g in games),mean_logp=float(rows[:,2].mean()))
        report.append(info)
        (path/'preview.json').write_text(json.dumps(policy,indent=2))
        pending=path/'checkpoint.tmp'
        pending.write_text(json.dumps(dict(policy=policy,step=adam['step'],m=adam['m'].tolist(),s=adam['s'].tolist(),report=info)))
        pending.replace(target)
        (WORK/'training.json').write_text(json.dumps(dict(config=obj,rounds=report),indent=2))
        print(j+1,info['device'],info['games'],'games',info['steps'],'steps, KL',round(info['kl'],5),'sample logp',round(info['mean_logp'],3),flush=True)


def evaluate(pool,actor,args,bulky=None):
    path=WORK/f'round-{args.rounds:02}'
    candidate=path/'preview.json'
    policy=json.loads(candidate.read_bytes())
    if policy['actor_sha256']!=sha(ACTOR):
        raise ValueError('Move policy changed')
    report=dict(preview_sha256=sha(candidate),actor_sha256=sha(ACTOR))
    controls=[('legacy',None,False),('initial',initial(),False),('defensive',None,True)]
    if bulky:
        original=json.loads(BASE.read_bytes())
        controls=[('prior',original,False),('prior_defensive',original,True)]
        report['base_sha256']=sha(BASE)
    for name,other,stress in controls:
        result=compare(bulky if stress and bulky else pool,actor,actor,args.pairs,args.eval_seed+int(stress),args.workers,[policy,other],stress)
        report[name]=result
        print(name,result,flush=True)
    (path/'matches.json').write_text(json.dumps(report,indent=2))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--rounds',type=int,default=16)
    parser.add_argument('--workers',type=int,default=6)
    parser.add_argument('--count',type=int,default=1024)
    parser.add_argument('--seed',type=int,default=290310)
    parser.add_argument('--eval-seed',type=int,default=312011)
    parser.add_argument('--pairs',type=int,default=1536)
    parser.add_argument('--eval-only',action='store_true')
    parser.add_argument('--refine',action='store_true',help='Continue installed preview on alternating SP assumptions')
    parser.add_argument('--work',type=Path,default=WORK)
    args=parser.parse_args()
    WORK=args.work
    pools=split()
    other=split(True) if args.refine else {}
    actor=json.loads(ACTOR.read_bytes())
    if not args.eval_only:
        train(pools['train'],actor,args,other.get('train'))
    if args.pairs:
        evaluate(pools['holdout'],actor,args,other.get('holdout'))
