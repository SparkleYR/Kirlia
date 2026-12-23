"""Action-conditioned native Q, not a state-value or actor update: point outcomes + pair ranks."""
import argparse, collections, gzip, hashlib, itertools, json, math, sys, time
from pathlib import Path
import numpy as np
D=Path(__file__).resolve().parent
ROOT=D.parents[2]
if str(ROOT) not in sys.path: sys.path.insert(0,str(ROOT))
from research.value_v2.fit import sigmoid,loss
from research.value_v2.fit import fit as old_fit
def pack_model(man,weights,bias,mix):
    return dict(schema=man['cfg']['schema'],names=man['names'],view='privileged-synthetic-joint-action',weights=weights.tolist(),bias=float(bias),training_pair_mix=mix,
                target='Actual native complete root+reply intervention outcome under mixed continuation policies; not optimal value or actor policy')
def verify(man,rows):
    cfg=man['cfg'];by={g['group']:g for g in man['groups']};seen=set();seeds={};primary=0
    for r in rows:
        g,s=r['group'],r['seat']
        if (g,s) in seen or g not in by or s not in [0,1] or r['split']!=by[g]['split']:raise ValueError('Repeated game or crossed split')
        seen.add((g,s));expected=r['split']=='evaluate';rep=cfg['testRollouts' if expected else 'trainRollouts']
        if r.get('missing'):continue
        x=r['grid'];a=r['ours']['rows'];b=r['foes']['rows'];l=r['labels']
        if len(x)!=len(a) or len(l)!=len(a) or not 1<=len(a)<=6 or not 1<=len(b)<=3 or len(set(a))!=len(a) or len(set(b))!=len(b):raise ValueError('Invalid portfolio')
        for i,row in enumerate(x):
            if len(row)!=len(b) or len(l[i])!=len(b):raise ValueError('Incomplete replies')
            for j,cell in enumerate(row):
                if len(cell['x'])!=len(man['names']) or not np.isfinite(cell['x']).all() or len(l[i][j])!=rep:raise ValueError('Feature/outcome coverage defect')
                for n,t in enumerate(l[i][j]):
                    if t['y'] not in [0.,.5,1.] or len(t['steps'])>300 or t['steps'][0]!=([a[i],b[j]] if s==0 else [b[j],a[i]]) or len(t['transcript'])!=64:raise ValueError('Wrong outcome intervention')
                    key=tuple(t['seed']);ctx=(g,s,n)
                    if seeds.get(key,ctx)!=ctx:raise ValueError('Reused continuation stream across independent board groups')
                    seeds[key]=ctx;primary+=1
    if seen!=set(itertools.product(by,[0,1])):raise ValueError('Missing preregistered board/seat attempts')
    return primary
def cells(rows,pair=False):
    # Fit with equal mass per independent pair, eligible seat, action/reply and rollout or action pair.
    ng=collections.Counter(r['group'] for r in rows)
    X=[];y=[];w=[]
    for row in rows:
        wt=1/ng[row['group']]/len(ng)
        a,rep=len(row['grid']),len(row['labels'][0][0]);b=len(row['grid'][0]);n=a if not pair else a*(a-1)//2
        if n==0:continue
        xs=np.array([[c['x'] for c in r] for r in row['grid']])
        ys=np.array([[[t['y'] for t in c] for c in r] for r in row['labels']])
        ww=wt/n/b/rep
        if pair:
            for j in range(b):
                for i,k in itertools.combinations(range(a),2):
                    targ=.5+.5*(ys[i,j]-ys[k,j])
                    # Both ordered candidates represented by one symmetric logit difference.
                    X.extend([xs[i,j]-xs[k,j]]*rep);y.extend(targ);w.extend([ww]*rep)
        else:
            for i,j in itertools.product(range(a),range(b)):
                X.extend([xs[i,j]]*rep);y.extend(ys[i,j]);w.extend([ww]*rep)
    z=np.array(w);return np.array(X),np.array(y),z/z.sum()
def fit_q(rows,mix,penalty):
    x,y,wp=cells(rows);dx,dy,wq=cells(rows,True)
    scale=np.maximum(.1,np.sqrt(np.sum(wp[:,None]*x*x,axis=0)))
    A=np.column_stack([x/scale,np.ones(len(x))]);B=np.column_stack([dx/scale,np.zeros(len(dx))])
    X=np.concatenate([A,B]);target=np.concatenate([y,dy]);w=np.concatenate([(1-mix)*wp,mix*wq])
    ridge=np.full(X.shape[1],penalty);ridge[-1]=1e-6;beta=np.zeros(X.shape[1])
    def obj(k):
        z=X@k;return w@(np.logaddexp(0,z)-target*z)+.5*np.sum(ridge*k*k)
    for _ in range(60):
        z=X@beta;p=sigmoid(z);grad=X.T@(w*(p-target))+ridge*beta
        h=X.T@((w*p*(1-p))[:,None]*X)+np.diag(ridge)
        d=np.linalg.solve(h+np.eye(len(beta))*1e-9,grad);k=1.
        while k>1.e-7 and obj(beta-k*d)>obj(beta)+1e-12:k*=.5
        beta-=k*d
        if np.max(np.abs(k*d))<1.e-8:break
    return beta[:-1]/scale,float(beta[-1])
