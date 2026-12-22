"""Offline full games. Keep public training games separate from the box comparison."""
import argparse
import gzip
import hashlib
import json
import random
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from fit_md import clean
from kirlia.engine.catalog import load_catalog
from kirlia.engine.field import read_field
from kirlia.engine.teams import set_candidates

MD = ROOT/'out/engine/md'
OUT = MD/'full-games'
CACHE = ROOT/'out/tournaments/md-20261217'
SN = """Sneasler @ White Herb
Ability: Unburden
Level: 50
EVs: 2 HP / 32 Atk / 32 Spe
Adamant Nature
- Close Combat
- Dire Claw
- Fake Out
- Protect"""


def public_pool(bulky=False, *, cache=CACHE, sources=None):
    base = MD/'release-0.1.1/catalog'
    cat = load_catalog(json.loads((base/'manifest.json').read_bytes())['rules'],base)
    report = json.loads((ROOT/'docs/md-field-20261217.json').read_bytes())
    assert read_field(cat)['catalog']==report['catalog']
    pool = {}
    for event in report['sources'] if sources is None else sources:
        raw = (cache/'raw'/event['id']/'standings.json').read_bytes()
        if hashlib.sha256(raw).hexdigest()!=event['sha256']:
            raise ValueError('Standings changed')
        entries = sorted(json.loads(raw),key=lambda r:r.get('placing') or 99999)
        for r in entries:
            team, err = clean(cat,r.get('decklist'))
            if err or not r.get('placing'):
                continue
            roster = '/'.join(sorted(m['species'] for m in team))
            blocks = []
            for m in team:
                s = m['species']
                sig = (m['ability'],m['item'],m['nature'],*m['moves'])
                obs = set_candidates(cat,s,{'field_sets':{s:[sig]}},limit=1)[0]
                assert obs.get('source')=='public_sheet'
                hp = obs['points']
                if not bulky and m['nature'] in ('adamant','modest') and cat.species[s]['stats']['spe'] >= 85:
                    hp = {'hp':2, 'atk' if m['nature']=='adamant' else 'spa':32, 'spe':32}
                names = dict(zip('hp atk def spa spd spe'.split(),'HP Atk Def SpA SpD Spe'.split()))
                stats = ' / '.join(f'{v} {names[k]}' for k,v in hp.items())
                item = ' @ '+cat.data['items'][m['item']]['name'] if m['item'] else ''
                blocks.append('\n'.join([cat.species[s]['name']+item,'Ability: '+cat.data['abilities'][m['ability']]['name'],
                                         'Level: 50','EVs: '+stats,m['nature'].title()+' Nature',
                                         *['- '+cat.moves[k]['name'] for k in m['moves']]]))
            pool.setdefault(event['id'],[]).append(dict(name=event['name'],date=event['date'],event=event['id'],
                              place=r['placing'],size=event['standings'],roster=roster,paste='\n\n'.join(blocks)))
            if len(pool[event['id']])>=8:
                break
    return pool


