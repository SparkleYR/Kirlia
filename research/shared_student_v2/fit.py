"""Fit the separate, public-information-only shared slate student on fixed group splits.
No full-game holdout dossier, hidden attributes or teacher action names enter fitting.
"""
import argparse, collections, hashlib, json
from pathlib import Path
import numpy as np

MARGINS = (.025, .05, .075, .10)
SEED, BAG, RIDGE = 668031, 48, .25
SCHEMA = 'kirlia-shared-public-student-2'


def validate(d):
    if d['schema'] != 'shared-public-prepared-2' or not d['names'] or len(set(d['names'])) != len(d['names']):
        raise ValueError('Invalid prepared feature schema')
    groups, ids, dim = {}, set(), len(d['names'])
    for r in d['records']:
        g, s = r['group'], r['split']
        if r['id'] in ids or s not in ('train','calibrate') or groups.setdefault(g,s)!=s:
            raise ValueError('Group leakage, held row, or duplicate')
        ids.add(r['id'])
        if 'unsupported' in r:
            continue
        x, y = np.asarray(r['x']), r['y']
        if len(x) != len(y) or len(x) > 6 or x.shape!=(len(r['commands']),dim) or len(set(r['commands']))!=len(x) or not np.isfinite(x).all() or (x[0]!=0).any():
            raise ValueError('Bad common public slate')
        for i, worlds in enumerate(y):
            if worlds is None:
                continue
            if len(worlds)<2 or any(w['n']<8 or abs(w['robust'])>1.000001 or abs(w['net'])>w['n'] or not np.isfinite(w['robust']) or not np.isfinite(w['net']) for w in worlds):
                raise ValueError('Bad matched target')
            if i==0 and any(abs(w['robust'])+abs(w['net'])>1.e-8 for w in worlds):
                raise ValueError('Nonzero anchor target')
    return groups


def strong(worlds):
    if worlds is None:
        return 'unknown'
    if all(w['robust']>=.125-1.e-12 and w['net']>=2 for w in worlds):
        return 'positive'
    if all(w['robust']<=-.125+1.e-12 and w['net']<=-2 for w in worlds):
        return 'negative'
    return 'measured-other'


def summarize(rows):
    mask = [r for r in rows if any(r.get('y',[])[1:])]
    pos = [r for r in mask if any(strong(w)=='positive' for w in r['y'][1:])]
    return dict(positions=len(rows),groups=len(set(r['group'] for r in rows)),measured_positions=len(mask),
                measured_groups=len(set(r['group'] for r in mask)),positive_positions=len(pos),
                positive_groups=len(set(r['group'] for r in pos)),unknown_contexts=sum('unsupported' in r for r in rows),
                native_legal=sum(r['legal_count'] for r in rows),slate_actions=sum(len(r.get('y',[])) for r in rows),
                matched_actions=sum(sum(w is not None for w in r.get('y',[])) for r in rows),
                matched_nonanchor=sum(sum(w is not None for w in r.get('y',[])[1:]) for r in rows))


def grouped_targets(rows):
    by = collections.defaultdict(list)
    for r in rows:
        if r['split'] != 'train':
            raise ValueError('Nontraining row in fit')
        part = []
        for i,ws in enumerate(r.get('y',[])):
            if i==0 or ws is None:
                continue
            n=min(w['n'] for w in ws)
            d=[w['robust'] for w in ws]
            y=n/(n+4)*(.65*np.mean(d)+.35*min(d))
            part.append((r['x'][i],y))
        if part:
            by[r['group']].append(part)
    return by


def fit(rows):
    by=grouped_targets(rows)
    keys=sorted(by)
    if not keys:
        raise ValueError('No complete action pairs')
    # Equal position within group, equal admissible nonanchor within position.
    # Precompute group second moments; refitting never sees calibration features.
    xx=[]; xy=[]
    for g in keys:
        X=[]; y=[]; w=[]
        for part in by[g]:
            for v,t in part:
                X.append(v); y.append(t); w.append(1/(len(by[g])*len(part)))
        X=np.asarray(X); w=np.asarray(w); y=np.asarray(y)
        xx.append(X.T@(w[:,None]*X)); xy.append(X.T@(w*y))
    xx=np.array(xx);xy=np.array(xy);rng=np.random.default_rng(SEED); beta=[]
    for _ in range(BAG):
        draw=rng.integers(len(keys),size=len(keys));cov=xx[draw].mean(axis=0)
        scale2=np.maximum(.15**2,np.diag(cov))
        # Ridge on standardized feature differences, expressed in original units.
        beta.append(np.linalg.solve(cov+RIDGE*np.diag(scale2),xy[draw].mean(axis=0)).round(12))
    return np.array(beta)


