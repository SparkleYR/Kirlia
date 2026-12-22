"""Fit a public-board value estimator to final results from M-D simulated games."""
import argparse
from collections import Counter
import gzip
import json
import numpy as np

from field_overlap import gpu_kernel
from md_games import OUT
from kirlia.engine.trajectories import parse, FEATURES

# One device thread computes gradients for a 32-position tile. All input
# positions stay on the device. Adam reduces the returned gradients on host.
SOURCE=b"""
__kernel void grad(__global const float *data, __global const float *weights, __global float *out) {
    int j=get_global_id(0);
    float g[D]={0};
    for (int i=j*32;i<min(N,j*32+32);i++) {
        __global const float *row=data+i*(D+2);
        float z=0;
        for(int k=0;k<D;k++) z+=row[k]*weights[k];
        float err=(1.f/(1.f+exp(-z))-row[D])*row[D+1];
        for(int k=0;k<D;k++) g[k]+=err*row[k];
    }
    for(int k=0;k<D;k++) out[j*D+k]=g[k];
}
"""


def load(directory):
    meta=json.loads((directory/'manifest.json').read_bytes())
    args=meta['config']
    if args['mode']!='public':
        raise ValueError('Training requires the public partition')
    groups={'train':[], 'holdout':[], 'replay':[]}
    skipped=Counter()
    numbers=Counter()
    rosters={k:set() for k in groups}
    def add(group,r):
        try:
            target,frames=parse(r['log'])
        except ValueError as exc:
            skipped[group+' '+str(exc)]+=1
            return
        for t,values,_ in frames:
            groups[group].append([*values,target,1/len(frames)])
        numbers[group]+=1
    for i in range(args['workers']):
        with gzip.open(directory/f'games-{i}.jsonl.gz') as stream:
            for raw in stream:
                r=json.loads(raw)
                group,x,y,_,_=r['job']
                for key in (x,y):
                    team=meta['teams'][key]
                    if (team['date']>='2026-12-14') != (group=='holdout'):
                        raise ValueError('event split violated')
                    rosters[group].add(team['roster'])
                if r['ended'] and r['winner'] in ('A','B'):
                    add(group,r)
                else:
                    skipped[group+' no result']+=1
    if rosters['train'] & rosters['holdout']:
        raise ValueError('roster leakage')
    logs=[]
    for p in sorted((OUT/'replays').glob('*.json')):
        r=json.loads(p.read_bytes())
        if r['formatid'] not in ('gen9championsvgc2026regmd','gen9championsvgc2026regmdbo3'):
            continue
        logs.append(r['id'])
        add('replay',r)
    return {k:np.asarray(v,dtype=np.float32) for k,v in groups.items() if v},numbers,skipped,logs


def fit(rows,dim,gpu):
    a=np.ascontiguousarray(np.column_stack((rows[:,:dim],rows[:,-2:])),dtype=np.float32)
    x,y,w=a[:,:dim],a[:,dim],a[:,dim+1]
    weight=np.zeros(dim,dtype=np.float32)
    partial=np.zeros(((len(a)+31)//32,dim),dtype=np.float32)
    total=w.sum()
    def reference():
        z=np.clip(x@weight,-45,45)
        return x.T@((1/(1+np.exp(-z))-y)*w)/total
    def optimize(run=None):
        avg=sq=0
        errors=[]
        for i in range(1,241):
            if run:
                run((len(partial),),True)
                g=partial.sum(axis=0,dtype=np.float64)/total
                if i in (1,100,240):
                    errors.append(float(np.max(np.abs(g-reference()))))
                    if errors[-1]>1e-5:
                        raise ValueError('GPU gradient differs from reference')
            else:
                g=reference()
            g=g+.001*weight
            avg=.9*avg+.1*g
            sq=.999*sq+.001*g*g
            weight[:]-=.04*(avg/(1-.9**i))/(np.sqrt(sq/(1-.999**i))+1e-7)
        return errors
    if gpu:
        code=f'#define D {dim}\n#define N {len(a)}\n'.encode()+SOURCE
        with gpu_kernel(code,b'grad',(a,weight,partial)) as (device,run):
            errors=optimize(run)
    else:
        device='CPU'
        errors=optimize()
    return weight,device,errors


def evaluate(rows,weight):
    values=rows[:,:len(weight)]@weight
    labels=rows[:,-2]
    def avg(x):
        return round(float(np.average(x,weights=rows[:,-1])),6)
    p=1/(1+np.exp(-np.clip(values,-45,45)))
    return dict(positions=len(rows),log_loss=avg(np.logaddexp(0,values)-labels*values),
                brier=avg((p-labels)**2),accuracy=avg(np.where(values==0,.5,(values>0)==labels)))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run')
    parser.add_argument('--gpu',action='store_true')
    args=parser.parse_args()
    directory=OUT/args.run
    samples,numbers,skipped,logs=load(directory)
    report=dict(games=numbers,excluded=skipped,replay_ids=logs)
    for method,dim in [('material',2),('value',len(FEATURES))]:
        weights,device,errors=fit(samples['train'],dim,args.gpu)
        report[method]={k:evaluate(v,weights) for k,v in samples.items()}
        report[method]['gradient_errors']=errors
    report['device']=device
    model=dict(format='gen9championsvgc2026regmd',features=FEATURES,weights=weights.tolist(),
               source='simulation only',training_games=numbers['train'],run=args.run)
    (directory/'value.json').write_text(json.dumps(model,indent=2),encoding='utf8')
    (directory/'evaluation.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    print(json.dumps({k:v for k,v in report.items() if k!='replay_ids'},indent=2))


if __name__=='__main__':
    main()
