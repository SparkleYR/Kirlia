import collections,gzip,json,math,pathlib,random,statistics,sys
root=pathlib.Path(sys.argv[1])
def read(v):
 p=root/(v+"-first")
 manifest=json.loads((p/'manifest.json').read_text())
 rows=[json.loads(f.read_text()) for f in sorted(p.glob('[0-9]*.json'))]
 assert len(rows)==48
 return manifest,rows
def ms(x):
 if not x:return None
 y=sorted(x)
 return {'median':statistics.median(y),'p95':y[math.ceil(.95*len(y))-1],'max':max(y)}
def summarize(v):
 m,rows=read(v);s=[r for r in rows if r['ok']];p={a:[r for r in s if r['c']['arm']==a] for a in ['scripted','actor']};changes=collections.defaultdict(list)
 for a,b in zip(p['scripted'],p['actor']):
  assert {k:x for k,x in a['c'].items() if k!='arm'}=={k:x for k,x in b['c'].items() if k!='arm'}
  changes[b['c']['tag']].append(b['score']-a['score'])
 d=[x for r in p['actor'] for x in r['decisions']];rng=random.Random(82795);g=list(changes.values())
 boot=sorted(statistics.mean([statistics.mean(v) for v in rng.choices(g,k=len(g))]) for _ in range(10000))
 return {'complete':len(s),'failed':48-len(s),'native':m['metadata']['runtime'],'weights':m['metadata'],'wins':{a:sum(r['score']==1 for r in b) for a,b in p.items()},
 'byOpponent':{tag:{a:sum(r['score']==1 for r in rs if r['c']['tag']==tag) for a,rs in p.items()} for tag in changes},
 'rosterDeltaPP':{a:100*statistics.mean(x) for a,x in changes.items()},'descriptiveRosterBootstrap95PP':[100*boot[249],100*boot[9749]],
 'actorDecisions':len(d),'computed':sum(x['status']=='computed' for x in d),'fallback':sum(x['status']!='computed' for x in d),'fallbackReasons':dict(collections.Counter(x['reason'] for x in d if x['status']!='computed')),'slotRemap':sum(x['slotRemapped'] for x in d),'changedFromScript':sum(x['actual']!=x['baseline'] for x in d),
 'deadlineOverruns':sum(x['totalMs']>=3000 for x in d),'actorTotalMs':ms([x['totalMs'] for x in d])}
ma,a=read('old');mb,b=read('corrected')
assert ma['source']==mb['source'];assert all(x['c']==y['c'] for x,y in zip(a,b))
out={'scope':'same six previously selected development rosters, both physical seats and two seeds; direct synchronous adapter, not released worker parity or external validation', 'old':summarize('old'),'corrected':summarize('corrected'),'crossPin':{'sameScores':sum(x['score']==y['score'] for x,y in zip(a,b)),'sameNativeCommands':sum(x['steps']==y['steps'] for x,y in zip(a,b)),'sameTranscriptHashes':sum(x['hash']==y['hash'] for x,y in zip(a,b)),'differentTranscriptCases':[x['c'] for x,y in zip(a,b) if x['hash']!=y['hash']]}}
print(json.dumps(out,indent=2))
