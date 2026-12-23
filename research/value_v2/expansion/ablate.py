"""Exploratory clean ablation: original 45 vs expanded 71 fitted on identical larger data."""
import argparse, copy, json, sys
from pathlib import Path
import numpy as np
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D.parent))
import fit as f
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--manifest',required=True,type=Path);ap.add_argument('shards',nargs='+',type=Path);o=ap.parse_args();m=json.loads(o.manifest.read_text());games=[]
    for p in o.shards:
        with f.unpack(p) as ff:games.extend(json.loads(x) for x in ff)
    games.sort(key=lambda g:g['seed']);f.verify(m,games);rows,unused=f.load_rows(games)
    y=np.array([r['y'] for r in rows]);s=np.array([r['split'] for r in rows]);tr,cv,te=[s==a for a in ['train','calibrate','evaluate']]
    wt=f.gameweights([r for r,g in zip(rows,tr) if g]);wc=f.gameweights([r for r,g in zip(rows,cv) if g]);testrows=[r for r,g in zip(rows,te) if g]
    ew=f.gameweights(testrows);result={};groups=np.array([r['g'] for r in testrows])
    for k in ['teacher','student']:
        ps={}
        for n in [45,71]:
            x=np.array([r[k][:n] for r in rows]);w,b=f.fit(x[tr],y[tr],wt,f.LOCKED_L2,k=='student')
            logits=x@w+b;t,c=f.calibrated(logits,y,wc,cv,k=='student');v=f.sigmoid(t*logits[te]+c);ps[n]=v
        a,b=[np.column_stack(f.loss(y[te],ps[n])) for n in [71,45]]
        diffs=np.array([np.average((a-b)[groups==g],axis=0,weights=ew[groups==g]) for g in np.unique(groups)])
        inds=np.random.default_rng(525440).integers(len(diffs),size=(4000,len(diffs)))
        result[k]={'expanded':np.average(a,axis=0,weights=ew).tolist(),'same_data_original_columns':np.average(b,axis=0,weights=ew).tolist(),
                   'expanded_minus_original_columns':diffs.mean(axis=0).tolist(),'paired_roster_95':np.percentile(diffs[inds].mean(axis=1),[2.5,97.5],axis=0).T.tolist()}
    print(json.dumps(result,indent=2))
if __name__=='__main__':main()
