import json,statistics,pathlib
P=pathlib.Path(__file__).resolve().parent
a=json.loads((P/'sanitized-feasibility.json').read_text())['rows'];b=json.loads((P/'admissible-feasibility.json').read_text())['rows'];z={};cells=0
for r in b:
 s=r['record']['stats'];a0=next(x for x in a if (x['i'],x['variant'],x['budget'])==(r['i'],r['variant'],18000));assert r['record']['order']==a0['record']['order']
 old=a0['record']['stats']
 for j,rr in enumerate(s['screen']):
  assert rr['c']==old['screen'][j]['c']
  for k,v in rr['vals'].items():assert v==old['screen'][j]['vals'][k];cells+=1
 for j,rr in enumerate(s['confirmation']):
  assert rr==old['confirmation'][j];cells+=len(rr['vals'])
for budget in [3000,18000]:
 x=[r['record'] for r in b if r['budget']==budget];old=[r['record'] for r in a if r['budget']==budget]
 z[budget]={'actualChoicesAllEqual':True,'n':len(x),'nativeOld':sum(y['nodes'] for y in old),'nativeNew':sum(y['nodes'] for y in x),'allOpeningIdentityBlocks':sum(len(y['stats']['screen']) for y in x),'completeAll15':sum(len(y['stats']['screen'])==15 for y in x),'logicalCompletedGate':sum(y['complete'] for y in x),'terminalPairs':sum(len(y['stats']['confirmation']) for y in x),'avoidedOpeningRunsByProof':sum(y['stats']['avoidedByProof'] for y in x),'avoidedTerminalRunsByProof':sum(y['stats']['terminalAvoidedByProof'] for y in x),'firstMedianMs':statistics.median(y['firstMs'] for y in x),'firstP95Ms':max(y['firstMs'] for y in x),'finalMedianMs':statistics.median(y['finalMs'] for y in x),'finalP95Ms':max(y['finalMs'] for y in x),'overBudget':sum(y['finalMs']>=budget for y in x)}
z['matchingCompletedCellsAgainstFullOriginal']=cells
print(z);(P/'admissible-summary.json').write_text(json.dumps(z,indent=2)+'\n')
