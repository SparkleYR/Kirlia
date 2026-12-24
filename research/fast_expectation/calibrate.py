"""Group-held public expectation gate. Never train on assessment or oracle roots."""
import pathlib,json,statistics,collections,sys,hashlib,math
WS=(.25,.5,.75);TH=(.10,.20,.30,.40);RIDGE=.10
def read(d):
 p=pathlib.Path(d); rows=[json.loads(x.read_text()) for x in sorted(p.glob('*.json'))]
 return rows
def labelrows(rows,split):
 out=[]
 for r in rows:
  if r['c']['split']!=split:raise ValueError('wrong group split')
  if r['status']!='fork':continue
  z=r['fork']['nomination'];feat=z.get('feature')
  if not feat:continue
  branches=collections.defaultdict(dict)
  for b in r['branches']:
   if b['status']!='complete':continue
   v=1 if b['terminal']['winner']=='Practice' else 0 if b['terminal']['winner']=='Reference' else .5
   branches[b['candidate']['cmd']][b['seed']]=v
  base=branches[r['fork']['cmds'][r['c']['seat']]]
  if len(base)!=2:continue
  token=(r['c']['id'],r['c']['ref'],r['c']['variant'],r['c']['seat'])
  for j,(cand,f) in enumerate(zip(z['accepted'],feat['feature'])):
   a=branches[cand['cmd']]
   if len(a)!=2 or set(a)!=set(base):continue
   delta=statistics.mean(a[k]-base[k] for k in a)
   out.append({'group':r['c']['id'],'ref':r['c']['ref'],'token':token,'public':z['publicKey'],'candidate':j,'command':cand['cmd'],'source':cand['source'],'features':f,'identity':feat['identity'],'label':delta,'seedWinsAnchor':sum(base.values()),'seedWinsAlternative':sum(a.values())})
 return out
def x(r,w):return w*r['features']['style'][0]+(1-w)*r['features']['style'][1]
def model(rows,w):
 counts=collections.Counter(r['group'] for r in rows);n=len(counts)
 if not n:return {'intercept':0,'slope':0,'weight':w}
 wt=[1/(n*counts[r['group']]) for r in rows];xs=[x(r,w) for r in rows];ys=[r['label'] for r in rows]
 mx=sum(a*b for a,b in zip(wt,xs));my=sum(a*b for a,b in zip(wt,ys))
 var=sum(a*(z-mx)**2 for a,z in zip(wt,xs));cov=sum(a*(u-mx)*(v-my) for a,u,v in zip(wt,xs,ys))
 b=max(0,cov/(var+RIDGE));return {'intercept':my-b*mx,'slope':b,'weight':w}
def pred(m,r,w=None):
 return max(-1,min(1,m['intercept']+m['slope']*x(r,m['weight'] if w is None else w)))
def robust(m,r):return min(pred(m,r,max(0,m['weight']-.25)),pred(m,r,min(1,m['weight']+.25)))-.15*r['identity']['unknownIdentityTail']
def select(rows,m,t):
 contexts=collections.defaultdict(list)
 for r in rows:contexts[r['token']].append(r)
 selected=[]
 for _,g in contexts.items():
  candidates=[r for r in g if r['features']['resolved']>=3 and min(r['features']['styleLower'])>=-.5 and robust(m,r)>=t]
  if candidates:selected.append(max(candidates,key=lambda r:(robust(m,r),-r['candidate'])))
 return selected
def metrics(rows,chosen,allraw=None):
 ctx={r['token']:r for r in rows}
 # Explicit unsupported context = anchor retained, delta zero. Include
 # these in group and policy denominators instead of selective coverage.
 if allraw is not None:
  for k in allraw:
   if k['status']!='fork':continue
   c=k['c'];tok=(c['id'],c['ref'],c['variant'],c['seat'])
   ctx.setdefault(tok,{'group':c['id'],'ref':c['ref']})
 deltas=collections.defaultdict(list);refs=collections.defaultdict(list)
 m={r['token']:r for r in chosen}
 for k,r in ctx.items():
  v=m.get(k,{}).get('label',0);deltas[r['group']].append(v);refs[r['ref']].append(v)
 vals={k:statistics.mean(v) for k,v in deltas.items()};byref={k:statistics.mean(v) for k,v in refs.items()}
 return {'contexts':len(ctx),'selected':len(chosen),'groupsIntervened':len({r['group'] for r in chosen}),'byGroup':vals,'byRef':byref,'improvedGroups':sum(v>0 for v in vals.values()),'negativeGroups':sum(v<0 for v in vals.values()),'macroGroupDelta':statistics.mean(vals.values()) if vals else 0,'actualDeltaWins':2*sum(r['label'] for r in chosen),'changed':[{'token':r['token'],'command':r['command'],'score':r['label']} for r in chosen]}
