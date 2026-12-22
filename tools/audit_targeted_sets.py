"""Offline development diagnostic: public registration priors, synthetic snapshots.

No model weights, phone traces, hidden sheet, live interface, or future observations
are inputs. --requests writes only synthetic requests for audit_targeted_replies.cjs.
"""
import argparse
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path

from kirlia.engine.catalog import load_catalog
from kirlia.md_live import MDField

ROOT=Path(__file__).resolve().parents[1]
SIX=['regidrago','camerupt','torkoal','farigiraf','excadrill','tyranitar']
STATS=('hp','atk','def','spa','spd','spe')
def ident(x): return ''.join(c for c in x.lower() if c.isalnum())

def own(mon):
    data=json.loads((ROOT/'src/python/kirlia/resources/md-practice.json').read_text())
    row=next(s for s in data['sets'] if ident(s['name'])==mon)
    return {'species':mon,'item':ident(row['item']),'ability':ident(row['ability']),
            'nature':row['nature'],'moves':list(map(ident,row['moves'])),
            'evs':dict(zip(STATS,row['points']))}

def summarize(field,mon,rec,form,match):
    matches=field.candidates(mon,rec,SIX,form=form)
    return {'signature_count':len(matches),
            'matching_ranks':[i for i,c in enumerate(matches,1) if match(c)],
            'top_three':list(matches[:3]),
            'first_match':next((c for c in matches if match(c)),None)}

def count(field,mon,check):
    return sum(n for sig,partners,n in field.model['sheets'][mon] if check(sig,partners))

def row(mon,c,index,physical=False,consumed=False):
    # Mirror baseline sample points where no measured stat spread is available;
    # the changed registration keeps correlated item, nature and 4-move set.
    office='atk' if physical else 'spa'
    evs=({}, {'spe':32,office:32,'hp':2}, {'hp':32,office:32,'spd':2})[index]
    return {'species':mon,'ability':c['ability'],'item':None if consumed else c['item'],
            'nature':c['nature'],'moves':list(c['moves']),'evs':evs}

def make_requests(field):
    specs=[
      ('opening-scarf',1,['rillaboom','salamence'],['regidrago','farigiraf'],
       {},{},lambda c:c['item']=='choicescarf',
       {'terrain':{'id':'grassyterrain','remaining':[5,5]}},
       {'rillaboom':{'hp':1,'active_turns':0},'salamence':{'hp':1,'active_turns':0}},
       {'regidrago':{'hp':1,'active_turns':0,'boosts':{'atk':-1}},
        'farigiraf':{'hp':1,'active_turns':0,'boosts':{'atk':-1}}}),
      ('sand-tr-coverage',3,['heatran','primarina'],['tyranitar','farigiraf'],
       {'ability':'sandstream'},{'item':'sitrusberry','moves':['helpinghand','trickroom']},
       lambda c:c['item']=='tyranitarite' and 'highhorsepower' in c['moves'],
       {'terrain':{'id':'grassyterrain','remaining':[3,3]},'weather':{'id':'sandstorm','remaining':[4,4]},
        'trickroom':{'id':'trickroom','remaining':[4,4]}},
       {'heatran':{'hp':137/187,'active_turns':1},'primarina':{'hp':1,'active_turns':1}},
       {'tyranitar':{'hp':1,'active_turns':0},'farigiraf':{'hp':.19,'active_turns':2,'boosts':{'atk':-1},'item_active':False}})
    ]
    rows=[]
    for name,turn,ours,opps,rec1,rec2,target,fields,ownstate,oppstate in specs:
        c1=field.candidates(opps[0],rec1,SIX)
        c2=field.candidates(opps[1],rec2,SIX)
        alternative=next(r for r in c1 if target(r))
        worlds=[]
        for i in range(3):
            worlds.append({'own':[own(m) for m in ours],
                'opponent':[row(opps[0],c1[i],i,opps[0]=='tyranitar'),
                            row(opps[1],c2[i],i,consumed=name=='sand-tr-coverage')],
                'bench':{'own':[],'opponent':[]},'allow_mega':{'own':False,'opponent':name=='sand-tr-coverage'},
                'known_four':{'own':False,'opponent':False},'use_actor':False})
        variants=deepcopy(worlds)
        # Swap only the last world, without adding more simulation slots.
        variants[2]['opponent'][0]=row(opps[0],alternative,2,opps[0]=='tyranitar')
        ledger={'turn':turn,'field':fields,'pokemon':{'own':ownstate,'opponent':oppstate}}
        rows.append({'case':name,'alternative_rank':next(i for i,c in enumerate(c1,1) if c==alternative),
                     'baseline':{'joint':True,'depth':1,'scenarios':worlds,'ledger':ledger},
                     'alternative':{'joint':True,'depth':1,'scenarios':variants,'ledger':ledger}})
    return rows

def report(field):
    tyr=lambda c:'highhorsepower' in c['moves']
    scarf=lambda c:c['item']=='choicescarf'
    all_regs={m:field.counts[m] for m in ('regidrago','farigiraf','tyranitar')}
    return {'scope':'public prior counts and synthetic requests; no actual hidden registration or chosen reply established',
        'metadata':field.metadata(),'registrations':all_regs,
        'regidrago':{'dragon_energy':count(field,'regidrago',lambda s,p:'dragonenergy' in s),
          'scarf':count(field,'regidrago',lambda s,p:s[1]=='choicescarf'),
          'with_farigiraf':count(field,'regidrago',lambda s,p:'farigiraf' in p),
          'scarf_with_farigiraf':count(field,'regidrago',lambda s,p:'farigiraf' in p and s[1]=='choicescarf'),
          'initial':summarize(field,'regidrago',{},None,scarf)},
        'farigiraf':{'initial':summarize(field,'farigiraf',{},None,lambda c:'helpinghand' in c['moves'])},
        'tyranitar':{'high_horsepower':count(field,'tyranitar',lambda s,p:'highhorsepower' in s),
          'stone':count(field,'tyranitar',lambda s,p:s[1]=='tyranitarite'),
          'stone_and_hhp':count(field,'tyranitar',lambda s,p:s[1]=='tyranitarite' and 'highhorsepower' in s),
          'before_mega':summarize(field,'tyranitar',{'ability':'sandstream'},None,tyr),
          'confirmed_mega':summarize(field,'tyranitar',{'item':'tyranitarite','ability':'sandstream'},'tyranitarmega',tyr),
          'confirmed_mega_and_moves':summarize(field,'tyranitar',
            {'item':'tyranitarite','ability':'sandstream','moves':['highhorsepower','knockoff']},'tyranitarmega',tyr)}}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--requests',type=Path)
    args=p.parse_args()
    src=ROOT/'tests/fixtures/engine/sources.json'
    catalog=load_catalog(json.loads(src.read_text())['rules'],src)
    field=MDField(catalog)
    result=report(field)
    result['catalog_checksum']=catalog.checksum
    if args.requests:
        raw=json.dumps(make_requests(field),sort_keys=True,indent=2)+'\n'
        with args.requests.open('x') as f:f.write(raw)
        result['synthetic_requests_sha256']=sha256(raw.encode()).hexdigest()
    print(json.dumps(result,indent=2))
if __name__=='__main__':main()
