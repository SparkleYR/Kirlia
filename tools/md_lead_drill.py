"""Test answers to two troublesome leads. Split six rosters before choosing an answer."""
from itertools import combinations
import json
from md_sp_study import CACHE, WORK, games, public_pool

def main():
    prior=json.loads((WORK/'sp.json').read_bytes())
    study=json.loads((WORK/'cores.json').read_bytes())
    events=public_pool()|public_pool(cache=CACHE,sources=prior['sources'])
    paste=prior['pastes']['reference']
    choices={' '.join(p):paste for p in combinations('salamence incineroar rillaboom heatran primarina sneasler'.split(),2)}
    def scores(test):
        assert not test['invalid'] and not test['ties']
        return {tag:sum(r[tag] for r in test['wins'].values()) for tag in next(iter(test['wins'].values()))}
    result={}
    for core in ['pelipper archaludon','whimsicott regidrago']:
        foes={}
        for k,s in study['sources'].items():
            if not k.startswith(core+'|'):continue
            foes[k]=next(t for t in events[s['event']] if t['place']==s['place'] and t['roster']==k.split('|')[1])
        assert len(foes)==6
        fit=dict(list(foes.items())[::2])
        test={k:v for k,v in foes.items() if k not in fit}
        fixed={k:core.split() for k in foes}
        forced={tag:tag.split() for tag in choices}
        sweep=games(fit,{**choices,'default':paste},16,801991,False,forced=forced|fixed,extended=True)
        totals=scores(sweep)
        best=max(choices,key=lambda t:totals[t])
        pair={'default':paste,best:paste}
        fixed_check=games(test,pair,32,801992,False,forced=forced|fixed,extended=True)
        natural=games(test,pair,32,801993,False,forced=forced,extended=True)
        result[core]=dict(best=best,fit=sweep,fixed=fixed_check,normal=natural)
        print(core,best,scores(fixed_check),scores(natural),flush=True)
    (WORK/'drill.json').write_text(json.dumps(result,indent=2))

if __name__=='__main__':
    main()
