"""Public-only masked teacher distribution distillation; no actor weights or outcome data."""
import argparse,collections,json,math,time
from pathlib import Path
import numpy as np
SCHEMA='kirlia-public-distill-1'
MARGINS=[.5,1.,1.5,2.]
RIDGE=.08
def softmax(z):
    e=np.exp(z-np.max(z));return e/e.sum()
def usable(r):
    return bool(r.get('mask') and r.get('weight',0)>0 and len(r['mask'])>=2)
def validate(d):
    if d['schema']!=SCHEMA or not d['names'] or len(set(d['names']))!=len(d['names']):raise ValueError('bad schema')
    groups={};ids=set();D=len(d['names'])
    for r in d['records']:
        g=r['group'];s=r['split']
        if s not in ('train','calibrate','evaluate') or g in groups and groups[g]!=s or r['id'] in ids:raise ValueError('mixed splits or duplicate record')
        groups[g]=s;ids.add(r['id'])
        if r.get('unsupported'):continue
        x=np.asarray(r['x']);a=r['inc'];c=r['commands'];mask=r['mask']
        if x.shape!=(len(c),D) or not np.isfinite(x).all() or a<0 or a>=len(c) or len(set(c))!=len(c) or len(set(r['keys']))!=len(c) or len(set(mask))!=len(mask) or len(mask)!=len(r['targets']) or len(mask)!=len(r['strong']):raise ValueError('invalid menu/mask')
        if mask:
            if a not in mask or min(mask)<0 or max(mask)>=len(c) or abs(sum(r['targets'])-1)>1e-10 or r['strong'][mask.index(a)]!=0 or any(z==0 for k,z in zip(mask,r['strong']) if k!=a):raise ValueError('invalid teacher target')
def fit(data):
    board=[r for r in data if usable(r)];by=collections.Counter(r['group'] for r in board);ww=np.array([r['weight']/by[r['group']] for r in board]);ww/=ww.sum()
    xs=[];ts=[]
    for r in board:
        v=np.asarray(r['x']);t=np.asarray(r['targets']);x=v[r['mask']]-v[r['inc']]
        xs.append(x);ts.append(t)
    scale=np.maximum(.15,np.sqrt(sum(w*np.mean(x*x,axis=0) for x,w in zip(xs,ww))))
    xs=[x/scale for x in xs];dim=len(scale);beta=np.zeros(dim);l2=RIDGE
    def objective(v):
        s=.5*l2*(v@v)
        for x,t,w in zip(xs,ts,ww):
            z=x@v;u=np.max(z);s+=w*(u+np.log(np.exp(z-u).sum())-t@z)
        return s
    for _ in range(80):
        grad=l2*beta;h=l2*np.eye(dim)
        for x,t,w in zip(xs,ts,ww):
            p=softmax(x@beta);grad+=w*x.T@(p-t);h+=w*x.T@(np.diag(p)-np.outer(p,p))@x
        delta=np.linalg.solve(h,grad);factor=1.
        while factor>1e-7 and objective(beta-factor*delta)>objective(beta)+1e-12:factor*=.5
        beta-=factor*delta
        if np.max(np.abs(delta*factor))<1e-8:break
    return beta/scale
def coverage(allrows):
    u=[r for r in allrows if usable(r)];pos=[r for r in u if 1 in r['strong']]
    return dict(rows=len(allrows),groups=len(set(r['group'] for r in allrows)),unsupported=sum(bool(r.get('unsupported')) for r in allrows),
                comparable=len(u),comparable_groups=len(set(r['group'] for r in u)),positive_rows=len(pos),positive_groups=len(set(r['group'] for r in pos)),
                supported_action_rows=sum(len(r['mask']) for r in u),all_legal_rows=sum(len(r.get('commands',[])) for r in allrows),
                teacher_preferred=sum(bool(r.get('teacher_preferred')) for r in allrows),
                abstentions=dict(collections.Counter(r.get('teacher_abstain') or 'teacher-preferred' for r in allrows)))