def describe(rows):
 forks=[r for r in rows if r['status']=='fork'];b=[v for r in forks for v in r['branches']];complete=[a for a in b if a['status']=='complete'];attempts=[x for r in rows for x in r.get('nominationAttempts',[])];features=[r for r in forks if r['fork']['nomination'].get('feature')]
 ms=sorted(r['fork']['nomination']['elapsed'] for r in forks);q=lambda p:ms[math.ceil(p*len(ms))-1] if ms else None
 return {'firstAttempts':len(rows),'forks':len(forks),'noFork':sum(r['status']=='no-fork' for r in rows),'baseFailures':[r.get('reason') for r in rows if r['status']=='failed'],'forkTurns':dict(collections.Counter(r['fork']['turn'] for r in forks)),
  'branchAttempts':len(b),'replayVerified':len(complete),'branchFailures':[v.get('reason') for v in b if v['status']!='complete'],'completeFeatureForks':len(features),'featureReasons':dict(collections.Counter(x['reason'] for x in attempts)),'nominationP50':q(.5),'nominationP95':q(.95),'nominationMax':max(ms,default=None),'nominationNativeChoose':sum(r['native'] for r in attempts),'nominationTimeout':sum(bool(r.get('clock_timeout')) for r in attempts)}
def fit(fitdir):
 raw=read(fitdir)
 if len(raw)!=24:raise ValueError('fit awaits all 24 first attempts')
 r=labelrows(raw,'fit');g=sorted({x['group'] for x in r})
 z={'fitCoverage':describe(raw),'fitPairs':len(r),'fitGroups':g}
 if len(r)<12 or len(g)<4:return {**z,'licensed':False,'reason':'too few independent fit features'}
 scores={}
 for w in WS:
  per=[]
  for hold in g:
   m=model([v for v in r if v['group']!=hold],w)
   per.append(statistics.mean((pred(m,v)-v['label'])**2 for v in r if v['group']==hold))
  scores[str(w)]=statistics.mean(per)
 w=min(WS,key=lambda w:(scores[str(w)],abs(w-.5),w));m=model(r,w)
 return {**z,'model':m,'LOOGMSE':scores,'signal':m['slope']>0,'licensed':False,'reason':'needs calibration' if m['slope']>0 else 'no positive fit signal'}
def calibrate(fitdir,caldir):
 f=fit(fitdir)
 if not f.get('signal'):return f
 raw=read(caldir)
 if len(raw)!=16:raise ValueError('calibration awaits all 16 first attempts')
 r=labelrows(raw,'calibration');m=f['model'];tests=[]
 for t in TH:
  z=metrics(r,select(r,m,t),raw);ok=z['selected']>=4 and z['groupsIntervened']>=2 and all(z['byRef'].get(k,0)>0 for k in ['actor','independent']) and z['improvedGroups']>=2 and z['negativeGroups']<=1
  tests.append({'threshold':t,'passed':ok,**z})
 win=[t for t in tests if t['passed']]
 chosen=max(win,key=lambda t:(t['macroGroupDelta'],t['threshold'])) if win else None
 return {**f,'calibrationCoverage':describe(raw),'calibrationPairs':len(r),'thresholdTrials':tests,'licensed':bool(chosen),'threshold':chosen['threshold'] if chosen else None,'reason':'calibration license' if chosen else 'no threshold passes cross-policy/group confidence'}
if __name__=='__main__':
 op,*args=sys.argv[1:]
 if op=='fit':print(json.dumps(fit(args[0]),indent=2))
 elif op=='describe':print(json.dumps(describe(read(args[0])),indent=2))
 elif op=='calibrate':print(json.dumps(calibrate(*args),indent=2))
 elif op=='assessment':
  gate=json.loads(pathlib.Path(args[0]).read_text());assert gate['licensed']
  raw=read(args[1]);assert len(raw)==16;r=labelrows(raw,'assessment');print(json.dumps({'assessmentCoverage':describe(raw),'pairs':len(r),'result':metrics(r,select(r,gate['model'],gate['threshold']),raw)},indent=2))
 else:raise ValueError(op)
