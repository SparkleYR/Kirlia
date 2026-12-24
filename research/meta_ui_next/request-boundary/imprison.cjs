'use strict';
// Fixed internally generated exercise only. No arbitrary fixture/seed/data
// source enters from the CLI. Public Imprison is known, overlap may be hidden.
const source=require('./imprison-fixture.json');
function exercise(owner,{mirror=false,overlap=true,revealed=false}={}){
 if(revealed&&!overlap)throw Error('Revealed overlap exercise requires Protect');
 const teams=source.teams.map(s=>owner.sim.Teams.import(s));
 teams[0][0].moves[2]='Helping Hand'; // avoid already revealed first-slot restriction
 if(!overlap)teams[1][4].moves[2]='Psychic';
 const checked=teams.map(t=>{const v=owner.team(t);if(!v.valid)throw Error('Fixed exercise registration became illegal');return v.team;});
 const raw=[['team 1234','team 5123'],...(revealed?[['move 4, move 4','move 3, move 3']]:[]),['move 4, move 4','move 2, move 3'],['move 4, move 4','move 4, move 3']];
 return {id:'imprison-request-exercise',teams:mirror?checked.reverse():checked,nativeSeed:[...source.seed],opening:mirror?raw.map(p=>[...p].reverse()):raw};
}
module.exports={exercise};
