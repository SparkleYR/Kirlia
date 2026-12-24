"""Build deterministic synthetic conformance rosters, not real tournament teams.
Run on the frozen accepted joint registration prior. No outcome access.
"""
import hashlib,json,sys
from pathlib import Path

raw=Path(sys.argv[1]).read_bytes()
p=json.loads(raw)['species']
# Family, exact required item/ability, required move, first-turn coverage hint.
groups=[
 ('tailwind',[('whimsicott','Focus Sash','Prankster','Tailwind','Tailwind'),('regidrago',None,"Dragon's Maw",'Dragon Energy','Dragon Energy')]),
 ('trick-room',[('farigiraf',None,'Armor Tail','Trick Room','Trick Room'),('primarina',None,'Liquid Voice','Protect','Protect')]),
 ('rain',[('pelipper',None,'Drizzle','Tailwind','Tailwind'),('archaludon','Assault Vest','Stamina','Electro Shot','Electro Shot')]),
 ('sun',[('charizard','Charizardite Y','Blaze','Heat Wave','Heat Wave'),('venusaur','Focus Sash','Chlorophyll','Sleep Powder','Sleep Powder')]),
 ('snow',[('froslass','Froslassite','Cursed Body','Aurora Veil','Aurora Veil'),('regice',None,None,'Blizzard','Blizzard')]),
 ('sand',[('tyranitar','Tyranitarite','Sand Stream','Rock Slide','Rock Slide'),('excadrill','Focus Sash','Sand Rush','Rock Slide','Rock Slide')]),
 ('commander',[('dondozo',None,'Unaware','Order Up','Order Up'),('tatsugiri',None,'Commander','Protect','Protect')]),
 ('screens',[('grimmsnarl','Light Clay','Prankster','Reflect','Reflect'),('kingambit',None,'Defiant','Swords Dance','Swords Dance')]),
 ('priority',[('rillaboom','Assault Vest','Grassy Surge','Fake Out','Fake Out'),('sneasler','White Herb','Unburden','Close Combat','Close Combat')]),
 ('redirection',[('indeedee',None,'Psychic Surge','Follow Me','Follow Me'),('gholdengo',None,'Good as Gold','Nasty Plot','Nasty Plot')]),
 ('mega-z',[('garchomp','Garchompite Z','Rough Skin','Draco Meteor','Draco Meteor'),('salamence','Salamencite','Intimidate','Hyper Voice','Hyper Voice')]),
 ('revival-pivot',[('pawmot','Focus Sash','Iron Fist','Revival Blessing','Fake Out'),('incineroar',None,'Intimidate','Parting Shot','Parting Shot')]),
]
fill=['heatran','primarina','incineroar','rillaboom','gholdengo','sneasler','milotic','farigiraf','salamence','sinistcha']
slow={'trick-room','screens'}
physical={'rillaboom','sneasler','kingambit','incineroar','tyranitar','excadrill','dondozo','pawmot'}
support={'farigiraf','whimsicott','pelipper','grimmsnarl','indeedee','sinistcha','milotic'}
def make_set(row,key,archetype):
 nature=row['nature'];sp={'hp':2,'atk':32,'spe':32} if key in physical else {'hp':2,'spa':32,'spe':32}
 if key in support or archetype in slow:
    sp={'hp':32,'spd':32,'def':2} if key in support else {'hp':32,'atk' if key in physical else 'spa':32,'spd':2}
 return {'species':row['species'],'item':row['item'],'ability':row['ability'],'nature':nature,'moves':row['moves'],'evs':sp,'level':50,'gender':'F' if row['species']=='Indeedee-F' else 'M'}
panels=[]
for n,(label,core) in enumerate(groups):
 setlist=[];items=set();keys=set();hints={}
 for key,item,ability,move,hint in core+[(key,None,None,None,None) for key in fill[n%len(fill):]+fill[:n%len(fill)]]:
  if key in keys or len(setlist)==6:continue
  for row in p[key]['sets']:
   if row['item'] in items or (item and row['item']!=item) or (ability and row['ability']!=ability) or (move and move not in row['moves']):continue
   if key=='indeedee' and row['species']!='Indeedee-F':continue
   setlist.append(make_set(row,key,label));items.add(row['item']);keys.add(key)
   if hint:hints[row['species'].lower().replace('-','').replace(' ','')]=hint.lower().replace(' ','')
   break
  else:
   if hint:raise SystemExit(('no matching core',label,key))
 if len(setlist)!=6:raise SystemExit(('no fill',label))
 panels.append({'archetype':label,'team':setlist,'hints':hints})
print(json.dumps({'schema':'synthetic-m-d-parity-panel-v1','source_sha256':hashlib.sha256(raw).hexdigest(),'stat_points':'synthetic 66-SP legal assignments; no actual stat spreads inferred','groups':panels},indent=2))
