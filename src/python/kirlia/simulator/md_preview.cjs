// Preview policy for the Champions simulator. Opponent input is species only.
'use strict'
const pairs=[]
for(let i=0;i<6;i++) for(let j=i+1;j<6;j++) pairs.push([i,j])
const actions=pairs.flatMap(lead=>pairs.filter(back=>!back.some(i=>lead.includes(i))).map(back=>[...lead,...back]))
const single=['damage','incoming','first','safe_hit','spread','priority','fake','intimidate','wind','room','redirect',
  'protect','pivot','power','speed','bulk','support','sash','physical','setup','recoil','stab_count']
const joint=['mega','extra_mega','coverage','floor','safe_switch','shared_weak','double_hit','unanswered','seed','weather',
  'room_mode','wind_mode','balance','fake_support','double_fake','double_intimidate','commander','wide_guard']
const features=['four','lead'].flatMap(prefix=>[...single,...joint].map(n=>prefix+'_'+n))
const prior={four_damage:1.3,four_incoming:-.65,four_mega:.55,four_seed:.48,four_weather:.5,
  four_commander:.8,lead_fake:.38,lead_intimidate:.4,lead_wind:.38,lead_room:.32,lead_seed:.28,lead_weather:.3}
function initial(){
  return {format:'gen9championsvgc2026regmd',version:1,k:actions.length,features,weights:features.map(n=>prior[n]||0)}
}
function validate(p){
  if(p.version!==1 || p.format!==initial().format || p.k!==actions.length ||
     JSON.stringify(p.features)!==JSON.stringify(features) || p.weights?.length!==features.length ||
     !p.weights.every(Number.isFinite)) throw Error('Incompatible preview policy')
  return p
}
const sum=a=>a.reduce((x,y)=>x+y,0)
const mean=a=>sum(a)/a.length
function describe(dex,m,foes){
  const form=m.canMegaEvo?dex.species.get(m.canMegaEvo):m.species
  const stat=k=>m.baseStoredStats[k]+form.baseStats[k]-m.species.baseStats[k]
  const has=(...moves)=>moves.some(id=>m.moves.includes(id))
  const ability=m.ability
  const moves=m.moves.map(id=>dex.moves.get(id)).filter(x=>x.category!=='Status'&&x.id!=='fakeout')
  const air=form.abilities[0]==='Aerilate'
  const type=x=>x.type==='Normal'&&air?'Flying':x.flags.sound&&ability==='liquidvoice'?'Water':x.type
  const stab=x=>form.types.includes(type(x))
  const edge=(t,s)=>dex.getImmunity(t,s)?2**dex.getEffectiveness(t,s):0
  const hit=foes.map(f=>Math.max(0,...moves.map(x=>{
    const phys=x.category==='Physical'
    const power=x.id==='acrobatics'&&m.item.endsWith('seed')?110:x.basePower||65
    const bp=power*(stab(x)?1.5:1)*(x.type==='Normal'&&air?1.2:1)*(x.accuracy===true?1:x.accuracy/100)
    return Math.min(1.4,(.44*bp*stat(phys?'atk':'spa')/(f.baseStats[phys?'def':'spd']+34)+2)*edge(type(x),f)/(f.baseStats.hp+92))
  })))
  const risk=foes.map(f=>Math.min(1.4,Math.max(...f.types.map(t=>edge(t,form)))*
    60*Math.max((f.baseStats.atk+40)/stat('def'),(f.baseStats.spa+40)/stat('spd'))/m.maxhp))
  const fast=foes.map(f=>Number(stat('spe')>f.baseStats.spe+42))
  const seed={grassyseed:'grassysurge',psychicseed:'psychicsurge',electricseed:'electricsurge',mistyseed:'mistysurge'}[m.item]
  const weather={swiftswim:'drizzle',chlorophyll:'drought',solarpower:'drought',sandrush:'sandstream',slushrush:'snowwarning'}[ability]
  const fake=has('fakeout'), intimidate=ability==='intimidate',wind=has('tailwind'),room=has('trickroom')
  const phys=moves.filter(x=>x.category==='Physical').length/Math.max(1,moves.length)
  const values=[mean(hit),mean(risk),mean(fast),mean(hit.map((v,i)=>v*(fast[i]||risk[i]<.5))),
    moves.some(x=>x.target==='allAdjacentFoes'),moves.some(x=>x.priority>0),fake,intimidate,wind,room,
    has('followme','ragepowder'),has('protect','detect','spikyshield'),has('uturn','voltswitch','partingshot'),
    Math.max(stat('atk'),stat('spa'))/180,stat('spe')/160,m.maxhp*(stat('def')+stat('spd'))/45000,
    (4-moves.length)/4,m.item==='focussash',phys,has('swordsdance','nastyplot','calmmind','dragondance','quiverdance'),
    moves.some(x=>x.recoil),moves.filter(stab).length/3].map(Number)
  return {values,hit,risk,ability,seed,weather,fake,intimidate,wind,room,phys,speed:stat('spe'),
    mega:!!m.canMegaEvo,fish:m.species.id==='dondozo',wide:has('wideguard')}
}
function group(team){
  const count=k=>sum(team.map(x=>Number(x[k])))
  const has=k=>team.some(x=>x[k])
  const link=k=>team.some(x=>x[k]&&team.some(y=>y!==x&&y.ability===x[k]))
  const attacks=team[0].hit.map((_,i)=>team.map(m=>m.hit[i]).sort((a,b)=>b-a))
  const danger=team[0].risk.map((_,i)=>team.map(m=>m.risk[i]))
  const best=attacks.map(row=>row[0])
  return [...single.map((_,i)=>sum(team.map(m=>m.values[i]))),has('mega'),count('mega')>1,
    mean(best),Math.min(...best),mean(danger.map(a=>Math.min(...a))),mean(danger.map(a=>Number(a.every(r=>r>.7)))),
    mean(attacks.map(a=>a[1])),mean(best.map(v=>Number(v<.45))),link('seed'),link('weather'),
    has('room')&&team.some(x=>!x.room&&x.speed<95),has('wind')&&team.some(x=>!x.wind&&x.speed>=95&&x.speed<150),
    Math.min(count('phys'),team.length-count('phys')),has('fake')&&(has('room')||has('wind')),
    count('fake')>1,count('intimidate')>1,has('fish')&&team.some(m=>m.ability==='commander'),has('wide')].map(Number)
}
function encode(dex,own,foes){
  if(own.length!==6||foes.length!==6) throw Error('Expected two full rosters')
  const team=own.map(m=>describe(dex,m,foes))
  const cache=new Map()
  function subset(indices){
    const key=indices.reduce((s,i)=>s|(1<<i),0)
    if(!cache.has(key)) cache.set(key,group(indices.map(i=>team[i])))
    return cache.get(key)
  }
  const data=new Float32Array(actions.length*features.length)
  actions.forEach((a,i)=>{
    data.set(subset(a),i*features.length)
    data.set(subset(a.slice(0,2)),i*features.length+features.length/2)
  })
  return data
}
function choose(data,p,rng){
  const logits=actions.map((_,j)=>{
    let v=0
    for(let i=0;i<features.length;i++) v+=data[j*features.length+i]*p.weights[i]
    return v
  })
  const peak=Math.max(...logits)
  if(!Number.isFinite(peak)) throw Error('Invalid preview scores')
  const probs=logits.map(z=>Math.exp(z-peak))
  const total=sum(probs)
  let j=logits.indexOf(peak)
  if(rng){
    let r=rng()*total
    for(let k=0;k<probs.length;k++) if((r-=probs[k])<0){j=k;break}
  }
  return {order:actions[j].map(i=>i+1).join(''),choice:j,logp:Math.log(probs[j]/total),logits}
}
module.exports={initial,validate,actions,encode,choose}
