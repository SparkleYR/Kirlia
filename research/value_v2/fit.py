"""Compact predeclared outcome-only logistic value challengers. Use NumPy, no GPU.
Portable outputs; read completed native game files, never a phone or live feed.
"""
import argparse
from collections import Counter, defaultdict
import gzip
import itertools
import json
import re
import sys
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.engine.trajectories import parse as old_parse, probability as old_probability
LOCKED_L2=.025
OLD=json.loads((ROOT/'src/python/kirlia/resources/md-game-value.json').read_text())
def sigmoid(z): return 1/(1+np.exp(-np.clip(z,-40,40)))
def unpack(path): return gzip.open(path,'rt') if path.suffix=='.gz' else path.open()
def loss(y,p):
    p=np.clip(p,1e-10,1-1e-10)
    return (p-y)**2,-y*np.log(p)-(1-y)*np.log1p(-p)
def fit(x,y,w,penalty,intercept=True):
    """Damped Newton logistic ridge; weights sum to one across independent games."""
    w=w/w.sum(); scale=np.maximum(.15,np.sqrt(np.sum(w[:,None]*x*x,axis=0)))
    a=x/scale
    if intercept: a=np.column_stack([a,np.ones(len(a))])
    l=np.full(a.shape[1],penalty)
    if intercept:l[-1]=1e-6
    beta=np.zeros(a.shape[1])
    def objective(t):
        z=a@t
        return np.sum(w*(np.logaddexp(0,z)-y*z))+np.sum(l*t*t)/2
    for _ in range(60):
        p=sigmoid(a@beta)
        g=a.T@(w*(p-y))+l*beta
        h=a.T@((w*p*(1-p))[:,None]*a)+np.diag(l)
        delta=np.linalg.solve(h+np.eye(len(beta))*1e-9,g)
        k=1.
        while k>1e-7 and objective(beta-k*delta)>objective(beta)+1e-12:k/=2
        beta-=k*delta
        if np.max(np.abs(k*delta))<1e-8:break
    return (beta[:-1]/scale,float(beta[-1])) if intercept else (beta/scale,0.)
def gameweights(rows):
    # Equal mass per matchup block, per game, per available seat, per turn.
    gs=defaultdict(set);ss=defaultdict(set);ct=Counter()
    for r in rows:
        g,k,s=r['g'],r['seed'],r['seat'];gs[g].add(k);ss[k].add(s);ct[(k,s)]+=1
    return np.array([1/(len(gs)*len(gs[r['g']])*len(ss[r['seed']])*ct[r['seed'],r['seat']]) for r in rows])
def pack(m,x):return sigmoid(x@m[0]+m[1])
def calibrated(x,y,w,mask,intercept=False):
    # Single nonnegative sigmoid slope. Never invert scores to get a good result.
    b,c=fit(x[mask,None],y[mask],w,.0001,intercept)
    return (max(0.,min(8.,float(b[0]))),c)
def verify(manifest,games):
    cfg=manifest['cfg'];pan=manifest['groups'];groups={r['group']:r for r in pan}
    seen4=set();seenSeeds=set();seenRows=set()
    for g in pan:
        for team in g['teams']:
            species=sorted(m['species'].casefold().replace(' ','').replace('-','') for m in team)
            fours=set(itertools.combinations(species,4))
            if len(fours)!=15 or seen4 & fours: raise ValueError('Registered four overlap')
            seen4.update(fours)
    for game in games:
        g=groups[game['group']];s=game['seed'];j=s-cfg.get('start',17001)-g['group']*cfg['repeats']
        if s in seenSeeds or not 0<=j<cfg['repeats'] or game['split']!=g['split']: raise ValueError('Seed/split overlap')
        teams=g['teams'][::(-1 if j%2 else 1)]
        expected_rosters=['/'.join(sorted(re.sub(r'[^a-z0-9]','',m['species'].lower()) for m in six)) for six in teams]
        if game['roster']!=expected_rosters or len(game['bring'])!=2 or game['steps'][0]!=['team '+c for c in game['bring']] or any(not re.fullmatch(r'[1-6]{4}',c) or len(set(c))!=4 for c in game['bring']):
            raise ValueError('Registration or bring-order mismatch')
        for state in game['states']:
            vs=[state['teacher'],*[v for v in state['student'] if v is not None]]
            if len(state['student'])!=2 or any(len(v)!=len(manifest['names']) or not np.isfinite(v).all() for v in vs):
                raise ValueError('Feature schema mismatch')
        seenSeeds.add(s);seenRows.add((g['group'],j))
        seq=game['states'];ts=[t['turn'] for t in seq]
        if not seq or ts!=sorted(set(ts)) or ts[-1]>game['turns']:raise ValueError('Invalid pre-action turns')
        if len(game['steps'])>cfg['maxRequests'] or game['winner'] not in (0,0.5,1):raise ValueError('Missing terminal label')
        expected='|win|A' if game['winner']==1 else '|win|B' if game['winner']==0 else '|tie'
        if expected not in game['protocol']:raise ValueError('Conflicting label')
    if len(seenRows)!=len(groups)*cfg['repeats']:raise ValueError('Missing first-attempt games')
