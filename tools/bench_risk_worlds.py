"""EXPERIMENTAL OFFLINE ONLY: bounded alternate compatible registration world.

Same JSONL contract as bench_frozen_bundle --scenarios-only. The stock production
forecast is built first, then at most one active foe registration in its final
world is replaced. No live defaults, hidden sheets, extra worlds or model edits.
"""
import argparse
from contextlib import nullcontext
from copy import deepcopy
import json
from pathlib import Path
import sys
import time
from subprocess import TimeoutExpired

from kirlia.advisor import identifier
from kirlia.form_identity import registered_source
from kirlia.md_live import MDAdvisor
from kirlia.simulator.client import MD_FORMAT, SimulatorClient
try:
    from tools.bench_frozen_bundle import evaluate
except ModuleNotFoundError:
    from bench_frozen_bundle import evaluate

MAX_SIGNATURES=32
DYNAMIC_SPEED={'swiftswim','chlorophyll','sandrush','slushrush','surgesurfer','unburden','quickfeet','slowstart','protosynthesis','quarkdrive'}

def stat(advisor,row,key):
    value=advisor.data['species'][row['species']]['baseStats'][key]+(75 if key=='hp' else 20)+row.get('evs',{}).get(key,0)
    nature=advisor.data['natures'].get(identifier(row.get('nature') or 'serious'),{})
    return int(value*(1.1 if nature.get('plus')==key else .9 if nature.get('minus')==key else 1))

def active(effect):
    return bool(effect and any(x>0 for x in effect.get('remaining',[1]) if isinstance(x,(int,float))))

def speed(advisor,row,side,state):
    observed=state.get('pokemon',{}).get(side,{}).get(row['species'],{})
    if row.get('ability') in DYNAMIC_SPEED or observed.get('volatiles',{}).get('slowstart'):
        return None
    n=stat(advisor,row,'spe')
    boost=observed.get('boosts',{}).get('spe',0)
    n=int(n*(2+max(0,boost))/(2-min(0,boost)))
    if row.get('item')=='choicescarf':n=int(n*1.5)
    if observed.get('status')=='par':n//=2
    if active(state.get('sides',{}).get(side,{}).get('tailwind')):n*=2
    return n

def damaging(advisor,row,move):
    m=advisor.data['moves'].get(move,{})
    return m.get('category') in ('Physical','Special') and m.get('basePower',0)>=60 and m.get('priority',0)==0 and row.get('move_pp',{}).get(move)!=0

def risk(advisor,worlds,row,new,state,slot):
    # Candidate scoring is a cheap pre-simulator screen, not a damage estimate
    # or probability. Clone no battles and bound the examined signatures.
    # Speed claim requires a strict ordering flip attributable to Scarf with
    # otherwise identical hypothetical points/nature, not a guessed tie.
    baseline=[w['opponent'][slot] for w in worlds]
    if new.get('item')=='choicescarf' and all(r.get('item')!='choicescarf' for r in baseline):
        if any(damaging(advisor,new,m) for m in new['moves']):
            actual=speed(advisor,new,'opponent',state)
            normal=speed(advisor,{**new,'item':None},'opponent',state)
            if actual is not None and normal is not None:
                for target in worlds[-1]['own']:
                    theirs=speed(advisor,target,'own',state)
                    known_speeds=[speed(advisor,w['opponent'][slot],'opponent',state) for w in worlds]
                    if theirs is None or any(x is None for x in known_speeds):continue
                    if normal < theirs < actual and max(known_speeds)<theirs:
                        # TR reverses the order, but a strict speed relation
                        # still flips. Record direction without assuming benefit.
                        return ('scarf_order_flip',1.0+min(.4,(actual-theirs)/max(1,theirs)))
    # Identify *unrepresented* high-impact super-effective attacks against
    # currently active species. Ignore variable-power moves and depleted PP.
    omitted=set(new['moves'])-{m for r in baseline for m in r['moves']}
    best=0
    for m in omitted:
        if not damaging(advisor,new,m):continue
        move=advisor.data['moves'][m]
        category='atk' if move['category']=='Physical' else 'spa'
        defense='def' if category=='atk' else 'spd'
        attack_type=move['type']
        source_species=advisor.data['species'][new['species']]
        for target in worlds[-1]['own']:
            target_species=advisor.data['species'][target['species']]
            eff=advisor.effectiveness(attack_type,target_species)
            if eff<2:continue
            # Exclude common immunities before scoring. Other mechanics
            # (Protect, berries, weather, activation, spread, positioning)
            # are intentionally left to the bounded simulator.
            if attack_type=='Ground' and target.get('ability') in ('levitate','eartheater'):continue
            if attack_type=='Fire' and target.get('ability') in ('flashfire','wellbakedbody'):continue
            if attack_type=='Water' and target.get('ability') in ('waterabsorb','stormdrain','dryskin'):continue
            if attack_type=='Electric' and target.get('ability') in ('voltabsorb','lightningrod','motordrive'):continue
            stab=1.5 if attack_type in source_species['types'] else 1
            hp=state.get('pokemon',{}).get('own',{}).get(target['species'],{}).get('hp')
            if not isinstance(hp,(float,int)) or hp<=0:continue
            proxy=(2+.44*move['basePower']*stat(advisor,new,category)/max(1,stat(advisor,target,defense)))*eff*stab
            ratio=proxy/max(1,stat(advisor,target,'hp')*hp)
            if ratio>=.65:
                best=max(best,min(1.4,ratio))
    return ('unrepresented_coverage',best) if best else None

