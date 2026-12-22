"""Clipped policy-gradient self-play for offline M-D joint move selection."""
import argparse
import hashlib
from pathlib import Path
import json
import numpy as np
from md_selfplay import WORK, initial, record, split
from field_overlap import gpu_kernel


SOURCE=b"""
__kernel void policy_grad(__global const float *samples, __global const float *w,
                          __global float *out) {
    size_t i=get_global_id(0);
    __global const float *p=samples+i*(4+D*K);
    __global float *row=out+i*(D+2);
    int action=(int)p[0], n=(int)p[1];
    float old=p[2], adv=p[3];
    p+=4;
    float logits[K];
    float best=-1e20f;
    for(int j=0;j<n;j++) {
        float v=0;
        for(int d=0;d<D;d++) v+=p[j*D+d]*w[d];
        best=max(best,v);
        logits[j]=v;
    }
    float z=0;
    float raw=logits[action]-best;
    for(int j=0;j<n;j++) {logits[j]=exp(logits[j]-best); z+=logits[j];}
    float delta=raw-log(z)-old;
    float ratio=exp(delta);
    float scale=(adv>=0 ? ratio>1.2f : ratio<.8f) ? 0.f : adv*ratio;
    for(int d=0;d<D;d++) {
        float mean=0;
        for(int j=0;j<n;j++) mean+=logits[j]*p[j*D+d];
        row[d]=scale*(p[action*D+d]-mean/z);
    }
    row[D]=ratio-1.f-delta;
    row[D+1]=fabs(ratio-1.f)>.2f;
}
"""


def reference(rows,weights,k):
    x=rows[:,4:].reshape(len(rows),k,-1).astype(np.float64)
    a=rows[:,0].astype(int)
    raw=x@weights
    raw[np.arange(k)[None,:]>=rows[:,1,None]]=-np.inf
    logits=raw-raw.max(axis=1,keepdims=True)
    p=np.exp(logits)
    p/=p.sum(axis=1,keepdims=True)
    idx=(np.arange(len(a)),a)
    delta=np.log(p[idx])-rows[:,2]
    ratio=np.exp(delta)
    adv=rows[:,3]
    scale=adv*ratio
    scale[((adv>=0)&(ratio>1.2))|((adv<0)&(ratio<.8))]=0
    return (x[idx]-np.einsum('ij,ijk->ik',p,x))*scale[:,None],delta


def update(policy,rows,adam,round_id):
    k=policy['k']
    weights=np.array(policy['weights'],np.float32)
    d=len(weights)
    if (rows.dtype!=np.float32 or not rows.flags.c_contiguous or rows.shape[1]!=4+k*d or
            not np.all((rows[:,1]<=k)&(rows[:,1]>=2)&(rows[:,0]>=0)&(rows[:,0]<rows[:,1]))):
        raise ValueError('invalid rollout')
    _,delta=reference(rows,weights,k)
    if np.max(np.abs(delta))>2e-4:
        raise ValueError('off-policy trace or changed action features')
    output=np.zeros((len(rows),d+2),dtype=np.float32)
    kernel=f'#define D {d}\n#define K {k}\n'.encode()+SOURCE
    info=dict(max_gradient_error=0.,steps=0,kl=0.,clip_fraction=0.)
    origin=weights.copy()
    with gpu_kernel(kernel,b'policy_grad',(rows,weights,output)) as (device,run):
        info['device']=device
        for j in range(9):
            run((len(rows),),j>0)
            if not np.isfinite(output).all():
                raise ValueError('unstable policy')
            mean=output.mean(axis=0,dtype=np.float64)
            if j==0 or j==3:
                expected,_=reference(rows[:256],weights,k)
                err=float(np.max(np.abs(expected-output[:len(expected),:d])))
                info['max_gradient_error']=max(err,info['max_gradient_error'])
                if err>0.0002:
                    raise ValueError(f'OpenCL policy gradient mismatch {err}')
            info.update(kl=float(mean[d]),clip_fraction=float(mean[d+1]))
            if j==8 or mean[d]>.024:
                break
            g=mean[:d]-.0007*(weights-adam['initial'])
            adam['step']+=1
            t=adam['step']
            adam['m']=.8*adam['m']+.2*g
            adam['s']=.99*adam['s']+.01*g*g
            step=adam['m']/(1-.8**t)/(np.sqrt(adam['s']/(1-.99**t))+1e-6)
            weights[:]+=step*(.046/(1+.06*round_id))
            info['steps']+=1
    info['change']=float(np.linalg.norm(weights-origin))
    if not info['change'] or info['kl']>.20:
        raise ValueError('invalid update')
    return policy | {'weights':weights.tolist()},info


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--rounds',type=int,default=12)
    ap.add_argument('--workers',type=int,default=5)
    ap.add_argument('--work',type=Path,default=WORK)
    ap.add_argument('--seed',type=int,default=182000)
    ap.add_argument('--games',type=int,default=1024)
    ap.add_argument('--preview',type=Path,help='Train both actors behind a fixed preview policy, alternating ordinary and defensive sets')
    ap.add_argument('--warm-start',type=argparse.FileType('r'))
    args=ap.parse_args()
    pools=split()
    preview=json.loads(args.preview.read_bytes()) if args.preview else None
    defensive=split(True) if preview else None
    work=args.work
    work.mkdir(parents=True,exist_ok=True)
    descriptor=dict(seed=args.seed,games=args.games,workers=args.workers,
                    preview=hashlib.sha256(args.preview.read_bytes()).hexdigest() if args.preview else None,
                    actions=hashlib.sha256((Path(__file__).resolve().parents[1]/'src/python/kirlia/simulator/md_actions.cjs').read_bytes()).hexdigest())
    config=work/'actor-config.json'
    if config.exists() and json.loads(config.read_bytes())!=descriptor or preview and not config.exists() and (work/'round-00').exists():
        raise ValueError('Incompatible training directory')
    config.write_text(json.dumps(descriptor,indent=2))
    policy=initial()
    if args.warm_start:
        source=json.load(args.warm_start)
        if any(source[k]!=policy[k] for k in ('features','format','k')):
            raise ValueError('incompatible warm start')
        policy.update(weights=source['weights'],prior_rounds=source['round']+source.get('prior_rounds',0))
    (work/'initial.json').write_text(json.dumps(policy))
    adam=dict(initial=np.array(policy['weights']),step=0,m=0.,s=0.)
    report=[]
    for j in range(args.rounds):
        path=work/f'round-{j:02}'
        path.mkdir(exist_ok=True)
        seed=args.seed+j
        meta=path/'rollout.json'
        if meta.exists() and (path/'actions.npy').exists():
            info=json.loads(meta.read_bytes())
            if info['start']!=policy['weights'] or info['seed']!=seed or info['requested']!=args.games:
                raise ValueError('cached rollouts have a different policy')
        else:
            stress=bool(preview and j%2)
            info=record(path,(defensive if stress else pools)['train'],policy,seed,args.games,args.workers,preview,stress)
            info['defensive']=stress
        rows=np.load(path/'actions.npy')
        policy,metrics=update(policy,rows,adam,j)
        policy['round']=j+1
        (path/'actor.json').write_text(json.dumps(policy,indent=2))
        print(j+1,metrics['device'],'steps',metrics['steps'],'KL',round(metrics['kl'],5),'change',round(metrics['change'],3),flush=True)
        report.append({k:v for k,v in info.items() if k!='start'}|metrics)
        (work/'training.json').write_text(json.dumps(report,indent=2))


if __name__=='__main__':
    main()
