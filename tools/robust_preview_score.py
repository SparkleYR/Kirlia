"""Closed practice preview proxy: 90 plans vs 90 opponent partitions.
Public signature worlds and a cached pair-payoff table. No device or execution
input. Offline research only, not exact simulated turn utility.
"""
from itertools import combinations
import numpy as np
from tournament_preview_coherent import resolved, damage_ratio
from preview_stress_trial import select_signatures

GUARD={'protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','obstruct'}
PIVOT={'partingshot','uturn','voltswitch','flipturn'}
PAIRS=list(combinations(range(6),2))
INDEX={p:i for i,p in enumerate(PAIRS)}
PLANS=[(p,q) for p in PAIRS for q in PAIRS if not set(p)&set(q)]
LEAD=np.array([INDEX[p] for p,q in PLANS])
RESERVE=np.array([INDEX[q] for p,q in PLANS])
SWAP=np.array([[INDEX[tuple(sorted((p[1-i],r)))] for i in (0,1) for r in q] for p,q in PLANS])
# These are slots of non-switching allies in the *new sorted pair*.
STAY=np.array([[tuple(sorted((p[1-i],r))).index(p[1-i]) for i in (0,1) for r in q] for p,q in PLANS])


def damage_grid(a,own,foe):
    def contact(src,dst,partner):
        vals=[]
        for m in src['moves']:
            info=a.data['moves'].get(m,{})
            if info.get('category') not in ('Physical','Special'):continue
            if info.get('priority',0)>0 and any(x['ability'] in {'armortail','dazzling','queenlymajesty'} for x in (dst,partner)):
                continue
            d=min(1.5,damage_ratio(a,src,dst,m))
            if d>0:vals.append((d,info.get('priority',0)))
        return max(vals,default=(0,0))
    # Anti-priority support depends on the specific *active* pair. Store both
    # own and foe contact before calculating projected ability to execute.
    def raw(aa,bb):
        grid=np.zeros((15,15,2,2,2))
        memo={}
        for i,p in enumerate(PAIRS):
            for j,q in enumerate(PAIRS):
                for k,m in enumerate(p):
                    for l,n in enumerate(q):
                        k0=(m,n,bb[q[1-l]]['ability'] in {'armortail','dazzling','queenlymajesty'})
                        if k0 not in memo:memo[k0]=contact(aa[m],bb[n],bb[q[1-l]])
                        grid[i,j,k,l]=memo[k0]
        return grid
    x=raw(own,foe);y=raw(foe,own)
    # Higher priority or speed reduces danger from forecasted contact, but
    # isn't a guarantee. This proxy assumes neither hidden exact speed nor
    # bonus same-priority speed ties.
    def effective(raw,reverse,aa,bb):
        v=raw[...,0].copy()
        for i,p in enumerate(PAIRS):
            for j,q in enumerate(PAIRS):
                for k,m in enumerate(p):
                    incoming=sum(reverse[j,i,:,k,0])
                    for l,n in enumerate(q):
                        ahead=raw[i,j,k,l,1]>reverse[j,i,l,k,1] or (
                            raw[i,j,k,l,1]==reverse[j,i,l,k,1] and aa[m]['stats']['spe']>bb[n]['stats']['spe'])
                        if not ahead:v[i,j,k,l]*=max(.18,1-min(.82,.4*incoming))
        return v
    return effective(x,y,own,foe),effective(y,x,foe,own)


def pressure(matrix):
    """Two attackers, two targets; capped concentrated damage counts once."""
    return np.maximum.reduce((np.minimum(1,matrix[...,0,0]+matrix[...,1,0]),
       np.minimum(1,matrix[...,0,1]+matrix[...,1,1]),
       np.minimum(1,matrix[...,0,0])+np.minimum(1,matrix[...,1,1]),
       np.minimum(1,matrix[...,0,1])+np.minimum(1,matrix[...,1,0])))