def load_rows(games):
    rows=[];old_skips=Counter();student_errors=Counter();all_states=0;cov=Counter()
    for g in games:
        try:
            old_y,frames=old_parse('\n'.join(g['protocol']))
            if old_y!=g['winner']:raise AssertionError('Wrong orientation')
            old={turn:old_probability(OLD['weights'],features) for turn,features,_ in frames}
        except ValueError as e:
            old={};old_skips[str(e)]+=1
        for state in g['states']:
            all_states+=2
            for seat,sv in enumerate(state['student']):
                if sv is None:
                    student_errors.update([next((e for i,e in state['unsupported'] if i==seat),'unavailable')]);continue
                sign=1-2*seat
                rows.append(dict(split=g['split'],g=g['group'],seed=g['seed'],seat=seat,turn=state['turn'],
                                 teacher=sign*np.array(state['teacher']),student=sv,y=g['winner'] if not seat else 1-g['winner'],
                                 heuristic=sign*state['value'],old=(old[state['turn']] if not seat else 1-old[state['turn']]) if state['turn'] in old else np.nan,
                                 pilot_t=(state.get('pilot_teacher',np.nan) if not seat else 1-state.get('pilot_teacher',np.nan)),pilot_s=state.get('pilot_student',[np.nan,np.nan])[seat],
                                 policy=g['styleIds'][seat]+'|'+g['styleIds'][1-seat]))
                cov[g['split']]+=1
    return rows,dict(total_seat_states=all_states,common_view_states=len(rows),common_by_split=cov,student_abstentions=student_errors,old_complete_parser_reject_games=old_skips)
def summarize(rows,ps):
    w=gameweights(rows);y=np.array([r['y'] for r in rows]);ids=np.array([r['g'] for r in rows]);ug=np.unique(ids);out={};cluster={}
    for n,p in ps.items():
        bs,ll=loss(y,p);cluster[n]=np.array([[np.average(l[ids==g],weights=w[ids==g]) for l in (bs,ll)] for g in ug])
        bins=[]
        for k in range(5):
            sel=(np.minimum(4,(p*5).astype(int))==k)
            if sel.any():bins.append(dict(range=[k/5,(k+1)/5],weight=float(sum(w[sel])),mean_p=float(np.average(p[sel],weights=w[sel])),outcome=float(np.average(y[sel],weights=w[sel]))))
        out[n]=dict(brier=float(bs@w),logloss=float(ll@w),ece5=sum(b['weight']*abs(b['mean_p']-b['outcome']) for b in bins),bins=bins)
    rng=np.random.default_rng(525440);sample=rng.integers(len(ug),size=(4000,len(ug)))
    diffs={}
    for a,b in [('teacher','native-cal'),('student','constant'),('student','public-frozen'),('teacher','public-frozen'),('student','material-cal'),('student','public-frozen-cal'),('teacher','student'),('teacher','pilot_t'),('student','pilot_s')]:
        if a not in cluster or b not in cluster:continue
        d=cluster[a]-cluster[b];q=np.percentile(d[sample].mean(axis=1),[2.5,97.5],axis=0)
        diffs[a+' minus '+b]=dict(mean=d.mean(axis=0).tolist(),paired_cluster_95=q.T.tolist(),negative_better=True,per_cluster=d.tolist())
    return dict(games=len(set(r['seed'] for r in rows)),groups=len(ug),rows=len(rows),scores=out,paired=diffs)
