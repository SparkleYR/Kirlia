"""Offline-only, bounded closed-preview challenger. No live entry point calls it.

Frozen selection: stock top nine legal plans plus the highest frozen-policy plan
for each distinct lead (<=24). Stock scores receive a conditional early-pressure
penalty (0.85 worst lead pair + 0.35 mean of pair maxima). Each pair considers
its three highest ranked published set signatures plus one supported Scarf
 and Helping Hand signature per member (maximum five), one legal max-speed/
offense hypothetical allocation per signature. No estimated opponent win
probabilities, observed hidden builds, or outcome labels. No simulator choices.
The outer experiment owns the absolute 5s watchdog and identical fallback.
"""
import argparse
from itertools import combinations, product
import json
from math import floor
from pathlib import Path
from statistics import mean
import sys
from time import perf_counter
from types import SimpleNamespace

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.advisor import LiveAdvisor, identifier
from kirlia.engine.catalog import load_catalog
from kirlia.md_live import MDField
from kirlia.preview_validation import validate_preview
from kirlia.simulator.client import SimulatorClient, MD_FORMAT

PROTOCOL='preview-stress-v1'
SPREAD={'allAdjacentFoes','allAdjacent'}
SINGLE={'normal','any','randomNormal','adjacentFoe'}
IMMUNE={'Fire':{'flashfire','wellbakedbody'},'Ground':{'levitate','eartheater'},
 'Water':{'waterabsorb','stormdrain','dryskin'},'Electric':{'voltabsorb','lightningrod','motordrive'},
 'Grass':{'sapsipper'}}
POWER_ABILITIES={'dragonsmaw':('Dragon',1.5),'transistor':('Electric',1.3),
 'steelworker':('Steel',1.5),'rockypayload':('Rock',1.5),'waterbubble':('Water',2.)}
MAX_SIGNATURES=5

def select_signatures(rows):
    chosen=list(rows[:3])
    for condition in (lambda r:r.get('item')=='choicescarf',lambda r:'helpinghand' in r.get('moves',())):
        extra=next((r for r in rows if condition(r)),None)
        if extra is not None and extra not in chosen:chosen.append(extra)
    assert len(chosen)<=MAX_SIGNATURES
    return chosen

def ms(t):return round((perf_counter()-t)*1000,3)

def resolved(advisor,row,mon,max_offense=False):
    base=advisor.data['species'][mon];item=identifier(row.get('item'))
    megas=[x for x in advisor.data['species'].values() if item and x.get('isMega')
           and x.get('baseSpecies')==base['name'] and identifier(x.get('requiredItem'))==item]
    if len(megas)==1:base=megas[0]
    nature=advisor.data['natures'].get(identifier(row.get('nature')), {})
    ability=identifier(row.get('ability'))
    if len(megas)==1 and len(base['abilities'])==1:ability=identifier(next(iter(base['abilities'].values())))
    points=row.get('evs',{})
    if max_offense:
        # Each attacking category has its own valid 66-point stress witness.
        # Never represent two maximized offense stats as a single real build.
        points={'hp':2,'atk':32,'spa':32,'spe':32}
    stats={}
    for k,val in base['baseStats'].items():
        stats[k]=int(val+(75 if k=='hp' else 20)+points.get(k,0))
        if k!='hp':
            stats[k]=floor(stats[k]*(1.1 if nature.get('plus')==k else .9 if nature.get('minus')==k else 1))
    if item=='choicescarf':stats['spe']=floor(stats['spe']*1.5)
    if item=='assaultvest':stats['spd']=floor(stats['spd']*1.5)
    return dict(mon=mon,types=base['types'],stats=stats,ability=ability,item=item,moves=row.get('moves',[]))

