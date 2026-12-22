// Public-meta targets are independent of observed player facts.
const playerSection=element('section');playerSection.id='team-builder';
const playerHeading=element('div',undefined,'panel-head');playerHeading.append(element('h2','Your next competitive team'),element('span','Champions · M-C','pill'));
playerSection.append(playerHeading);
const playerBody=element('div',undefined,'content');playerSection.append(playerBody);
const teamToggle=element('button','Hide build');teamToggle.onclick=()=>{playerBody.hidden=!playerBody.hidden;teamToggle.textContent=playerBody.hidden?'Show build':'Hide build'};playerHeading.append(teamToggle);
document.querySelector('.feed').prepend(playerSection);
const style=element('style');style.textContent='#team-builder{margin-bottom:18px}.target-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}.target-grid .suggestion{margin:0}.target-actions{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}.target-sources a{color:var(--accent)}.target-export{width:100%;min-height:330px}';document.head.append(style);
const playerError=element('p',undefined,'error');
const builderResults=element('div');playerBody.append(builderResults,playerError);
const boxEditor=element('div',undefined,'notice');boxEditor.append(element('strong','Keep your box up to date'),element('p','Add only Pokémon you already own. Names can be separated by commas or new lines. The team updates automatically.','limits'));
const boxInput=element('textarea');boxInput.setAttribute('aria-label','New Pokémon owned');boxInput.placeholder='e.g. Incineroar, Rillaboom';boxInput.style.minHeight='64px';
const boxTrial=element('input');boxTrial.type='checkbox';const trialLabel=element('label');trialLabel.append(boxTrial,document.createTextNode(' Trial only (excluded from trained team)'));
const addBox=element('button','Add Pokémon & update team','primary');boxEditor.append(boxInput,trialLabel,addBox);playerBody.insertBefore(boxEditor,builderResults);
const pendingBox=element('div');playerBody.insertBefore(pendingBox,builderResults);
const modeLabel=element('label','Build mode '),modeSelect=element('select');modeSelect.setAttribute('aria-label','Team building mode');for(const [value,label] of [['box','My box · no new recruits'],['meta','Unrestricted meta reference']]){const option=element('option',label);option.value=value;modeSelect.append(option)}modeLabel.append(modeSelect);playerBody.insertBefore(modeLabel,boxEditor);
const scoutingLabel=element('label','Opponent at preview ');
const opponentInput=element('input');
opponentInput.placeholder='Six names, comma-separated';
scoutingLabel.append(opponentInput);
const scoutButton=element('button','Compare teams');
scoutButton.onclick=()=>rebuildTeam();
playerBody.insertBefore(scoutingLabel,boxEditor);
playerBody.insertBefore(scoutButton,boxEditor);
const coreLabel=element('label','Keep in my box team ');
const coreInput=element('input');
coreInput.placeholder='e.g. Incineroar, Rillaboom';
coreLabel.append(coreInput);
playerBody.insertBefore(coreLabel,scoutingLabel);
function scoutingOpponent(){
  const text=opponentInput.value.trim();
  return text ? text.split(',').map(name=>name.trim()) : null;
}
const collectionDetails=element('details');collectionDetails.append(element('summary','Optional: saved team, collection & budget'));
collectionDetails.append(element('p','Your saved box constrains the default team. Item sources come from public data; shop and stat scans are not required.','limits'));
const scanLabel=element('label');const scanCheck=element('input');scanCheck.type='checkbox';scanLabel.append(scanCheck,document.createTextNode(' Enable account inventory scanning'));collectionDetails.append(scanLabel);
const playerKnowledge=element('div');collectionDetails.append(playerKnowledge);
const collectionSummary=element('p',undefined,'limits');collectionDetails.append(collectionSummary);
const budgetLabel=element('label','Held-item spending cap (VP) ');const budgetInput=element('input');budgetInput.type='number';budgetInput.min='0';budgetInput.value='5000';budgetInput.style.width='110px';budgetInput.setAttribute('aria-label','Optional held-item budget');budgetLabel.append(budgetInput);
const collectionButton=element('button','Recompute with this budget');collectionDetails.append(budgetLabel,collectionButton);
const collectionResults=element('div');collectionDetails.append(collectionResults);playerBody.append(collectionDetails);
let playerCatalog={species:[],items:[],moves:[],abilities:[]},playerProfile=null,currentPlan=null,builderMode='box',builderBusy=false,boxSignature=null;
function collectionSignature(profile){return JSON.stringify([Object.entries(profile.collection||{}).map(([id,row])=>[id,row.species,row.access]).sort(),Object.entries(profile.items||{}).map(([id,row])=>[id,row.count]).sort(),profile.planned_pokemon||{}])}
function playerName(kind,id){return (playerCatalog[kind]||[]).find(row=>row.id===id)?.name||id||'Unknown'}
function publicLink(title,url){const a=element('a',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
async function refreshPlayer(){
  playerProfile=await api('/api/player');scanCheck.checked=playerProfile.scan_inventory===true;
  pendingBox.replaceChildren();for(const [id,row] of Object.entries(playerProfile.planned_pokemon||{})){const card=element('div',undefined,'notice');card.append(element('strong','Next acquisition: '+playerName('species',id)),element('p',row.reason||'Planned only; excluded from the owned-box team until obtained.'));const obtained=element('button','I obtained '+playerName('species',id));obtained.onclick=async()=>{try{await api('/api/player/inventory',{pokemon:[{species:id,access:'permanent'}]});await refreshPlayer();await rebuildTeam()}catch(error){playerError.textContent=error.message}};card.append(obtained);pendingBox.append(card)}
  collectionSummary.replaceChildren(document.createTextNode((playerProfile.available_species||[]).length+' species saved. Trial-only entries and unresolved forms are excluded. Remove a species below if it is no longer available.'));
  for(const id of playerProfile.available_species||[]){const button=element('button','Remove '+playerName('species',id));button.onclick=async()=>{try{await api('/api/player/inventory',{remove_pokemon:[id]});await refreshPlayer();await rebuildTeam()}catch(error){playerError.textContent=error.message}};collectionSummary.append(button)}
  playerKnowledge.replaceChildren();
  for(const row of playerProfile.knowledge||[]){
    const box=element('div',undefined,'notice');box.append(element('strong',row.name),element('p',(row.record.moves||[]).map(move=>playerName('moves',move)).join(' · ')||'Moves not confirmed'),element('p','Item: '+playerName('items',row.record.item)+' · Ability: '+playerName('abilities',row.record.ability),'limits'));playerKnowledge.append(box);
  }
}
function setCard(row){
  const mon=element('article',undefined,'suggestion');
  mon.append(element('strong',playerName('species',row.species)+' @ '+playerName('items',row.item)),element('p',row.moves.map(move=>playerName('moves',move)).join(' · ')));
  mon.append(element('p',playerName('abilities',row.ability)+(row.mega_ability?' → '+row.mega_ability+' on Mega Evolution':'')+' · '+row.nature,'basis'));
  mon.append(element('p','Stat points: '+Object.entries(row.evs||{}).filter(([,n])=>n).map(([s,n])=>s.toUpperCase()+' '+n).join(' / '),'limits'));
  if(row.role)mon.append(element('p',row.role));
  if(row.item_source){const p=element('p',row.item_source.acquisition+(row.item_source.price_vp!==null?' · '+row.item_source.price_vp.toLocaleString()+' VP':'')+' · ','limits target-sources');p.append(publicLink('source',row.item_source.source));mon.append(p)}
  return mon;
}
async function saveTarget(action,status){
  try{const result=await api('/api/player/target',{action,built_exactly:action==='confirm_built',mode:displayedMode,plan_id:currentPlan.id,opponent_team:displayedOpponent,core:displayedCore,budget_vp:displayedBudget});status.textContent=result.status==='planned'?'Target saved. Build the six sets below, then confirm them for live advice.':'Exact build confirmed. Live advice now uses these moves, items, abilities and stat points.';await refreshPlayer()}catch(error){playerError.textContent=error.message}
}
let displayedOpponent=null, displayedCore=[], displayedBudget=0, displayedMode='box';
function renderPublic(result,index=0){
  if(!result.plans?.length){currentPlan=null;builderResults.replaceChildren(element('p',result.message,'status'));return}
  currentPlan=result.plans[index];const plan=currentPlan;builderResults.replaceChildren(element('h3',plan.name),element('p',result.message));
  if(result.plans.length>1){
    const options=element('div',undefined,'target-actions');
    result.plans.forEach((other,i)=>{
      const button=element('button',i===0?'Lowest matchup regret':'Alternative '+i);
      button.disabled=i===index;
      button.onclick=()=>renderPublic(result,i);
      options.append(button);
    });
    builderResults.append(options);
  }
  if(plan.matchups?.length){
    builderResults.append(element('h3','Matchup comparison'));
    builderResults.append(element('p',displayedOpponent?'Scouting the entered six. Opposing moves are estimated.':'Scouting representative M-C tournament teams. Weights count training submissions grouped by roster overlap.','limits'));
    const names=ids=>ids.map(id=>playerName('species',id)).join(' + ');
    for(const match of plan.matchups){
      const card=element('div',undefined,'notice');
      card.append(element('strong',names(match.opponent)),element('p','Lead '+names(match.lead)+' · Bring '+names(match.back)+' in reserve.'),
        element('p','Difficult opposing lead: '+names(match.danger_lead),'limits'));
      if(match.regret!==undefined)card.append(element('p','Gap to best candidate here: '+match.regret.toFixed(2)+' heuristic points'+(displayedOpponent?'':' · '+match.weight+' submissions'),'basis'));
      const check=element('button','Simulate opening turns');
      const output=element('div');
      check.onclick=async()=>{
        check.disabled=true;
        output.replaceChildren(element('p','Comparing first-turn replies…'));
        try{
          const run=await api('/api/team-builder/openings',{own_team_text:plan.export_text,opponent_team:match.opponent});
          const chosen=run.own_plans[run.recommended];
          output.replaceChildren(element('p','Simulated choice: '+names(chosen.lead)+' with '+names(chosen.back)+' in reserve.'));
          for(const cell of run.cells.filter(c=>c.own===run.recommended)){
            output.append(element('p','If they lead '+names(run.opponent_plans[cell.foe].lead)+', consider '+cell.actions.join(' + ')+'. Watch for '+cell.adverse_reply.join(' + ')+'.'));
          }
          const sets=element('details');
          sets.append(element('summary','Assumed opposing sets and search limits'));
          for(const mon of run.assumed_opponent){
            sets.append(element('p',playerName('species',mon.species)+' @ '+(playerName('items',mon.item))+' · '+
              playerName('abilities',mon.ability)+' · '+mon.moves.map(m=>playerName('moves',m)).join(' / ')));
          }
          sets.append(element('p','M-C team hypotheses and estimated stat spreads. Two lead plans per side, one turn, up to six joint actions per side and two seeds per pair. Scores estimate position quality.','limits'));
          output.append(sets);
        }catch(error){output.replaceChildren(element('p',error.message,'error'))}
        finally{check.disabled=false}
      };
      card.append(check,output);
      builderResults.append(card);
    }
  }
  const evidence=plan.evidence;
  builderResults.append(element('p',evidence?'Reviewed '+plan.reviewed_on+' · This six: '+evidence.six_submissions+' submissions across '+evidence.six_events+' events · Complete move/item/ability template: '+evidence.template_submissions+' submissions across '+evidence.template_events+' events.':'Zero new recruits · '+result.available_species+' eligible box species · '+result.training_teams+' source team submissions · score is a comparison heuristic, not a win rate.','basis'));
  builderResults.append(element('p',plan.team.map(row=>playerName('species',row.species)).join(' · ')));
  const targetStatus=element('p',playerProfile?.target_team?.id===plan.id&&playerProfile.target_team.status==='user_confirmed_built'?'Exact build confirmed for live advice.':'Recommended target — no new recruits needed in box mode.','status');builderResults.append(targetStatus);
  const actions=element('div',undefined,'target-actions');const save=element('button','Save as my target','primary');save.onclick=()=>saveTarget('save',targetStatus);
  const download=element('button','Download full team');download.onclick=()=>{const url=URL.createObjectURL(new Blob([plan.export_text],{type:'text/plain'}));const link=element('a');link.href=url;link.download=plan.id+'.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};actions.append(save,download);builderResults.append(actions);
  builderResults.append(element('p',plan.set_basis,'limits'));
  const grid=element('div',undefined,'target-grid');for(const row of plan.team)grid.append(setCard(row));builderResults.append(grid);
  builderResults.append(element('p',displayedMode==='box'?'Estimated held-item purchases: '+plan.item_purchase_vp.toLocaleString()+' VP if none are already owned. Starting items are assumed available; training costs extra.':'Public shop subtotal: '+plan.public_shop_subtotal_vp.toLocaleString()+' VP. Recruitment and training cost extra.','status'));
  if(displayedMode==='meta' && !displayedOpponent)builderResults.append(element('h3','Template playbook'));
  for(const mode of (displayedMode==='meta' && !displayedOpponent ? plan.selection_modes : [])){const box=element('div',undefined,'notice');box.append(element('strong',mode.name),element('p','Lead: '+mode.lead.map(id=>playerName('species',id)).join(' + ')+' · Back: '+mode.back.map(id=>playerName('species',id)).join(' + ')),element('p',mode.when));builderResults.append(box)}
  for(const step of plan.game_plan)builderResults.append(element('p',step));
  const warnings=element('details');warnings.append(element('summary','Matchup warnings & limitations'));for(const warning of plan.warnings)warnings.append(element('p',warning,'limits'));builderResults.append(warnings);
  const confirm=element('details');confirm.append(element('summary','I have built this exact team — use it for live advice'),element('p','Confirm only after your in-game team matches all six sets above. This records your confirmation; it does not change the game.'));
  const confirmed=element('button','Confirm exact build');confirmed.onclick=()=>saveTarget('confirm_built',targetStatus);confirm.append(confirmed);builderResults.append(confirm);
  if(plan.upgrades?.length){const upgrades=element('details');upgrades.append(element('summary','Later upgrades · one Pokémon at a time'),element('p','These are opportunities if offered, not a requirement to refresh the ranch or spend tickets. Add an acquired Pokémon above to recompute.'));for(const upgrade of plan.upgrades)upgrades.append(element('p',playerName('species',upgrade.species)+': '+upgrade.reason));builderResults.append(upgrades)}
  const replica=plan.replica_alternative;if(replica){const alt=element('details');alt.append(element('summary','Latest champion Replica alternative: Puebla, October 25'),element('strong',replica.name),element('p',replica.species.map(id=>playerName('species',id)).join(' · ')),element('p','Published Replica codes: '+replica.codes.join(' / '),'status'),element('p',replica.instructions));const p=element('p',undefined,'target-sources');p.append(publicLink('Puebla result & codes',replica.source),document.createTextNode(' · '),publicLink('How Replica Teams work',replica.mechanics_source));alt.append(p);builderResults.append(alt)}
  const sources=element('details');sources.className='target-sources';sources.append(element('summary','Research sources & team export'));for(const source of plan.sources){const p=element('p');p.append(publicLink(source.title,source.url));sources.append(p)}
  for(const pair of plan.pairs||[])if(pair.supported)sources.append(element('p',pair.species.map(id=>playerName('species',id)).join(' + ')+': '+pair.teams+' submitted teams across '+pair.events+' events. Pair frequency is not a win rate.','limits'));
  for(const event of plan.evidence?.events||[]){const url=event.sources.find(source=>source.url.endsWith('/details'))?.url;if(url){const p=element('p');p.append(publicLink(event.name+' · '+event.date.slice(0,10),url));sources.append(p)}}
  const raw=element('textarea');raw.className='target-export';raw.readOnly=true;raw.setAttribute('aria-label','Full Champions team export');raw.value=plan.export_text;sources.append(raw,element('p','Champions uses 66 total stat points, at most 32 per stat. The EVs label is the simulator import syntax.','limits'));builderResults.append(sources);
}
scanCheck.onchange=async()=>{try{await api('/api/player/scanning',{enabled:scanCheck.checked})}catch(error){scanCheck.checked=!scanCheck.checked;playerError.textContent=error.message}};
async function rebuildTeam(){
  if(builderBusy)return;
  builderBusy=true;
  const controls=[addBox,collectionButton,scoutButton,modeSelect];
  for(const control of controls)control.disabled=true;
  playerError.textContent='';
  try{
    const opponent=scoutingOpponent();
    const core=builderMode==='box' ? coreInput.value.split(',').map(n=>n.trim()).filter(Boolean) : [];
    const budget=Number(budgetInput.value);
    const result=await api('/api/team-builder',{mode:builderMode,budget_vp:budget,opponent_team:opponent,core});
    displayedOpponent=opponent;
    displayedCore=core;
    displayedBudget=budget;
    displayedMode=builderMode;
    renderPublic(result);
    boxSignature=collectionSignature(playerProfile);
  }catch(error){
    playerError.textContent=error.message;
  }finally{
    builderBusy=false;
    for(const control of controls)control.disabled=false;
  }
}
collectionButton.onclick=rebuildTeam;modeSelect.onchange=()=>{builderMode=modeSelect.value;coreLabel.hidden=builderMode!=='box';rebuildTeam()};
addBox.onclick=async()=>{const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');const names=boxInput.value.split(/[,\n]+/).map(s=>s.trim()).filter(Boolean);const ids=names.map(name=>playerCatalog.species.find(row=>normalize(row.name)===normalize(name)||row.id===normalize(name))?.id);if(!names.length||ids.some(id=>!id)){playerError.textContent='Enter recognized Pokémon names, separated by commas or new lines.';return}try{await api('/api/player/inventory',{pokemon:ids.map(species=>({species,access:boxTrial.checked?'trial':'permanent'}))});boxInput.value='';await refreshPlayer();await rebuildTeam()}catch(error){playerError.textContent=error.message}};
async function setupBuilder(){
  try{playerCatalog=await api('/api/player/catalog');await refreshPlayer();budgetInput.value=Math.min(5000,playerProfile.vp??5000);await rebuildTeam()}
  catch(error){playerError.textContent=error.message}
}
function practiceTeam(sheet){
  if(!sheet.sets)return setupBuilder();
  const older=element('details');
  older.append(element('summary','Previous M-C builder and collection'),...Array.from(playerBody.childNodes));
  older.addEventListener('toggle',()=>{if(older.open&&!playerProfile)setupBuilder()});
  playerHeading.querySelector('h2').textContent='Salamence + Sneasler';
  playerHeading.querySelector('.pill').textContent='Champions · M-D';
  const grid=element('div',undefined,'target-grid');
  playerBody.append(element('p','Practice six · HP / Atk / Def / SpA / SpD / Spe. Load only if these sets match your game.','status'),grid,older);
  for(const s of sheet.sets){
    const card=element('article',undefined,'suggestion');
    card.append(element('strong',s.name+' @ '+s.item),
      element('p',s.nature+' · '+s.ability+(s.mega?' → '+s.mega.ability:''),'basis'),
      element('p',s.moves.join(' · ')),element('p','SP · '+s.points.join(' / ')),
      element('p','Level 50 · '+s.stats.join(' / ')));
    if(s.mega)card.append(element('p','Mega · '+s.mega.stats.join(' / ')));
    grid.append(card);
  }
}
api('/api/live/practice').then(practiceTeam).catch(error=>{playerError.textContent=error.message;setupBuilder()});
setInterval(async()=>{if(builderBusy||!playerProfile)return;try{const latest=await api('/api/player');if(collectionSignature(latest)!==boxSignature){await refreshPlayer();await rebuildTeam()}}catch{}},10000);
const publicPreviousRender=render;let publicWasInMatch=false;
render=function(state){
  publicPreviousRender(state);
  const inMatch=!!state.manual_match || (state.status==='live'&&Date.now()-Date.parse(state.captured_at)<8000&&
    ['preview','move_selection','target_selection','switch_selection','battle_animation'].includes(state.observation?.phase));
  if(inMatch!==publicWasInMatch){
    playerSection.hidden=inMatch;
    if(inMatch&&!compact)document.querySelector('main').scrollIntoView({block:'start'});
  }
  publicWasInMatch=inMatch;
  if(state.manual_match&&!state.autoplay?.active)$('autoplay').hidden=true;
};