def decision(x,coef,margin):
    z=x@coef.T
    score=z.mean(axis=1)-.5*z.std(axis=1,ddof=1)
    ix=0
    for i, v in enumerate(score[1:],1):
        if v > score[ix]+1.e-12:
            ix=i
    return (ix if score[ix]>=margin else 0),float(score[ix])


def calibrate(rows,coef,margin):
    if any(r['split']!='calibrate' for r in rows):
        raise ValueError('Invalid calibration split')
    picked=[];groups=collections.defaultdict(list)
    for r in rows:
        if 'unsupported' in r:
            groups[r['group']].append(0.);continue
        i,score=decision(np.asarray(r['x']),coef,margin)
        if i==0:
            groups[r['group']].append(0.);continue
        ws=r['y'][i];verdict=strong(ws)
        gain=None if ws is None else min(w['net']/w['n'] for w in ws)
        groups[r['group']].append(gain if gain is not None else -1.)
        picked.append(dict(id=r['id'],group=r['group'],command=r['commands'][i],score=score,worst_mean=gain,verdict=verdict))
    groupscores=np.array([np.mean(groups[g]) for g in sorted(groups)]) if groups else np.array([0.])
    # Identical 4000 roster draws across margins.
    rng=np.random.default_rng(SEED+1);gboot=groupscores[rng.integers(len(groupscores),size=(4000,len(groupscores)))].mean(axis=1)
    lb=float(np.quantile(gboot,.0125));vg=collections.Counter(z['verdict'] for z in picked)
    pg=len({z['group'] for z in picked if z['verdict']=='positive'});ng=len({z['group'] for z in picked})
    passed=(len(picked)>=6 and ng>=4 and vg['unknown']==0 and vg['positive']>=4 and pg>=3 and vg['negative']<=1 and lb>0)
    return dict(margin=margin,overrides=len(picked),overridden_groups=ng,positive=vg['positive'],positive_groups=pg,negative=vg['negative'],unknown=vg['unknown'],
                measured_other=vg['measured-other'],unconditional_group_worst_mean=float(groupscores.mean()),bootstrap_lower_0125=lb,qualifies=bool(passed),proposals=picked)


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('prepared',type=Path);p.add_argument('output',type=Path);a=p.parse_args()
    raw=a.prepared.read_bytes();d=json.loads(raw);validate(d)
    parts={s:[r for r in d['records'] if r['split']==s] for s in ('train','calibrate')}
    report=dict(manifest_sha256=d['manifest_sha256'],prepared_sha256=hashlib.sha256(raw).hexdigest(),
                coverage={s:summarize(rows) for s,rows in parts.items()})
    tc=report['coverage']['train'];enough=tc['measured_groups']>=12 and tc['positive_groups']>=4
    a.output.mkdir(parents=True,exist_ok=False);report.update(data_gate=enough,calibration_gate=False)
    if enough:
        coef=fit(parts['train']);cal=[calibrate(parts['calibrate'],coef,m) for m in MARGINS];chosen=next((c for c in cal if c['qualifies']),None)
        model=dict(schema=SCHEMA,release=False,view='spectator-prefix-and-own-menu',names=d['names'],coefficients=coef.tolist(),
                   margin=chosen['margin'] if chosen else .05,calibration_gate=bool(chosen),training_manifest_sha256=d['manifest_sha256'],slate_sha256=d['slate_sha256'])
        b=(json.dumps(model,separators=(',',':'),allow_nan=False)+'\n').encode()
        (a.output/'student.json').write_bytes(b)
        report.update(model_sha256=hashlib.sha256(b).hexdigest(),calibration=cal,calibration_gate=bool(chosen),locked_margin=model['margin'])
    (a.output/'fit-report.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    print(json.dumps({**report,'calibration':[{k:v for k,v in row.items() if k!='proposals'} for row in report.get('calibration',[])]},indent=2))


if __name__=='__main__':
    main()