def score_rows(rows,w,margin):
    results=[]
    for r in rows:
        if r.get('unsupported'):results.append(dict(id=r['id'],group=r['group'],supported=False,revised=False,reason='encoder unsupported'));continue
        x=np.asarray(r['x']);z=x@w;inc=r['inc'];pick=int(np.argmax(z));gain=z[pick]-z[inc]
        ms=r.get('mask',[]);evidence={k:s for k,s in zip(ms,r.get('strong',[]))}
        revise=pick!=inc and gain>=margin-1e-12
        verdict='anchor retained' if not revise else ('positive' if evidence.get(pick)==1 else 'negative' if evidence.get(pick)==-1 else 'unknown')
        if usable(r):
            p=softmax(z[ms]);target=np.asarray(r['targets']);celoss=float(-target@np.log(np.maximum(p,1e-12)))
            # Comparable distribution ranking only; full legal proposal above is separate.
            top=r['mask'][int(np.argmax(z[ms]))]
            mask_top_is_positive=evidence[top]==1;label_top=r['mask'][int(np.argmax(target))];match=top==label_top
        else:celoss=None;mask_top_is_positive=None;match=None
        results.append(dict(id=r['id'],group=r['group'],supported=True,revised=bool(revise),gain=float(gain),verdict=verdict,choice=r['commands'][pick] if revise else r['commands'][inc],teacher_preferred=r.get('teacher_preferred'),mask_loss=celoss,masked_top_agrees=match,masked_top_positive=mask_top_is_positive))
    rev=[r for r in results if r['revised']];count=collections.Counter(r.get('verdict') for r in rev);matches=[r['masked_top_agrees'] for r in results if r.get('masked_top_agrees') is not None]
    posgroups=len(set(r['group'] for r in rev if r.get('verdict')=='positive'))
    return dict(rows=len(rows),margin=margin,overrides=len(rev),confirmed_positive=count['positive'],confirmed_negative=count['negative'],unknown=count['unknown'],positive_groups=posgroups,
                precision_confirmed_lower=float(count['positive']/max(1,len(rev))),masked_top_matches=sum(matches),masked_top_total=len(matches),
                masked_mean_crossentropy=float(np.mean([r['mask_loss'] for r in results if r.get('mask_loss') is not None])) if matches else None,per_record=results)
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--prepared',required=True,type=Path);ap.add_argument('--output',required=True,type=Path);a=ap.parse_args()
    d=json.loads(a.prepared.read_text());validate(d);parts={k:[r for r in d['records'] if r['split']==k] for k in ('train','calibrate','evaluate')}
    result={'schema':SCHEMA,'manifest_sha256':d['manifest_sha256'],'coverage':{k:coverage(rows) for k,rows in parts.items()},'data_gate':False,'calibration_gate':False}
    c=result['coverage']['train']
    a.output.mkdir(parents=True,exist_ok=False)
    if c['comparable_groups']<12 or c['positive_groups']<5:
        result['reason']='Insufficient independently grouped confident actions; no model fitted or test policy'
    else:
        result['data_gate']=True;t=time.perf_counter();w=fit(parts['train']);result['fit_seconds']=time.perf_counter()-t
        cal=[score_rows(parts['calibrate'],w,m) for m in MARGINS]
        valid=[r for r in cal if r['confirmed_positive']>=4 and r['positive_groups']>=3 and r['precision_confirmed_lower']>=.75 and r['unknown']<=1]
        chosen=valid[0]['margin'] if valid else 1.
        result['calibration']=cal;result['calibration_gate']=bool(valid)
        result['locked_margin']=chosen;result['evaluation_kind']='threshold-qualified research pilot' if valid else 'fixed-margin diagnostic only'
        result['synthetic_teacher_holdout']=score_rows(parts['evaluate'],w,chosen)
        model={'schema':SCHEMA,'view':'public-prefix-own-menu-only','names':d['names'],'weights':w.tolist(),'margin':chosen,'calibration_gate':bool(valid),'release':False,'training_manifest_sha256':d['manifest_sha256']}
        (a.output/'student.json').write_text(json.dumps(model,indent=2)+'\n')
    (a.output/'fit-report.json').write_text(json.dumps(result,indent=2)+'\n')
    brief={k:v for k,v in result.items() if k not in ('calibration','synthetic_teacher_holdout')}
    if result['data_gate']:
        brief['calibration']=[{k:v for k,v in r.items() if k!='per_record'} for r in result['calibration']]
        brief['synthetic_teacher_holdout']={k:v for k,v in result['synthetic_teacher_holdout'].items() if k!='per_record'}
    print(json.dumps(brief,indent=2))
if __name__=='__main__':main()