def select_world(advisor,request):
    worlds=request.get('scenarios',[])
    if len(worlds)!=3:return request,{'status':'unchanged_non_three_worlds'}
    # Unknown-identity variants are not ordinary hidden-set alternatives.
    signature=[[m['species'] for m in w['opponent']] for w in worlds]
    if any(ids!=signature[0] for ids in signature[1:]):return request,{'status':'unchanged_identity_uncertainty'}
    last=worlds[-1];state=request['ledger'];choices=[]
    field=advisor.planner.tournaments
    for slot,row in enumerate(last['opponent']):
        mon=row['species'];base=registered_source(advisor,mon)
        species=advisor.data['species'][mon]
        is_mega=bool(species.get('isMega'))
        rec=deepcopy(advisor.known['opponent'].get(mon,advisor.known['opponent'].get(base,{})))
        if is_mega:
            item=identifier(species.get('requiredItem') or '')
            if not item or rec.get('item') not in (None,item):continue
            rec['item']=item
        # Unknown consumed item identity is not safe to reassign.
        observed=state.get('pokemon',{}).get('opponent',{}).get(mon,{})
        if observed.get('item_active') is False and not rec.get('item'):continue
        if rec.get('moves_conflict'):continue
        used={r.get('item') for i,r in enumerate(last['opponent']) if i!=slot}
        used|={r.get('item') for r in last.get('bench',{}).get('opponent',[])}
        used|={r.get('item') for k,r in advisor.known['opponent'].items() if k not in (mon,base)}
        candidates=field.candidates(base,rec,advisor.opponent_team,form=mon if is_mega else None)
        for rank,c in enumerate(candidates[:MAX_SIGNATURES],1):
            if not c.get('md') or c.get('item') in used-{None,''}:continue
            if rec.get('item') and c['item']!=rec['item']:continue
            if not is_mega and rec.get('ability') and c['ability']!=rec['ability']:continue
            if rec.get('nature') and identifier(c['nature'])!=identifier(rec['nature']):continue
            if not set(rec.get('moves',[]))<=set(c['moves']):continue
            if len(c['moves'])!=4 or len(advisor.legal_moves(mon,c['moves']))!=4:continue
            # Keep an existing stat-point sample. Preserve known Mega
            # ability instead of using its registered pre-Mega ability.
            candidate={**row,'item':None if observed.get('item_active') is False else c['item'],
                       'ability':row.get('ability') if is_mega else c['ability'],
                       'moves':list(c['moves']),'nature':rec.get('nature') or c['nature']}
            if any(all(candidate.get(k)==w['opponent'][slot].get(k) for k in ('item','ability','moves','nature')) for w in worlds):continue
            # Reuse an already-supported speed point sample in the Scarf
            # alternative. Do not invent a fourth spread or override known EVs.
            possible=[candidate]
            if candidate.get('item')=='choicescarf' and not rec.get('evs'):
                fast=max((w['opponent'][slot]['evs'] for w in worlds),key=lambda e:e.get('spe',0))
                if fast!=candidate['evs']:possible.append({**candidate,'evs':deepcopy(fast)})
            for proposal in possible:
                verdict=risk(advisor,worlds,row,proposal,state,slot)
                if verdict:
                    kind,magnitude=verdict
                    choices.append((magnitude,-rank,-slot,kind,proposal))
    if not choices:return request,{'status':'unchanged_no_qualified_variant'}
    _,neg_rank,neg_slot,kind,candidate=max(choices,key=lambda x:x[:3])
    slot=-neg_slot
    updated=deepcopy(request);updated['scenarios'][-1]['opponent'][slot]=candidate
    return updated,{'status':'replaced','kind':kind,'signature_rank':-neg_rank,'slot':slot}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--database',type=Path,required=True)
    parser.add_argument('--models',type=Path,required=True)
    parser.add_argument('--input',type=Path,required=True)
    parser.add_argument('--scenarios-only',action='store_true',required=True)
    parser.add_argument('--timeout',type=float,default=60)
    args=parser.parse_args()
    if not (args.models/'manifest.json').is_file():parser.error('Exact frozen bundle manifest not found')
    src=nullcontext(sys.stdin) if str(args.input)=='-' else args.input.open(encoding='utf8')
    with SimulatorClient(format=MD_FORMAT,timeout=args.timeout) as client,src as lines:
        advisor=MDAdvisor(args.database,client,args.models)
        for line in lines:
            if not line.strip():continue
            sample=json.loads(line)
            try:
                result=evaluate(advisor,sample,True)
                start=time.perf_counter()
                if result.get('status')=='scenarios_only' and result.get('request'):
                    result['request'],result['risk_world_selection']=select_world(advisor,result['request'])
                elapsed=time.perf_counter()-start
                result['elapsed']['risk_world_selection_s']=elapsed
                result['elapsed']['total_s']+=elapsed
            except (KeyError,ValueError,TypeError) as e:
                result={'id':sample.get('id'),'status':'invalid_input','error':str(e)}
            print(json.dumps(result,ensure_ascii=False,allow_nan=False),flush=True)
        if advisor.planner.client is not client:advisor.planner.close()
if __name__=='__main__':main()