def damage_ratio(advisor,src,dst,move,hh=False):
    """Conservative single upper-roll static formula proxy, not exact simulator damage."""
    m=advisor.data['moves'][move];typ=m['type'];cat=m['category']
    if cat not in ('Physical','Special') or m.get('basePower',0)<60:return 0.
    if m.get('target') not in SINGLE|SPREAD:return 0.
    if dst['ability'] in IMMUNE.get(typ,set()):return 0.
    eff=1.
    for t in dst['types']:
        code=advisor.data['type_chart'][identifier(t)]['damage_taken'].get(typ,0)
        eff*= {0:1.,1:2.,2:.5,3:0.}.get(code,1.)
    if not eff:return 0.
    a='atk' if cat=='Physical' else 'spa';d='def' if cat=='Physical' else 'spd'
    attack=src['stats'][a]
    if (cat=='Physical' and src['item']=='choiceband' or cat=='Special' and src['item']=='choicespecs'):
        attack*=1.5
    if cat=='Physical' and src['ability'] in ('hugepower','purepower'):attack*=2.
    # Explicit static multipliers; not full battle mechanics. Field-dependent
    # typing/power, redirection, speed weather and damage modifiers are omitted.
    st=2. if typ in src['types'] and src['ability']=='adaptability' else 1.5 if typ in src['types'] else 1.
    boost=POWER_ABILITIES.get(src['ability'])
    ability_mult=boost[1] if boost and boost[0]==typ else 1.
    if src['ability']=='technician' and m['basePower']<=60:ability_mult*=1.5
    power=m['basePower']*(1.5 if hh else 1.)
    spread=.75 if m['target'] in SPREAD else 1.
    raw=(floor(floor(22*power*attack/max(1,dst['stats'][d]))/50)+2)*st*spread*eff*ability_mult
    return raw/dst['stats']['hp']

def early_pressure(advisor,src,lead,partner=None):
    values=[]
    for move in src['moves']:
        info=advisor.data['moves'].get(move,{})
        if info.get('category') not in ('Physical','Special') or info.get('target') not in SINGLE|SPREAD:continue
        hh=bool(partner and 'helpinghand' in partner['moves'])
        for help_ in (False,True) if hh else (False,):
            impacts=[]
            for dst in lead:
                # Strict speed edge or positive priority; anti-priority abilities
                # on either own active block ordinary targeted priority.
                prio=info.get('priority',0)
                if prio>0 and any(t['ability'] in {'armortail','dazzling','queenlymajesty'} for t in lead):continue
                if prio<0 or prio==0 and src['stats']['spe']<=dst['stats']['spe']:continue
                ratio=damage_ratio(advisor,src,dst,move,help_)
                cost=2*max(0.,min(1.,ratio)-.55)+(1. if ratio>=1 else 0.)
                impacts.append(cost)
            if impacts:values.append(sum(impacts) if info['target'] in SPREAD else max(impacts))
    return max(values,default=0.)

def stress_scores(advisor,field,sets,foe):
    own={s['species']:resolved(advisor,s,s['species']) for s in sets}
    profiles={}
    for m in foe:
        rows=select_signatures(field.candidates(m,{},foe))
        profiles[m]=[resolved(advisor,r,m,max_offense=True) for r in rows]
    pairs=list(combinations(foe,2))
    scores={}
    for a,b in combinations(own,2):
        lead=[own[a],own[b]]
        risks=[]
        for x,y in pairs:
            # One chosen coordinated attacker + partner support; do not add
            # simultaneous independent hypothetical attacks or select hidden sets.
            # Unknown/sparse signatures are not invented: stock remains fallback.
            maxima=[max(early_pressure(advisor,one,lead,two),
                        early_pressure(advisor,two,lead,one))
                    for one,two in product(profiles[x],profiles[y])]
            if not maxima:
                # A known source alone can still threaten, without assuming support.
                maxima=[early_pressure(advisor,p,lead) for p in profiles[x]+profiles[y]]
            if maxima:risks.append(max(maxima))
        scores[frozenset((a,b))]=.85*max(risks,default=0.)+.35*(mean(risks) if risks else 0.)
    return scores