def candidates(extra=False,stress=False):
    folder = ROOT.parent/'vgc/public'
    teams = {}
    for tag,filename in [('salamence','salamence.txt')]:
        paste = (folder/filename).read_text(encoding='utf8').strip()
        teams[tag] = paste
        for pos, label in [(5,'terrakion'), (1,'incineroar')]:
            blocks = paste.split('\n\n')
            assert blocks[pos].lower().startswith(label+' @')
            blocks[pos] = SN
            teams[tag+'-herb-for-'+label] = '\n\n'.join(blocks)
        teams[tag+'-seed-for-terrakion'] = teams[tag+'-herb-for-terrakion'].replace('White Herb','Grassy Seed')
    if extra:
        teams['mence-jolly-herb'] = teams['salamence-herb-for-terrakion'].replace('Adamant Nature\n- Close Combat','Jolly Nature\n- Close Combat')
        teams['mence-seed-acrobatics'] = teams['salamence-seed-for-terrakion'].replace('- Dire Claw\n- Fake Out','- Dire Claw\n- Acrobatics')
        blocks = teams['salamence-herb-for-terrakion'].split('\n\n')
        blocks[1] = """Raichu @ Raichunite Y
Ability: Lightning Rod
Level: 50
EVs: 2 HP / 32 SpA / 32 Spe
Timid Nature
- Fake Out
- Focus Blast
- Protect
- Zap Cannon"""
        teams['mence-herb-raichu'] = '\n\n'.join(blocks)
        blocks = teams['salamence'].split('\n\n')
        blocks[3] = """Gholdengo @ Life Orb
Ability: Good as Gold
Level: 50
EVs: 2 HP / 32 SpA / 32 Spe
Timid Nature
- Make It Rain
- Shadow Ball
- Nasty Plot
- Protect"""
        teams['mence-gholdengo'] = '\n\n'.join(blocks)
    if stress:
        teams = {k:v for k,v in teams.items() if k in ('salamence','salamence-herb-for-incineroar','salamence-herb-for-terrakion')}
        inc = teams['salamence-herb-for-incineroar']
        teams['mence-jolly-for-incineroar'] = inc.replace(SN,SN.replace('Adamant','Jolly'))
        teams['mence-seed-for-incineroar'] = inc.replace('White Herb','Grassy Seed')
        teams['mence-acrobatics-for-incineroar'] = teams['mence-seed-for-incineroar'].replace('- Dire Claw\n- Fake Out','- Dire Claw\n- Acrobatics')
        blocks = teams['salamence'].split('\n\n')
        assert blocks[4].startswith('Primarina')
        blocks[4] = SN
        teams['mence-herb-for-primarina'] = '\n\n'.join(blocks)
    return teams


def paired_options():
    """Retain the original comparison arms and test every Sneasler substitution."""
    teams=candidates(True,False) | candidates(False,True)
    for i,slot in [(2,'rillaboom'),(3,'heatran')]:
        blocks=teams['salamence'].split('\n\n')
        if not blocks[i].lower().startswith(slot+' @'):
            raise ValueError('unexpected team order')
        blocks[i]=SN
        teams['mence-herb-for-'+slot]='\n\n'.join(blocks)
    return teams


