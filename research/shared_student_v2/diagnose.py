"""Post-lock descriptive checks on calibration *only*. Cannot edit the student."""
import argparse,collections,json
from pathlib import Path
import numpy as np
try: from .fit import strong,validate
except ImportError: from fit import strong,validate

def summary(x):
    if not x:return None
    return {'min':float(min(x)),'median':float(np.median(x)),'max':float(max(x))}
def diagnose(prepared,model):
    validate(prepared);co=np.array(model['coefficients']);res={}
    for s in ('train','calibrate'):
        ys=[];firsts=[];rankpositive=[];winners=collections.Counter()
        for r in prepared['records']:
            if r['split']!=s or not any(r.get('y',[])[1:]):continue
            x=np.asarray(r['x']);zs=x@co.T;mu=zs.mean(axis=1);sd=zs.std(axis=1,ddof=1);scores=mu-.5*sd
            positive=[k for k,w in enumerate(r['y']) if k and strong(w)=='positive']
            for k,ww in enumerate(r['y']):
                if not k or ww is None:continue
                target=.65*np.mean([w['robust'] for w in ww])+.35*min(w['robust'] for w in ww)
                ys.append((float(target),float(mu[k]),float(scores[k]),strong(ww)))
            # Rank all actions including the anchor; stable tie-breaking as in JS.
            order=sorted(range(len(scores)),key=lambda i:(-scores[i],i))
            firsts.append(float(scores[order[0]]));winners['anchor' if order[0]==0 else strong(r['y'][order[0]])]+=1
            if positive:
                k=min(positive,key=order.index); rankpositive.append((order.index(k)+1,float(mu[k]),float(scores[k])))
        target,mus,adj,cls=zip(*ys)
        res[s]=dict(complete_positions=len(firsts),complete_nonanchor=len(ys),by_outcome_class=dict(collections.Counter(cls)),
                    predicted_rank1=dict(winners),actual_teacher_sensitive_positions=len(rankpositive),
                    best_teacher_positive_rank_histogram=dict(collections.Counter(z[0] for z in rankpositive)),
                    all_strong_positive_raw_means=summary([m for _,m,_,c in ys if c=='positive']),
                    positive_candidate_mean_predictions=summary([z[1] for z in rankpositive]),positive_candidate_adjusted_predictions=summary([z[2] for z in rankpositive]),
                    positive_candidates_above_05_before_penalty=sum(z[1]>=.05 for z in rankpositive),positive_candidates_above_05_after_penalty=sum(z[2]>=.05 for z in rankpositive),
                    best_adjusted_gain_all_positions=summary(firsts),target_mean=float(np.mean(target)),model_mean=float(np.mean(mus)),
                    correlation=float(np.corrcoef(target,mus)[0,1]), mse_actor_zero=float(np.mean(np.square(target))),mse_model=float(np.mean(np.square(np.array(target)-mus))))
    return res
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('prepared',type=Path);p.add_argument('model',type=Path);a=p.parse_args()
    print(json.dumps(diagnose(json.loads(a.prepared.read_text()),json.loads(a.model.read_text())),indent=2))
