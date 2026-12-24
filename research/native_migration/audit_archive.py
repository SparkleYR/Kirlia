"""Only audited synthetic/public practice experiments, never ranked input."""
import collections, gzip, json, sys, zipfile
from pathlib import Path

def scan(lines):
    slots = {}
    linked = {}
    affected = 0
    pending = None
    last = None
    for line in lines:
        f = line.split('|')
        if len(f) < 3:
            continue
        k = f[1]
        who = f[2].split(':')[0].strip()
        if k in ('switch','drag','replace','faint'):
            for side,(host,fish) in list(linked.items()):
                if who in (host,fish):
                    del linked[side]
        if k=='-activate' and len(f)>4 and f[3]=='ability: Commander':
            host = f[4].replace('[of] ','').split(':')[0]
            linked[host[:2]]=(host,who)
        if k=='-end' and len(f)>3 and f[3].lower() in ('commanding','commanded'):
            for side,(host,fish) in list(linked.items()):
                if who in (host,fish):
                    del linked[side]
        if k=='move':
            pending=None
            targets=next((x[9:] for x in f[4:] if x.startswith('[spread] ')),None)
            for side,(host,fish) in linked.items():
                if targets==host and who[:2]!=side:
                    pending=(host,fish,False,False)
        if pending:
            host,fish,miss,damage=pending
            if k=='-miss' and len(f)>3 and f[3].split(':')[0]==fish:
                miss=True
            if k=='-damage' and who==host:
                damage=True
            if miss and damage:
                affected+=1
                pending=None
            else:
                pending=(host,fish,miss,damage)
    return bool(linked),affected,any('ability: Commander' in l for l in lines)

def scan_corpus(path):
    z=zipfile.ZipFile(path)
    rows=[]
    for name in z.namelist():
        r=json.loads(z.read(name))
        state,hits,revealed=scan(r['context']['public_prefix'])
        if revealed:rows.append(dict(id=r['id'],split=r['split'],turn=r['turn'],activeLink=state,observedSoleHostSpreadWithMiss=hits))
    return dict(total=len(z.namelist()),activation=dict(collections.Counter(r['split'] for r in rows)),active=dict(collections.Counter(r['split'] for r in rows if r['activeLink'])),provenPriorSpread=dict(collections.Counter(r['split'] for r in rows if r['observedSoleHostSpreadWithMiss'])),rows=rows)

def scan_games(path):
    x=json.load(gzip.open(path,'rt'))
    games=x if isinstance(x,list) else x['games']
    qs=[q for a in games for q in a.get('cases',a.get('observed',[]))]
    ret=[scan(q['before']['publicLines']) for q in qs]
    return dict(games=len(games),prefixes=len(qs),activation=sum(r[2] for r in ret),active=sum(r[0] for r in ret),provenPriorSpread=sum(r[1]>0 for r in ret))

if __name__=='__main__':
    root=Path(sys.argv[1]);lab=root/'kirlia-v2-policy-lab'
    corp=scan_corpus(lab/'research/shared_slate_v2/evidence/public-corpus.zip')
    manifest=json.load(open(lab/'research/shared_slate_v2/manifest.json'))
    capable=lambda team:any(m['species'].lower()=='dondozo' for m in team) and any(m['species'].lower().startswith('tatsugiri') and m['ability'].lower()=='commander' for m in team)
    cap=[g for g in manifest['groups'] if any(capable(t) for t in g['teams'])]
    print(json.dumps(dict(teacher=corp,capableGroups=dict(collections.Counter(g['split'] for g in cap)),capableIds=[g['id'] for g in cap],forecasts={
      'initial':scan_games(root/'v2-meta-validation/out/meta-verify-games.json.gz'),
      'replication':scan_games(root/'v2-meta-validation/out/meta-replica-games.json.gz'),
      'belief1':scan_games(root/'v2-belief/research/meta_belief/holdout-prefixes.json.gz'),
      'belief2':scan_games(root/'v2-belief/research/meta_belief_v2/holdout-prefixes.json.gz'),
    }),indent=2))
