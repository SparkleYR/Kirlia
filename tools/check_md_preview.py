"""Check both groups of learned weights, then challenge finalists on a different field."""
import json
import random
import subprocess
from concurrent.futures import ThreadPoolExecutor
import numpy as np

from evaluate_md_actor import compare
from md_games import ROOT,OUT,paired_options
from md_selfplay import split
from train_md_preview import initial,sha,ACTOR

PREVIEW=ACTOR.with_name('md-preview.json')
WORK=OUT/('checks-'+sha(PREVIEW)[:10])


def check_weights(pool,actor,preview,workers):
    base=initial()
    report=dict(actor_sha256=sha(ACTOR),preview_sha256=sha(PREVIEW))
    for group in ['four','lead']:
        # Reset one part of the joint score. Either part can change the winning plan.
        masked=preview|dict(weights=[start if name.startswith(group+'_') else w
            for name,start,w in zip(base['features'],base['weights'],preview['weights'],strict=True)])
        result=compare(pool,actor,actor,1024,505720,workers,[preview,masked])
        print(group,result,flush=True)
        report['reset_'+group]=result
    (WORK/'weights.json').write_text(json.dumps(report,indent=2))


def load_boxes():
    paths=[OUT/f'box-32-{seed}-actor-{sha(ACTOR)[:10]}-preview-{sha(PREVIEW)[:10]}-pairs' for seed in [81226,341226]]
    boxes=[]
    for path in paths:
        result=json.loads((path/'paired.json').read_bytes())
        if (result['games']!=23040 or result['default_commands'] or result['config']['preview_sha256']!=sha(PREVIEW)
                or result['config']['actor_sha256']!=sha(ACTOR)):
            raise ValueError('Unexpected box')
        boxes.append(result)
    return boxes


def compare_scores(results,first,second,count):
    delta=np.array([r[first]-r[second] for r in results.values()])/count
    rng=np.random.default_rng(421902)
    means=rng.choice(delta,(10000,len(delta))).mean(axis=1)
    return dict(delta=float(delta.mean()),interval=np.quantile(means,[.025,.975]).tolist(),
                ahead=int((delta>0).sum()),behind=int((delta<0).sum()))


def challenge(pool,actor,preview,workers):
    main,stress=load_boxes()
    teams=paired_options()
    eligible=[tag for tag,paste in teams.items() if 'Salamence @' in paste and 'Sneasler @' in paste]
    ordered=sorted(eligible,key=lambda t:-(main['teams'][t]['points']+stress['teams'][t]['points']))
    # Predefined controls and the two highest combined finishers.
    tags=list(dict.fromkeys(ordered[:2]+['mence-seed-acrobatics','salamence']))
    banned={r['roster'] for r in main['by_event'].values()}
    foes={}
    for r in sorted((r for e in pool.values() for r in e),key=lambda r:(r['place'],-r['size'],r['event'])):
        if r['roster'] not in banned:
            foes.setdefault(r['roster'],r)
    all_teams={tag:dict(name=tag,paste=teams[tag]) for tag in tags}|foes
    seed=825514
    rng=random.Random(seed)
    count=16
    jobs=[]
    for f in foes:
        for j in range(count):
            key=rng.randrange(1,2**31)
            for tag in tags:
                jobs.append(['generalization',tag,f,key,j%2])
    def worker(i):
        # Seat is fixed per block so only the practice side uses the learned preview.
        results=[]
        for seat in [0,1]:
            part=[job for job in jobs[i::workers] if job[-1]==seat]
            if not part:
                continue
            config=dict(policies=[actor,actor],previews=[None,preview] if seat else [preview,None],brief=True)
            data=json.dumps(dict(config=config,teams=all_teams,jobs=part)).encode()
            out=subprocess.check_output(['node','tools/md_battles.cjs'],cwd=ROOT,input=data)
            block=[json.loads(x) for x in out.splitlines()]
            if [g['job'] for g in block]!=part:
                raise ValueError('missing games')
            results+=block
        return results
    scores={f:{tag:0 for tag in tags} for f in foes}
    with ThreadPoolExecutor(max_workers=workers) as executor:
        for block in executor.map(worker,range(workers)):
            for g in block:
                _,tag,f,key,seat=g['job']
                if not g['ended'] or g['retries'] or g['winner'] not in ('A','B'):
                    raise ValueError('Review incomplete or drawn game')
                scores[f][tag]+=int(g['winner']=='AB'[seat])
    totals={tag:sum(r[tag] for r in scores.values()) for tag in tags}
    overall={k:{t:r[t]+stress['by_event'][k][t] for t in tags} for k,r in main['by_event'].items()}
    report=dict(actor_sha256=sha(ACTOR),preview_sha256=sha(PREVIEW),seed=seed,opponents=len(foes),
                per_opponent=count,games=len(jobs),wins=totals,selected=tags[0],
                box_difference={t:compare_scores(overall,tags[0],t,64) for t in tags[1:]},
                challenge_difference={t:compare_scores(scores,tags[0],t,count) for t in tags[1:]},by_roster=scores)
    print(totals,report['challenge_difference'],flush=True)
    (WORK/'challenge.json').write_text(json.dumps(report,indent=2))


if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('mode',choices=['weights','challenge'])
    p.add_argument('--workers',type=int,default=6)
    args=p.parse_args()
    WORK.mkdir(parents=True,exist_ok=True)
    func=check_weights if args.mode=='weights' else challenge
    func(split()['holdout'],json.loads(ACTOR.read_bytes()),json.loads(PREVIEW.read_bytes()),args.workers)
