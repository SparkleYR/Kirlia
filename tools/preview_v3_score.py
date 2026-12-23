"""Closed-sheet preview experiment. Inputs are six visible species and our own registration."""
from collections import Counter
import numpy as np
from kirlia.advisor import identifier
from preview_stress_trial import resolved
from robust_preview_score import damage_grid, payoff, PLANS, GUARD


def observed(field, mon, visible):
    rows = list(field.candidates(mon, {}, visible))
    if rows:
        return rows[:12], False
    counts = Counter()
    for signature, partners, n in list(field.model['sheets'].get(mon, ()))+list(field.top_rows.get(mon, ())):
        counts[tuple(signature)] += n
    return [dict(ability=s[0],item=s[1],nature=s[2],moves=list(s[3:]))
            for s,_ in counts.most_common(12)], True


def catalog_stress(a, mon):
    spec=a.data['species'][mon]; types=spec['types']; pool=a.legal_moves(mon,spec['learnset'])
    def rank(m):
        move=a.data['moves'][m]; cat=move.get('category'); bp=move.get('basePower',0)
        # Status and unusual (charge, self-KO, low-accuracy) moves are not the
        # first choice for a missing set. This is not a claim about its usage.
        atk=spec['baseStats']['atk' if cat=='Physical' else 'spa']
        return (cat!='Status' and 50<=bp<=120, move.get('type') in types, atk*min(bp,120),m)
    moves=sorted(pool,key=rank,reverse=True)[:4]
    if 'protect' in pool and 'protect' not in moves and len(moves)==4:moves[-1]='protect'
    return dict(ability=identifier(next(iter(spec['abilities'].values()))),item='',nature='serious',moves=moves)


def points(a, mon, moves, style):
    physical=sum(a.data['moves'][m].get('category')=='Physical' for m in moves)
    special=sum(a.data['moves'][m].get('category')=='Special' for m in moves)
    s=a.data['species'][mon]['baseStats']
    offense='atk' if physical>special or (physical==special and s['atk']>=s['spa']) else 'spa'
    if style=='wall': return {'hp':32,offense:32,'spe':2}
    return {'hp':2,offense:32,'spe':32}


def worlds(a, field, visible, validate):
    candidates={m:observed(field,m,visible) for m in visible}
    result=[]; rare=sum(int(q[1]) for q in candidates.values()); synthetics=[]
    for style in ('top','fast','wall'):
        used=set(); raw={}; synthetic=0
        # Constrained rare members first; preserve true slot order below.
        for mon in sorted(visible,key=lambda m:(len(candidates[m][0]),m)):
            pool=[]
            for rank,r in enumerate(candidates[mon][0]+[catalog_stress(a,mon)]):
                item=identifier(r.get('item'));moves=a.legal_moves(mon,r['moves'])
                if (item and item in used) or len(moves)!=4:continue
                row=dict(species=mon,nature=r['nature'],ability=r['ability'],moves=moves,item=item,
                         level=50,evs=points(a,mon,moves,style))
                stats=resolved(a,row,mon)['stats']
                key=(stats['spe'],) if style=='fast' else ((bool(GUARD.intersection(moves)),stats['def']+stats['spd']) if style=='wall' else ())
                # Never choose synthetic ahead of a compatible observed signature.
                is_synthetic=rank==len(candidates[mon][0])
                pool.append(((not is_synthetic,*key,-rank),row,is_synthetic))
            if not pool:return None,{}
            _,row,artificial=max(pool,key=lambda p:p[0]);used.add(row['item']);raw[mon]=row;synthetic+=artificial
        team=[raw[m] for m in visible]
        if not validate(team)['valid']:return None,{}
        result.append(team);synthetics.append(synthetic)
    return result,dict(sparse_species=rare,synthetic_by_world=synthetics)


def single_mega(a,team):
    out=[]; consumed=False
    stones={identifier(s.get('requiredItem')) for s in a.data['species'].values() if s.get('isMega') and s.get('requiredItem')}
    for row in team:
        q=row
        if identifier(row['item']) in stones:
            if consumed:q={**row,'item':''}
            consumed=True
        out.append(resolved(a,q,row['species']))
    return out


def score(tables):
    v=np.stack(tables)
    # Within each information state, measure downside and opportunity cost.
    regret=v.max(axis=1,keepdims=True)-v
    return (.5*np.quantile(v,.25,axis=2)-.5*np.quantile(regret,.75,axis=2)).mean(axis=0)


def select(a,field,own,visible,validate):
    worlds_,metadata=worlds(a,field,visible,validate)
    if not worlds_:return {'unsupported':True}
    op=single_mega(a,own);tables=[]
    for team in worlds_:
        fp=single_mega(a,team);x,y=damage_grid(a,op,fp)
        tables.append(payoff(x,y,op,fp))
    p,q=PLANS[int(np.argmax(score(tables)))]
    return dict(command=[own[i]['species'] for i in (*p,*q)],scored_cells=24300,plans=90,**metadata)