def train(man,pieces,dest):
    games=[]
    for path in pieces:
        with unpack(path) as f:games.extend(json.loads(l) for l in f)
    games.sort(key=lambda g:g['seed']);verify(man,games)
    rows,cov=load_rows(games);split=np.array([r['split'] for r in rows]);y=np.array([r['y'] for r in rows])
    tr,cal,ev=[split==k for k in ('train','calibrate','evaluate')]
    wt=gameweights([r for r,b in zip(rows,tr) if b]);wc=gameweights([r for r,b in zip(rows,cal) if b])
    models={};pred={'constant':np.full(len(rows),.5)}
    if 'start' in man['cfg']:
        for k in ['pilot_t','pilot_s']:
            pred[k]=np.array([r[k] for r in rows]);assert np.isfinite(pred[k]).all()
    for view in ('teacher','student'):
        x=np.array([r[view] for r in rows]);w,b=fit(x[tr],y[tr],wt,LOCKED_L2,view=='student');logit=x@w+b
        t,c=calibrated(logit,y,wc,cal,view=='student');w=t*w;b=t*b+c
        pred[view]=sigmoid(x@w+b);models[view]=dict(schema='kirlia-v2-value/1',names=man['names'],view=view,weights=w.tolist(),bias=float(b),calibration={'slope':t,'shift':c},target='P(win) + 0.5 P(draw), native mixed continuation policies only')
    heuristic=np.array([r['heuristic'] for r in rows]);t,c=calibrated(heuristic,y,wc,cal)
    pred['native-cal']=sigmoid(t*heuristic+c)
    # Retain original board utility as a score; calibrated sigmoid fair to arbitrary scale.
    # Actor policy has no win-probability head. Compare a policy-only prior from training.
    def prior(rows):
        counts=defaultdict(lambda:[.5,1]);seen=set()
        for r in rows:
            k=(r['seed'],r['seat'])
            if k in seen:continue
            seen.add(k);c=counts[r['policy']];c[0]+=r['y'];c[1]+=1
        return {k:v[0]/v[1] for k,v in counts.items()}
    priors=prior([r for r,b in zip(rows,tr) if b]);pred['policy-prior']=np.array([priors[r['policy']] for r in rows])
    old=np.array([r['old'] for r in rows]);pred['public-frozen']=old;oldz=np.log(np.maximum(old,1e-12)/np.maximum(1-old,1e-12));cm=cal&np.isfinite(old)
    ot,oc=calibrated(oldz,y,gameweights([r for r,b in zip(rows,cm) if b]),cm);pred['public-frozen-cal']=sigmoid(ot*oldz+oc)
    material=np.array([r['student'][0]+r['student'][1] for r in rows]);mt,mc=calibrated(material,y,wc,cal)
    pred['material-cal']=sigmoid(mt*material+mc)
    dest.mkdir(parents=True,exist_ok=True)
    def report(mask,old_ok=False):
        use=ev&mask
        if old_ok:use&=np.isfinite(old)
        return summarize([r for r,b in zip(rows,use) if b],{k:p[use] for k,p in pred.items() if old_ok or k not in ('public-frozen','public-frozen-cal')})
    turn=np.array([r['turn'] for r in rows])
    results={'version':man['cfg'],'counts':dict(Counter(g['split'] for g in games)),'coverage':cov,'native_defaults':sum(g['defaults'] for g in games),'draws':sum(g['winner']==.5 for g in games),
        'split_primary':report(turn>=1),'split_with_frozen_coverage':report(turn>=1,True),
        'early_turn1':report(turn==1),'turn2to3':report((turn>=2)&(turn<=3)),'late_turn4plus':report(turn>=4),
        'baseline_slopes':{'native':t,'public_frozen':ot,'public_material':mt},'training_policy_priors':priors,
        'controls':{'l2':LOCKED_L2,'bootstrap_seed':525440,'bootstrap_clusters':4000}}
    for name,obj in {**models,'report':results}.items():(dest/(name+'.json')).write_text(json.dumps(obj,indent=2)+'\n')
    for key in ['split_primary','split_with_frozen_coverage','early_turn1','turn2to3','late_turn4plus']:
        v=results[key];print(key,v['games'],v['rows'], {k:(round(q['brier'],4),round(q['logloss'],4)) for k,q in v['scores'].items()})
if __name__=='__main__':
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--manifest',required=True,type=Path);a.add_argument('--output',required=True,type=Path);a.add_argument('games',nargs='+',type=Path);o=a.parse_args();train(json.loads(o.manifest.read_text()),o.games,o.output)