class PreviewStressTrial:
    def __init__(self,client,db,sources):
        catalog=load_catalog(json.loads(sources.read_text())['rules'],sources)
        self.field=MDField(catalog);self.client=client
        self.a=LiveAdvisor(db)
        self.a.planner=SimpleNamespace(client=client,tournaments=self.field)
        status=client.request('policy-status')
        if not status['ready']:raise ValueError('Frozen preview policy unavailable')

    def evaluate(self, own, foe, arm):
        start=perf_counter();a=self.a
        if arm not in ('baseline','challenger'):raise ValueError('unknown arm')
        if len(own)!=6 or len(set(foe))!=6:raise ValueError('Six own and visible opposing registrations required')
        a.reset();a.configure(dict(own_team=own),persist_team=False)
        if len(set(a.own_team))!=6 or not set(foe)<=a.data['species'].keys():raise ValueError('Invalid preview registration')
        sets=[dict(species=m,**{k:a.known['own'][m].get(k) for k in ('item','ability','nature','evs','moves')}) for m in a.own_team]
        if any(not s['ability'] or not s['nature'] or len(s['moves'] or [])!=4 or s['evs'] is None for s in sets):raise ValueError('Incomplete own set')
        t=perf_counter()
        raw=self.client.request('policy-preview',own=sets,foe=foe,include_all=True)
        policy_ms=ms(t);t=perf_counter()
        all_plans=list(raw.get('all_plans',raw['alternatives']))
        result=validate_preview(a,foe,dict(raw))
        stock=result['recommended'];chosen=stock;stress_ms=0.;candidate_count=1
        stock_ms=ms(t);t=perf_counter()
        if arm=='challenger':
            shortlist=list(result['alternatives'])+list(result['tactical_validation']['rejected'])
            best_by_lead={}
            for r in sorted(all_plans,key=lambda v:-v['expected_score']):
                best_by_lead.setdefault(frozenset(r['lead']),r)
            keys={tuple(r['command']) for r in shortlist}
            for r in best_by_lead.values():
                if tuple(r['command']) not in keys:
                    trial={**raw,'recommended':r,'alternatives':[r],'all_plans':[r]}
                    shortlist.append(validate_preview(a,foe,trial)['recommended'])
            candidate_count=len(shortlist)
            if candidate_count>24:raise ValueError('Candidate cap exceeded')
            pressure=stress_scores(a,self.field,sets,foe)
            # First member retains ties; reserve order is stock-ranked, not
            # falsely credited with blocking an attack aimed at an active lead.
            chosen=max(shortlist,key=lambda r:r['expected_score']-pressure[frozenset(r['lead'])])
            stress_ms=ms(t)
        command=chosen['command']
        if len(command)!=4 or len(set(command))!=4 or not set(command)<=set(a.own_team):
            raise ValueError('Invalid selected command')
        return dict(command=command,lead=chosen['lead'],reserve=chosen['reserve'],nodes=0,
          phase_ms=dict(policy=policy_ms,stock_risk=stock_ms,stress=stress_ms,total=ms(start)),
          fallback=None,candidate_count=candidate_count,changed=command!=stock['command'])

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--serve',action='store_true',required=True)
    p.add_argument('--database',type=Path,default=ROOT/'out/champions-md.db')
    p.add_argument('--sources',type=Path,default=ROOT/'tests/fixtures/engine/sources.json')
    p.add_argument('--simulator',type=Path)
    args=p.parse_args()
    with SimulatorClient(args.simulator,format=MD_FORMAT,timeout=5) as client:
        trial=PreviewStressTrial(client,args.database,args.sources)
        print(json.dumps(dict(ready=True,protocol=PROTOCOL)),flush=True)
        for line in sys.stdin:
            request_id=None
            try:
                r=json.loads(line);request_id=r.get('request_id')
                if set(r)-{'own','foe','arm','request_id'}:raise ValueError('Only public preview fields allowed')
                result=trial.evaluate(r['own'],r['foe'],r['arm'])
                print(json.dumps(dict(request_id=request_id,**result),allow_nan=False),flush=True)
            except Exception as e:
                # Parent chooses identical first-legal fallback; no divergent hidden policy.
                print(json.dumps(dict(request_id=request_id,error=type(e).__name__,nodes=0,fallback='unavailable')),flush=True)
if __name__=='__main__':main()
