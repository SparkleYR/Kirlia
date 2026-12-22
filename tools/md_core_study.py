"""Confirm shortlisted spreads and test explicit lead pairs, including their best-scored back two."""
import json
from md_games import public_pool
from md_sp_study import WORK, CACHE, CORES, games, compare_scores, sha, BASE, ACTOR


def main():
    prior=json.loads((WORK/'sp.json').read_bytes())
    assert (sha(BASE),sha(ACTOR))==(prior['preview'],prior['actor'])
    latest=public_pool(cache=CACHE,sources=prior['sources'])
    allteams=public_pool()|latest
    pool={}
    for t in sorted((t for e in latest.values() for t in e),key=lambda t:t['place']):
        pool.setdefault(t['roster'],t)
    choices={k:prior['pastes'][k] for k in ['reference',*prior['fresh_deltas']]}
    fresh={k:pool[k] for k in prior['fresh']['wins']}
    repeated=games(fresh,choices,32,201223,False,extended=True)
    for k,row in repeated['wins'].items():
        if k not in prior['fresh']['dropped']:
            assert row==prior['fresh']['wins'][k],k
    report=dict(preview=sha(BASE),actor=sha(ACTOR),fresh=repeated)
    if not repeated['dropped']:
        report['deltas']={k:compare_scores(repeated['wins'],k,'reference',32) for k in prior['fresh_deltas']}
    opponents={}
    forced={}
    sets=sorted((t for e in allteams.values() for t in e),key=lambda t:(t['place'],-t['size']))
    for core in CORES:
        used=set()
        for team in sets:
            roster=team['roster']
            if roster in used or not set(core.split())<=set(roster.split('/')):
                continue
            key=core+'|'+roster
            opponents[key]=team
            forced[key]=core.split()
            used.add(roster)
            if len(used)==6:break
    report['sources']={k:dict(event=v['event'],place=v['place']) for k,v in opponents.items()}
    test=games(opponents,{'reference':choices['reference']},32,451229,False,forced=forced,extended=True)
    report['forced']=test
    report['summary']={}
    for core in CORES:
        keys=[k for k in opponents if k.split('|')[0]==core]
        report['summary'][core]=[sum(test['wins'][k]['reference'] for k in keys),sum(32-test['dropped'][k] for k in keys)]
    print(report['summary'])
    (WORK/'cores.json').write_text(json.dumps(report,indent=2))


if __name__=='__main__':
    main()
