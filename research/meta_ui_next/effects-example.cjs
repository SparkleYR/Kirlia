'use strict';
// Fixed owned local tutorial only. No external team, command or native state.
const A=require('../../tools/offline_arena.cjs'),{m,full,second}=require('../native_migration/diagnostic.cjs');
const gen=m('Greninja','Torrent','Timid',['Protect','Ice Beam','Dark Pulse','Water Shuriken'],'Greninjite');
const lib=m('Cinderace','Libero','Jolly',['Protect','Pyro Ball','Low Kick','U-turn'],'',{hp:2,atk:32,spe:32});
const ghost=m('Gengar','Cursed Body','Timid',['Protect','Shadow Ball','Sludge Bomb'],'',{hp:32,spa:2,spe:32});
const fire=m('Scovillain','Insomnia','Calm',['Fire Spin','Protect','Leech Seed'],'',{hp:32,spd:32,spe:2});
const durable=m('Milotic','Marvel Scale','Calm',['Protect','Recover','Ice Beam'],'',{hp:32,spd:32,def:2});
const guard=m('Vaporeon','Water Absorb','Bold',['Protect','Wish'],'',{hp:32,def:32,spd:2});
function exhibit(owner,{kind,mirror=false,band=false,escape=null}){
 if(!['protean','libero','binding'].includes(kind))throw Error('Unknown fixed public-effect exercise');
 const type=kind!=='binding',victim=escape==='ghost'?ghost:{...durable,item:escape==='shed'?'Shed Shell':''};
 const teams=type?[full(kind==='protean'?gen:lib,guard),full(ghost,second)]:[full(victim,guard),full({...fire,item:band?'Binding Band':''},second)];
 // First phase is own preview. Directed first ordinary turn only, then genuine
 // policies make all following choices. All raw commands are local registered
 // move-slot references (execute through normal runPhase verification).
 const first=type?[kind==='protean'?'move 1 mega, move 1':'move 1, move 1','move 1, move 2']:[escape==='ghost'?'move 2 2, move 1':'move 2, move 1','move 1 1, move 2'];
 if(mirror){teams.reverse();first.reverse();}
 return {teams:teams.map(t=>A.team(owner,t)),id:kind+'-effects-local',nativeSeed:[17,29,76+(band?1:0),4],opening:[['team 1234','team 1234'],first]};
}
module.exports={exhibit};
