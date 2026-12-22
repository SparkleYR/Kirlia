"""Paired terminal outcomes by opposing roster. Never count a cutoff as a result."""
import argparse
from collections import Counter,defaultdict
import gzip
import json
import numpy as np
from md_games import OUT


def score(directory):
    meta=json.loads((directory/'manifest.json').read_bytes())
    cfg=meta['config']
    if cfg['mode']!='box':
        raise ValueError('box study required')
    teams=meta['teams']
    records=defaultdict(dict)
    n=turns=retries=decisions=changes=0
    brought=defaultdict(Counter)
    plans=defaultdict(dict)
    for i in range(cfg['workers']):
        with gzip.open(directory/f'games-{i}.jsonl.gz') as stream:
            for raw in stream:
                game=json.loads(raw)
                group,x,y,seed,side=game['job']
                draw=game['winner']=='' and '|tie' in game['log']
                won=game['winner'] in ('A','B') and '|win|'+game['winner'] in game['log']
                if group!='box' or not game['ended'] or not (draw or won):
                    raise ValueError('Study incomplete. Inspect before comparing.')
                if cfg.get('actor_sha256'):
                    for d,c,_ in game['stats']:
                        decisions+=d
                        changes+=c
                candidate=teams[x]['name']
                pair=(y,seed,side)
                if pair in records[candidate]:
                    raise ValueError('duplicate game')
                win=game['winner']=='AB'[side]
                records[candidate][pair]=.5 if draw else int(win)
                if cfg.get('preview_sha256'):
                    for order in game['order']:
                        if len(order)!=4 or len(set(order))!=4 or not set(order)<=set('123456'):
                            raise ValueError('illegal preview')
                    plan=game['order'][side]
                    if plans[candidate].setdefault(y,plan)!=plan:
                        raise ValueError('preview should depend only on the matchup')
                for slot in game['order'][side]:
                    name=teams[x]['paste'].split('\n\n')[int(slot)-1].split(' @')[0]
                    brought[candidate][name]+=1
                n+=1
                turns+=game['turns']
                retries+=game['retries']
    keys=sorted(records['salamence'])
    foes=sorted({key[0] for key in keys})
    if any(sorted(rows)!=keys for rows in records.values()) or len(keys)!=len(foes)*cfg['count']:
        raise ValueError('unpaired games')
    result=dict(games=n,mean_turns=turns/n,default_commands=retries,config=cfg,opponents=len(foes),
                teams={},comparisons={},by_event={teams[k]['event']:dict(name=teams[k]['name'],roster=teams[k]['roster']) for k in foes})
    result.update(decisions=decisions,non_heuristic=changes)
    rng=np.random.default_rng(181226)
    samples=rng.integers(len(foes),size=(10000,len(foes)))
    for name,rows in records.items():
        scores={k:sum(value for (foe,_,_),value in rows.items() if foe==k) for k in foes}
        for k in foes:
            result['by_event'][teams[k]['event']][name]=scores[k]
        result['teams'][name]=dict(wins=sum(v==1 for v in rows.values()),ties=sum(v==.5 for v in rows.values()),
                                   points=sum(scores.values()),games=len(rows),brought=brought[name])
        if cfg.get('preview_sha256'):
            result['teams'][name]['plans']={teams[k]['event']:plans[name][k] for k in foes}
    for name in records:
        if name=='salamence':
            continue
        diffs=np.array([(r['salamence']-r[name])/cfg['count'] for r in result['by_event'].values()])
        lo,hi=np.quantile(diffs[samples].mean(axis=1),[.025,.975])
        result['comparisons'][name]=dict(salamence_minus_candidate=round(float(diffs.mean()),5),
            interval=[round(float(lo),5),round(float(hi),5)],higher=int(sum(diffs>0)),lower=int(sum(diffs<0)))
    return result


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('run')
    args=ap.parse_args()
    folder=OUT/args.run
    report=score(folder)
    (folder/'paired.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    print(report['games'],report['mean_turns'],report['default_commands'])
    for name,row in sorted(report['teams'].items(),key=lambda pair:-pair[1]['wins']):
        print(name,row['wins'],row['games'], report['comparisons'].get(name,{}).get('interval'))