def cases(pool, args):
    rng = random.Random(args.seed)
    if args.mode=='public':
        later = [e for e in pool.values() if e[0]['date'] >= '2026-12-14']
        excluded = {r['roster'] for e in later for r in e}
        earlier = [[r for r in e if r['roster'] not in excluded] for e in pool.values() if e[0]['date']<'2026-12-14']
        for group,events,n in [('train',earlier,args.count),('holdout',later,args.count//4)]:
            for _ in range(n):
                a,b = rng.sample([e for e in events if e],2)
                x = rng.choice(a)
                choices = [r for r in b if r['roster']!=x['roster']]
                if not choices:
                    choices = [r for e in events for r in e if r['event']!=x['event'] and r['roster']!=x['roster']]
                yield group,x,rng.choice(choices),rng.randrange(1,2**31),0
    else:
        seen=set()
        choices=paired_options() if getattr(args,'paired_options',False) else candidates(args.extra,args.stress)
        for e in sorted(pool.values(),key=lambda e:-e[0]['size']):
            foe=e[0]
            if foe['place']!=1 or foe['roster'] in seen:
                continue
            seen.add(foe['roster'])
            for i in range(args.count):
                seed=rng.randrange(1,2**31)
                for tag,paste in choices.items():
                    yield 'box',dict(name=tag,paste=paste),foe,seed,i%2
            if len(seen)==args.foes:
                break


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('mode',choices=['public','box'])
    ap.add_argument('--count',type=int,required=True,help='Public training games or repetitions per opponent per candidate')
    ap.add_argument('--foes',type=int,default=24)
    ap.add_argument('--extra',action='store_true')
    ap.add_argument('--paired-options',action='store_true',help='Union of both prior comparison fields with all Sneasler swaps')
    ap.add_argument('--actor',help="Path to learned actor, 'trained' for the packaged actor, 'original' for the earlier player")
    ap.add_argument('--preview',help="Path to a preview policy, 'trained' for the packaged one or 'original' for heuristic preview")
    ap.add_argument('--stress',action='store_true',help='Bulkier opposing SP and a more defensive policy')
    ap.add_argument('--workers',type=int,default=4)
    ap.add_argument('--seed',type=int,default=181226)
    args=ap.parse_args()
    # Use the promoted policy for new box studies. Keep the public evaluator
    # experiment and explicit historical reproductions on the original player.
    shipped=ROOT/'src/python/kirlia/resources/md-actor.json'
    use=args.actor or ('trained' if shipped.exists() and args.mode=='box' else 'original')
    config=None
    if use!='original':
        raw=(shipped if use=='trained' else Path(use)).read_bytes()
        actor=json.loads(raw)
        config=dict(policies=[actor,actor],train=False,sample=False)
        args.actor_sha256=hashlib.sha256(raw).hexdigest()
    args.actor=use
    preview_file=shipped.with_name('md-preview.json')
    preview=args.preview or ('trained' if use=='trained' and args.mode=='box' and preview_file.exists() else 'original')
    if preview!='original':
        if not config:
            ap.error('Trained preview requires its move policy')
        raw=(preview_file if preview=='trained' else Path(preview)).read_bytes()
        selector=json.loads(raw)
        if selector.get('actor_sha256')!=args.actor_sha256:
            ap.error('Preview and move policy do not match')
        config.update(previews=[selector,selector])
        args.preview_sha256=hashlib.sha256(raw).hexdigest()
    args.preview=preview
    if config and args.mode=='box':
        args.paired_options=True
    if min(args.count,args.workers,args.foes)<1:
        ap.error('Counts must be positive')
    pool=public_pool(args.stress)
    revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=MD/'upstream',text=True).strip()
    if revision!='362d3972f02ecc7a1cf69de7d4415e37754202df':
        raise ValueError('M-D simulator pin changed')
    subprocess.run(['git','diff','--quiet','HEAD','--','sim','data','lib','config/formats.ts'],cwd=MD/'upstream',check=True)
    suffix=('-actor-'+args.actor_sha256[:10] if config else '')
    if preview!='original':
        suffix+='-preview-'+args.preview_sha256[:10]
    suffix+=('-pairs' if args.paired_options else '')
    out=OUT/(args.mode+'-'+str(args.count)+'-'+str(args.seed)+suffix)
    out.mkdir(parents=True,exist_ok=True)
    teams={}
    tasks=[]
    for group,x,y,seed,side in cases(pool,args):
        ids=[]
        for team in (x,y):
            key=hashlib.sha256(team['paste'].encode()).hexdigest()[:16]
            teams[key]=team
            ids.append(key)
        tasks.append([group,*ids,seed,side])
    print(out,len(teams),'teams',len(tasks),'games',flush=True)
    (out/'manifest.json').write_text(json.dumps(dict(config=vars(args),teams=teams,revision=revision)),encoding='utf8')
    def worker(idx):
        jobs=tasks[idx::args.workers]
        run=subprocess.run(['node',str(ROOT/'tools/md_battles.cjs')],input=json.dumps(dict(teams=teams,jobs=jobs,stress=args.stress,config=config)).encode(),
                           stdout=subprocess.PIPE,check=True,cwd=ROOT)
        if len(run.stdout.splitlines())!=len(jobs):
            raise ValueError('Incomplete batch')
        with gzip.open(out/f'games-{idx}.jsonl.gz','wb') as stream:
            stream.write(run.stdout)
        print('worker',idx,len(jobs),flush=True)
    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        list(executor.map(worker,range(args.workers)))
    print('Complete',flush=True)


if __name__=='__main__':
    main()
