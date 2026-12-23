"""Pair policy comparisons by independently sampled registration pairs, not continuations."""
import json,sys
from pathlib import Path
import numpy as np
def main(paths):
    data=[json.loads(line) for p in paths for line in Path(p).read_text().splitlines()];data.sort(key=lambda r:(r['group'],r['seat']))
    if len(data)!=32 or len({(r['group'],r['seat']) for r in data})!=32: raise ValueError('Missing or duplicate fixture attempts')
    out=[r for r in data if not r.get('missing')];arms=['native','pilot','expanded'];ra={}
    rows=[]
    for r in out:
        sel=r['selection'];p=sel['root_index'];h=np.array([[c['outcome'] for c in a] for a in r['held']]);assert h.shape[1]==6 and np.isfinite(h).all()
        used=np.stack([h[p[a]] for a in arms]);ranks=sel['scores']
        rows.append(dict(group=r['group'],seat=r['seat'],index=p,success=used,sensitive=h.mean(axis=1).ptp()>=2/6-1e-12 if np.__version__.startswith('1.') else np.ptp(h.mean(axis=1))>=2/6-1e-12,
          gap=float(np.ptp(h.mean(axis=1))),best=h.mean(axis=1).max(),timing=r['common_preparation_ms']+sel['wall_ms'],
          infos=sel,distinct=len(r['ours']['rows']),chosen_tags={a:r['ours']['tags'][p[a]][r['eligible']['endangeredSlot']]['mode'] for a in arms}))
    if not rows: raise ValueError('No eligible boards')
    groups=sorted({r['group'] for r in rows});zs={};rng=np.random.default_rng(431725);sample=rng.integers(len(groups),size=(4000,len(groups)))
    for i,a in enumerate(arms):
        v=np.concatenate([r['success'][i] for r in rows]);mode={}
        for r in rows:
            m=r['chosen_tags'][a];mode[m]=mode.get(m,0)+1
        zs[a]=dict(wins=int(np.sum(v==1)),draws=int(np.sum(v==.5)),losses=int(np.sum(v==0)),mean=float(np.mean(v)),empirical_selected_regret=float(np.mean([r['best']-r['success'][i].mean() for r in rows])),endangered_action=mode)
    diff={}
    for left,right in [('expanded','native'),('expanded','pilot'),('pilot','native')]:
        a,b=[arms.index(k) for k in (left,right)];cluster=np.array([np.mean([r['success'][a]-r['success'][b] for r in rows if r['group']==g]) for g in groups])
        d=np.concatenate([r['success'][a]-r['success'][b] for r in rows]);diff[f'{left} minus {right}']=dict(changed=sum(r['index'][left]!=r['index'][right] for r in rows),paired_win_score_delta=float(d.mean()),cluster_mean=float(cluster.mean()),paired_cluster_95=np.percentile(cluster[sample].mean(axis=1),[2.5,97.5]).tolist(),improved=int(np.sum(d>0)),worsened=int(np.sum(d<0)),unchanged=int(np.sum(d==0)))
    ms=[r['timing'] for r in rows];supp=dict(eligible=len(rows),attempted=len(data),eligible_roster_pairs=len(groups),policy_inferences=len(rows)*len(arms),native_child_cells=sum(r['infos']['leaves'] for r in rows),different_held_root_continuations=sum(r['distinct']*6 for r in rows),native_held_replays=sum(r['distinct']*6 for r in rows),nominal_held_trajectories_per_arm=len(rows)*6,actions_separated_at_least_two_of_six=sum(bool(r['sensitive']) for r in rows),generic_fallbacks=sum(int(not r['distinct']) for r in rows),shared_experimental_selection_ms=dict(p50=float(np.percentile(ms,50)),p95=float(np.percentile(ms,95)),max=float(max(ms)),over3s=sum(x>3000 for x in ms)),scores=zs,pairs=diff)
    print(json.dumps(supp,indent=2))
if __name__=='__main__':main(sys.argv[1:])
