"""Matched native offline student vs frozen actor full-game report."""
import argparse,json,collections
from pathlib import Path
import numpy as np

def run(manifest,files,fit):
    rows=[json.loads(l) for p in files for l in p.read_text().splitlines()]
    by={(r['group'],r['seat'],r['arm']):r for r in rows};keys={(g['group'],i,a) for g in manifest['groups'] for i in (0,1) for a in ('actor','student')}
    if len(rows)!=len(by) or set(by)!=keys:raise ValueError('Missing/duplicate sealed full-game first attempts')
    for r in rows:
        g=manifest['groups'][r['group']]
        if r['seed']!=g['seeds'][r['seat']]:raise ValueError('Seed mismatch')
    table={}
    for arm in ('actor','student'):
        rr=[r for r in rows if r['arm']==arm];ok=[r for r in rr if r['status']=='complete']
        jr=[s for r in ok for s in r['journal'] if s['focus']];others=[s for r in ok for s in r['journal'] if not s['focus']]
        learner=[s['learner'] for s in jr if s['learner'] is not None]
        def pct(x):
            x=[v for v in x if v is not None]
            return dict(n=len(x),p50=float(np.percentile(x,50)),p95=float(np.percentile(x,95)),max=float(max(x))) if x else dict(n=0)
        table[arm]={'attempts':len(rr),'completed':len(ok),'failures':[r for r in rr if r['status']!='complete'],'wins':sum(r['outcome']==1 for r in ok),'draws':sum(r['outcome']==.5 for r in ok),'losses':sum(r['outcome']==0 for r in ok),
            'focus_decisions':len(jr),'focus_actor_fallbacks':sum(s['generic_fallback'] for s in jr),'opponent_actor_fallbacks':sum(s['generic_fallback'] for s in others),
            'actor_first_ms':pct([s['first_ms'] for s in jr]),'anchor_total_ms':pct([s['anchor_ms'] for s in jr]),'decision_total_ms':pct([s['total_ms'] for s in jr]),
            'over_3s':sum(s['total_ms']>3000 for s in jr),
            'student_attempted':len(learner),'student_revisions':sum(s['revised'] for s in learner),'student_tardy':sum(bool(s.get('tardy')) for s in learner),'student_unsupported':sum(bool(s.get('unsupported')) for s in learner),
            'student_extra_ms':pct([s.get('ms') for s in learner]),'student_reasons':dict(collections.Counter(s.get('reason') for s in learner))}
    pairs=[];unpaired=[];rosters=[]
    for g in manifest['groups']:
        vals=[]
        for i in [0,1]:
            a,b=[by[g['group'],i,x] for x in ('actor','student')]
            if a['status']!='complete' or b['status']!='complete':
                lo=(b.get('outcome',0))-(a.get('outcome',1));hi=b.get('outcome',1)-a.get('outcome',0);unpaired.append({'group':g['group'],'seat':i,'bounds':[lo,hi]});continue
            d=b['outcome']-a['outcome'];vals.append(d);pairs.append(dict(group=g['group'],seat=i,actor=a['outcome'],student=b['outcome'],delta=d,
                      changed_opening=a['trace'][:2]!=b['trace'][:2],student_revisions=sum(bool(s['learner'] and s['learner']['revised']) for s in b['journal'] if s['focus'])))
        if vals:rosters.append((g['group'],float(np.mean(vals))))
    arr=np.array([v for _,v in rosters]);rng=np.random.default_rng(662317)
    ci=np.percentile(arr[rng.integers(len(arr),size=(4000,len(arr)))].mean(axis=1),[2.5,97.5]).tolist() if len(arr) else None
    ds=sum(r['delta'] for r in pairs);N=len(pairs)+len(unpaired)
    return {'schema':'public-distill-fullgame-report-1','calibration_gate':fit['calibration_gate'],'locked_margin':fit['locked_margin'],'evaluation_kind':fit['evaluation_kind'],
            'complete_game_pairs':len(pairs),'independent_roster_pairs_with_complete_pairs':len(rosters),'arms':table,'paired_student_minus_actor':dict(delta_complete_pairs=ds/max(1,len(pairs)),
             equal_roster_delta=float(arr.mean()) if len(arr) else None,roster_95=ci,total_intended_pair_delta_bounds=[(ds+sum(r['bounds'][0] for r in unpaired))/N,(ds+sum(r['bounds'][1] for r in unpaired))/N],
             improved=sum(r['delta']>0 for r in pairs),worsened=sum(r['delta']<0 for r in pairs),unchanged=sum(r['delta']==0 for r in pairs),complete_pairs=pairs,unpaired=unpaired)}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--manifest',type=Path,required=True);p.add_argument('--fit',type=Path,required=True);p.add_argument('pieces',type=Path,nargs='+');a=p.parse_args();print(json.dumps(run(json.loads(a.manifest.read_text()),a.pieces,json.loads(a.fit.read_text())),indent=2))
