"""Compare fixed-core practice spreads against earlier winners and later M-D sheets."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
import random
import subprocess
from md_games import ROOT, OUT, public_pool, paired_options
from md_selfplay import split
from train_md_preview import BASE, ACTOR, sha
from check_md_preview import compare_scores

CACHE = ROOT/'out/tournaments/md-20261220'
WORK = OUT/'preview-sp-1220'
CORES = ['rillaboom sneasler','whimsicott regidrago','pelipper golisopod','pelipper archaludon',
         'dondozo tatsugiri','charizard whimsicott','indeedeef sneasler','incineroar rillaboom',
         'heatran rillaboom','salamence sneasler','garchomp rotomwash']


def variants():
    team = paired_options()['mence-jolly-herb']
    result = {'reference':team}
    for name,i,sp in [('mence_bulky',0,'20 HP / 14 SpA / 32 Spe'),('mence_power',0,'2 HP / 32 SpA / 32 Spe'),
                      ('incin_phys',1,'32 HP / 29 Def / 5 SpD'),('incin_speed',1,'29 HP / 12 Def / 15 SpD / 10 Spe'),
                      ('rilla_fast',2,'14 HP / 32 Atk / 20 Spe'),('rilla_bulk',2,'32 HP / 20 Atk / 14 SpD'),
                      ('tran_fast',3,'2 HP / 32 SpA / 32 Spe'),('tran_bulky',3,'32 HP / 32 SpA / 2 Spe'),
                      ('prima_power',4,'32 HP / 2 Def / 32 SpA'),('prima_speed',4,'18 HP / 32 SpA / 16 Spe'),
                      ('sneasler_bulk',5,'14 HP / 20 Atk / 32 Spe'),('sneasler_power',5,'2 HP / 32 Atk / 32 Spe')]:
        sets=team.split('\n\n')
        lines=sets[i].splitlines()
        assert lines[3].startswith('EVs: ')
        lines[3]='EVs: '+sp
        if name.endswith('_power') and i in (0,5):
            lines[4]=('Modest' if i==0 else 'Adamant')+' Nature'
        sets[i]='\n'.join(lines)
        result[name]='\n\n'.join(sets)
    return result


def sources():
    from collect_md import eligible
    from datetime import datetime,timezone
    prior={e['id'] for e in json.loads((ROOT/'docs/md-field-20261217.json').read_bytes())['sources']}
    rows=json.loads((CACHE/'all.json').read_bytes())
    events=[]
    for row in rows:
        if row['id'] in prior or not eligible(row,datetime(2026,12,20,16,30,tzinfo=timezone.utc)):
            continue
        file=CACHE/'raw'/row['id']/'standings.json'
        events.append(dict(id=row['id'],name=row['name'],date=row['date'],standings=len(json.loads(file.read_bytes())),sha256=sha(file)))
    return events


def games(foes,choices,n,seed,stress,workers=5,forced=None,extended=False):
    all_teams={tag:dict(name=tag,paste=paste) for tag,paste in choices.items()}|foes
    actor=json.loads(ACTOR.read_bytes())
    preview=json.loads(BASE.read_bytes())
    rng=random.Random(seed)
    jobs=[]
    for key in foes:
        for j in range(n):
            s=rng.randrange(1,2**31)
            for tag in choices:
                jobs.append(['sp',tag,key,s,j%2])
    def worker(i):
        part=jobs[i::workers]
        cfg=dict(policies=[actor,actor],previews=[preview,preview],brief=True,forcedLeads=forced,extendedStudy=extended)
        data=json.dumps(dict(config=cfg,teams=all_teams,jobs=part,stress=stress)).encode()
        out=subprocess.check_output(['node','tools/md_battles.cjs'],cwd=ROOT,input=data)
        block=[json.loads(x) for x in out.splitlines()]
        if [g['job'] for g in block]!=part:
            raise ValueError('incomplete study')
        return block
    result={k:{tag:0 for tag in choices} for k in foes}
    leads={}
    with ThreadPoolExecutor(max_workers=workers) as executor:
        matches=[g for batch in executor.map(worker,range(workers)) for g in batch]
    invalid=[g for g in matches if not g['ended'] or g['retries'] or g['winner'] not in ('A','B','')]
    if invalid:
        print('Invalid games',invalid[:3],flush=True)
    if len(invalid)>len(matches)*.01:
        raise ValueError('Review invalid actions')
    rejected={tuple(g['job'][2:]) for g in invalid}
    dropped=Counter(k for k,_,_ in rejected)
    for g in matches:
        _,tag,key,s,side=g['job']
        if (key,s,side) in rejected:
            continue
        result[key][tag]+=.5 if not g['winner'] else int(g['winner']=='AB'[side])
        if tag=='reference':
            species=[p.split(' @')[0].splitlines()[0] for p in foes[key]['paste'].split('\n\n')]
            leads[key]=[species[int(i)-1] for i in g['order'][1-side][:2]]
    print(len(jobs),'games', {t:sum(r[t] for r in result.values()) for t in choices},flush=True)
    return dict(wins=result,leads=leads,n=n,games=len(jobs)-len(rejected)*len(choices),seed=seed,stress=stress,
                invalid=invalid,dropped=dropped,ties=sum(not g['winner'] and tuple(g['job'][2:]) not in rejected for g in matches))


def cores(rows):
    return {key:sum(set(key.split())<=set(r['roster'].split('/')) for r in rows) for key in CORES}


def main():
    WORK.mkdir(parents=True,exist_ok=True)
    partition=split()
    events=sources()
    report=dict(actor=sha(ACTOR),preview=sha(BASE),sources=events,training_cores=cores([r for e in partition['train'].values() for r in e]))
    choices=variants()
    assert len(set(choices.values()))==len(choices)
    report['pastes']=choices
    for stress in (False,True):
        pool=public_pool(stress)
        foes={}
        for e in sorted(pool.values(),key=lambda e:-e[0]['size']):
            if e[0]['place']==1:
                foes.setdefault(e[0]['roster'],e[0])
            if len(foes)==40:break
        report['winner_cores']=cores(foes.values())
        report['bulky' if stress else 'standard']=games(foes,choices,12,201221+int(stress),stress)
    totals={k:{tag:row[tag]+report['bulky']['wins'][k][tag] for tag in choices} for k,row in report['standard']['wins'].items()}
    report['deltas']={t:compare_scores(totals,t,'reference',24) for t in choices if t!='reference'}
    tags=sorted(report['deltas'],key=lambda t:-report['deltas'][t]['delta'])[:3]
    extra=public_pool(cache=CACHE,sources=events)
    report['fresh_events']={k:len(v) for k,v in extra.items()}
    new={}
    trained={r['roster'] for e in partition['train'].values() for r in e}
    for t in sorted((t for e in extra.values() for t in e),key=lambda t:t['place']):
        if t['roster'] not in trained and t['roster'] not in totals:
            new.setdefault(t['roster'],t)
    report['new_cores']=cores(new.values())
    report['fresh']=games(new,{t:choices[t] for t in ['reference']+tags},32,201223,False)
    adjusted={k:{t:v/(32-report['fresh']['dropped'][k]) for t,v in row.items()} for k,row in report['fresh']['wins'].items()}
    report['fresh_deltas']={t:compare_scores(adjusted,t,'reference',1) for t in tags}
    print(report['fresh_deltas'],flush=True)
    (WORK/'sp.json').write_text(json.dumps(report,indent=2))

if __name__=='__main__':
    main()