def payoff(x,y,own,foe):
    # Tables use own-pair, opposing-pair indexing.
    b=y.transpose(1,0,3,2)
    aggressive=pressure(x)-pressure(y).T
    # Guarding consumes the guard actor's attack. The opposing side can
    # redirect its attacks to the unguarded partner, optimistic adaptation.
    og=np.full((15,15),-np.inf);fg=np.full((15,15),np.inf)
    for k in (0,1):
        guard_own=np.array([bool(GUARD&set(own[p[k]]['moves'])) for p in PAIRS])
        guard_foe=np.array([bool(GUARD&set(foe[p[k]]['moves'])) for p in PAIRS])
        own_guard=np.minimum(1,np.max(x[:,:,1-k,:],axis=-1))-np.minimum(1,np.sum(b[:,:,1-k,:],axis=-1))
        foe_guard=np.minimum(1,np.sum(x[:,:,:,1-k],axis=-1))-np.minimum(1,np.max(b[:,:,:,1-k],axis=-1))
        og=np.maximum(og,np.where(guard_own[:,None],own_guard,-np.inf))
        fg=np.minimum(fg,np.where(guard_foe[None,:],foe_guard,np.inf))
    base=aggressive[LEAD[:,None],LEAD[None,:]]
    # Exploitability: opponent can guard or substitute one of its actual
    # hypothetical reserves, sacrificing that slot's own attack.
    enemy_floor=np.minimum(base,fg[LEAD[:,None],LEAD[None,:]])
    own_ceiling=np.maximum(base,og[LEAD[:,None],LEAD[None,:]])
    for k in range(4):
        xx=x[LEAD[:,None],SWAP[None,:,k]]
        bb=b[LEAD[:,None],SWAP[None,:,k]]
        # B indexed by own target, opponent attacker.
        enemy_stationary=np.take_along_axis(bb,np.broadcast_to(STAY[None,:,k,None,None],(90,90,2,1)),axis=-1).squeeze(-1)
        enemy_floor=np.minimum(enemy_floor,pressure(xx)-np.minimum(1,np.max(enemy_stationary,axis=-1)))
        xx=x[SWAP[:,None,k],LEAD[None,:]]
        bb=b[SWAP[:,None,k],LEAD[None,:]]
        own_stationary=np.take_along_axis(xx,np.broadcast_to(STAY[:,None,k,None,None],(90,90,1,2)),axis=-2).squeeze(-2)
        own_ceiling=np.maximum(own_ceiling,np.minimum(1,np.max(own_stationary,axis=-1))-pressure(bb.transpose(0,1,3,2)))
    # Backline-vs-backline and cross coverage: enemies genuinely brought
    # matter, not hypothetical all-six presence. Value later pressure
    # conservatively; never assume both switch or both guard simultaneously.
    reserve=aggressive[RESERVE[:,None],RESERVE[None,:]]
    cross=.5*(aggressive[RESERVE[:,None],LEAD[None,:]]+aggressive[LEAD[:,None],RESERVE[None,:]])
    return .30*base+.40*enemy_floor+.10*own_ceiling+.12*reserve+.08*cross


def select_robust(a,field,own,visible):
    ownp=[resolved(a,s,s['species']) for s in own]
    profiles=[[resolved(a,r,m,max_offense=True) for r in select_signatures(field.candidates(m,{},visible))] for m in visible]
    if any(not p for p in profiles):
        return {'unsupported':True,'missing_signatures':[m for m,p in zip(visible,profiles) if not p]}
    # Three deliberately unweighted, legal-set-signature proxies. No
    # independent item allocation guarantee (the world is a stress panel,
    # not a asserted jointly legal hidden team).
    worlds=[
      [p[0] for p in profiles],
      [max(p,key=lambda q:q['stats']['spe']) for p in profiles],
      [max(p,key=lambda q:(bool(GUARD&set(q['moves'])),bool(PIVOT&set(q['moves'])))) for p in profiles]
    ]
    tables=[]
    for world in worlds:
        x,y=damage_grid(a,ownp,world)
        tables.append(payoff(x,y,ownp,world))
    values=np.concatenate(tables,axis=1)
    # Absolute lower-quartile and mean, not fit weights on prior outcome.
    result=.60*np.quantile(values,.25,axis=1)+.40*values.mean(axis=1)
    best=int(np.argmax(result));p,q=PLANS[best]
    return {'command':[own[i]['species'] for i in (*p,*q)],'plans':90,'opposing_partitions':90,
            'hypothesis_worlds':3,'distinct_worlds':len({tuple((q['mon'],q['item'],q['ability'],tuple(q['moves']),tuple(q['stats'].items())) for q in world) for world in worlds}),
            'scored_cells':int(values.size),'score':float(result[best])}