def calibrate(m,rows,mix,man):
    w,b=m;X,y,ws=cells(rows);p=X@w+b
    slope,shift=old_fit(p[:,None],y,ws,.0001,True);s=float(np.clip(slope[0],0,8))
    return pack_model(man,w*s,b*s+shift,mix)|dict(calibration={'slope':s,'shift':float(shift)})
def predict(m,x):return sigmoid(np.asarray(x)@np.asarray(m['weights'])+m['bias'])
def score_grid(p):return .65*np.mean(p,axis=1)+.35*np.min(p,axis=1)
def report(man,allrows,models):
    rows=[r for r in allrows if r['split']=='evaluate' and not r.get('missing')]
    nbg=collections.Counter(r['group'] for r in rows);arms=['native','value','pointwise_q','paired_q'];select=[];board_losses=[];timing=[]
    for row in rows:
        g,s=row['group'],row['seat'];label=np.array([[[t['y'] for t in c] for c in r] for r in row['labels']]);x=np.array([[c['x'] for c in r] for r in row['grid']])
        p={'native':x[:,:,0],'value':x[:,:,1]};tt=time.perf_counter()
        for k,m in models.items():p[k]=predict(m,x)
        scoring_ms=1000*(time.perf_counter()-tt);timing.append(row['prepare_ms']+row['planning_ms']+scoring_ms)
        u={k:score_grid(v) for k,v in p.items()};pick={k:int(np.argmax(v)) for k,v in u.items()}
        ys=label.mean(axis=(1,2));chosen={k:label[pick[k]].flatten() for k in arms}
        # Action-regret is hindsight diagnostic, not oracle or guaranteed W.
        aa={k:float(np.max(ys)-chosen[k].mean()) for k in arms}
        methods={};pmetric={}
        for k in arms:
            mode=row['ours']['tags'][pick[k]][row['eligible']['endangeredSlot']]['mode']
            v=p[k];bce,ll=loss(label,np.broadcast_to(v[:,:,None],label.shape))
            diffs=[];match=[];ties=[];p_y=[];p_logits=np.log(np.clip(v,1e-6,1-1e-6)/np.clip(1-v,1e-6,1-1e-6))
            for i,j in itertools.combinations(range(len(v)),2):
                pred=sigmoid(p_logits[i]-p_logits[j]);target=.5+.5*(label[i]-label[j])
                d1,d2=loss(target,np.broadcast_to(pred[:,None],target.shape));diffs.extend(np.stack([d1,d2],axis=-1).reshape(-1,2))
                diff=label[i]-label[j];sign=np.sign(v[i]-v[j])[:,None];b=(diff!=0)
                if np.any(b):match.extend((np.broadcast_to(sign,b.shape)[b]*np.sign(diff[b])+1)/2)
            pm=np.mean(diffs,axis=0).tolist() if diffs else [None,None]
            pmetric[k]=[float(bce.mean()),float(ll.mean()),*pm,float(np.mean(match)) if match else None]
            methods[k]={'score_grid':u[k].tolist(),'preds':v.tolist(),'picked':pick[k],'root_action':row['ours']['rows'][pick[k]],'mode':mode,'outcomes':chosen[k].tolist(),'regret':aa[k]}
        select.append({'group':g,'seat':s,'sensitive':bool(np.ptp(ys)>=2/(label.shape[1]*label.shape[2])-1e-9),'empirical_rates':ys.tolist(),'methods':methods,'scores':pmetric,'selection_ms':timing[-1]})
    groupids=np.unique([r['group'] for r in select]);rng=np.random.default_rng(75319);inds=rng.integers(len(groupids),size=(4000,len(groupids)))
    modelscores={};diffs={}
    for a in arms:
        outs=np.concatenate([r['methods'][a]['outcomes'] for r in select]);cts=collections.Counter(r['methods'][a]['mode'] for r in select)
        vals=np.array([[np.nan if v is None else v for v in r['scores'][a]] for r in select]);w=np.array([1/len(groupids)/nbg[r['group']] for r in select])
        modelscores[a]={'wins':int(np.sum(outs==1)),'losses':int(np.sum(outs==0)),'draws':int(np.sum(outs==.5)),'paired_games':len(outs),'win_score':float(np.mean(outs)),
                         'empirical_regret':float(np.mean([r['methods'][a]['regret'] for r in select])),
                         'modes':dict(cts),'brier':float(np.average(vals[:,0],weights=w)),'logloss':float(np.average(vals[:,1],weights=w)),
                         'pair_brier':float(np.nansum(vals[:,2]*w)/w[np.isfinite(vals[:,2])].sum()),'pair_logloss':float(np.nansum(vals[:,3]*w)/w[np.isfinite(vals[:,3])].sum()),
                         'pair_order_correct_non_tied':float(np.nansum(vals[:,4]*w)/w[np.isfinite(vals[:,4])].sum())}
    for a,b in [('paired_q','native'),('paired_q','value'),('paired_q','pointwise_q'),('pointwise_q','native'),('value','native')]:
        ds=[np.asarray(r['methods'][a]['outcomes'])-r['methods'][b]['outcomes'] for r in select];out=np.concatenate(ds)
        groups=np.array([np.mean([d.mean() for d,r in zip(ds,select) if r['group']==g]) for g in groupids])
        diffs[a+' minus '+b]={'changed':sum(r['methods'][a]['picked']!=r['methods'][b]['picked'] for r in select),'delta_pooled':float(out.mean()),
                                'roster_mean':float(groups.mean()),'roster_95':np.percentile(groups[inds].mean(axis=1),[2.5,97.5]).tolist(),
                                'improved':int(np.sum(out>0)),'worsened':int(np.sum(out<0)),'unchanged':int(np.sum(out==0))}
    return {'attempts':len([r for r in allrows if r['split']=='evaluate']),'eligible':len(select),'independent_roster_pairs':len(groupids),'sensitive':sum(r['sensitive'] for r in select),
            'mode_availability':{m:sum(any(z[r['eligible']['endangeredSlot']]['mode']==m for z in r['ours']['tags']) for r in rows) for m in ['attack','priority','guard','switch','other']},
            'scores':modelscores,'paired':diffs,'native_planning_children':sum(len(r['grid'])*len(r['grid'][0])*man['cfg']['planningSamples'] for r in rows),
            'selection_ms_combined':{'median':float(np.percentile(timing,50)),'p95':float(np.percentile(timing,95)),'max':float(max(timing)),'over3s':sum(t>3000 for t in timing),'generic_fallbacks':0},
            'timing_caveat':'Shared grid with native and frozen value deltas, action features, all rank heads; feature preparation measured before labels; no enforced deadline or live inference timing; Python training process readout is not native full engine.',
            'per_seat_board':select}
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--manifest',required=True,type=Path);ap.add_argument('--output',required=True,type=Path);ap.add_argument('pieces',nargs='+',type=Path);a=ap.parse_args()
    man=json.loads(a.manifest.read_text());rows=[]
    for p in a.pieces:
        with gzip.open(p,'rt') as f:rows.extend(json.loads(l) for l in f)
    rows.sort(key=lambda r:(r['group'],r['seat']))
    complete=verify(man,rows)
    split={k:[r for r in rows if r['split']==k and not r.get('missing')] for k in ['train','calibrate','evaluate']}
    if not all(split.values()):raise RuntimeError('No meaningful independent holdout')
    training={};fit_times={}
    for k,mix in [('pointwise_q',0.),('paired_q',.5)]:
        t=time.perf_counter();training[k]=calibrate(fit_q(split['train'],mix,man['cfg']['ridge']),split['calibrate'],mix,man);fit_times[k]=time.perf_counter()-t
    r=report(man,rows,training)
    reportdata={'data':{'total_first_attempt_boards':len(rows),'eligible_by_split':{k:len(v) for k,v in split.items()},'roster_pairs_by_split':{k:len(set(a['group'] for a in v)) for k,v in split.items()},'completed_native_interventions':complete,
                       'cells_by_split':{k:sum(len(a['grid'])*len(a['grid'][0]) for a in v) for k,v in split.items()},
                       'trajectory_counts_by_split':{k:sum(len(c) for a in v for row in a['labels'] for c in row) for k,v in split.items()},
                       'native_continuation_defaults':sum(t['defaults'] for v in split.values() for a in v for rr in a['labels'] for c in rr for t in c),
                       'fit_seconds':fit_times},'held':r}
    a.output.mkdir(parents=True,exist_ok=False)
    for k,v in {**training,'report':reportdata}.items():(a.output/(k+'.json')).write_text(json.dumps(v,indent=2)+'\n')
    print(json.dumps({'data':reportdata['data'],'held':{k:v for k,v in r.items() if k!='per_seat_board'}},indent=2))
if __name__=='__main__':main()
