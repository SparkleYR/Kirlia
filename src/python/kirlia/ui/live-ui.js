// Additional battle context, with all external/OCR strings rendered as text.
const adviceRoot=$('suggestions').parentElement;
const effectRoot=element('div');effectRoot.id='effects';
adviceRoot.insertBefore(effectRoot,$('suggestions'));
const forecastRoot=element('div');forecastRoot.id='opponent-options';
adviceRoot.insertBefore(forecastRoot,$('limits'));
const assumptions=element('details');assumptions.append(element('summary','Model assumptions & coverage'));
const assumptionText=element('pre');assumptions.append(assumptionText);adviceRoot.append(assumptions);
let modelReadiness=null;
let autoplayBusy=false;
let autoplayLatest=null;
let autoplayError='';
function renderAutoplay(info){
  autoplayLatest=info;
  $('autoplay').hidden=!info;
  if(!info)return;
  $('phone-mode').textContent=info.state==='recording'||info.manual_recording?'USB · recording':info.active?'USB · autoplay':'USB · read only';
  $('autoplay-state').textContent=info.state;
  $('autoplay-state').className='pill'+(info.active?' live':'');
  $('autoplay-message').textContent=autoplayError||(info.manual_recording?'Recording this match locally · '+(info.manual_mode||'Manual'):info.ready&&!info.active&&info.state==='idle'?'Ranked Doubles lobby verified. Start one match when ready.':info.message);
  $('autoplay-team-status').textContent=info.has_team?'Team loaded. Preview checks the registered roster.':'Load the tested team or import your current six below.';
  $('autoplay-start').disabled=autoplayBusy||info.active||!info.ready||!info.has_team;
  $('autoplay-stop').disabled=autoplayBusy||!info.active;
  $('autoplay-stop').textContent=info.state==='recording'?'Stop recording':'Stop autoplay';
  $('autoplay-team').disabled=autoplayBusy||info.active||info.manual_recording;
  $('reset').disabled=info.active;
  $('autoplay-path').textContent=info.session?'out/live/'+info.session+'/'+info.trace:'';
}
$('download-log').onclick=async event=>{
  const button=event.currentTarget;
  const status=$('download-log-status');
  button.disabled=true;
  status.hidden=true;
  try{
    const response=await fetch('/api/live/log/latest',{cache:'no-store'});
    if(response.status===404)throw Error('No completed battle log is available yet.');
    if(!response.ok)throw Error('Could not download the battle log.');
    const filename=/filename="([^"]+)"/.exec(response.headers.get('Content-Disposition')||'')?.[1];
    const url=URL.createObjectURL(await response.blob());
    const link=element('a');
    link.href=url;
    link.download=filename||'kirlia-battle-log';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(error){
    status.textContent=error.message;
    status.hidden=false;
  }finally{
    button.disabled=false;
  }
};
async function autoplayRequest(path){
  autoplayError='';
  autoplayBusy=true;
  renderAutoplay(autoplayLatest);
  try{await api('/api/autoplay/'+path,{});await poll()}
  catch(error){autoplayError=error.message}
  finally{autoplayBusy=false;renderAutoplay(autoplayLatest)}
}
$('autoplay-start').onclick=()=>autoplayRequest('start');
$('autoplay-stop').onclick=()=>autoplayRequest('stop');
$('autoplay-team').onclick=()=>autoplayRequest('load-tested-team');
const captureRoot=element('p',undefined,'limits');adviceRoot.insertBefore(captureRoot,effectRoot);
api('/api/live/model').then(result=>{modelReadiness=result}).catch(()=>{});
const originalRender=render;
render=function(state){
  originalRender(state);
  renderAutoplay(state.autoplay);
  if(state.loaded_six?.length===6){
    $('autoplay-team-status').textContent='Loaded in Kirlia · '+state.loaded_six.join(' / ');
  }
  const fresh=state.status==='live' && state.captured_at && (Date.now()-Date.parse(state.captured_at))/1000<8;
  const raw=fresh?state.observation:null;
  const view=raw?.decision_reference?.length ? {...raw,...raw.reference_context} : raw;
  const telemetry=state.telemetry;
  captureRoot.textContent=telemetry?.captured ? 'USB '+Number(telemetry.capture_hz).toFixed(1)+' fps · analyzed '+Number(telemetry.analysis_hz||0).toFixed(1)+' fps · queued '+telemetry.backlog+' · dropped '+telemetry.dropped_frames+' · OCR retries '+telemetry.recognition_errors : 'Sampling rates appear after the phone connects.';
  if(state.archive_error)captureRoot.textContent+=' · Log write failed: '+state.archive_error;
  const learning=state.learning||view?.analysis?.learning||modelReadiness?.learning;
  if(learning)captureRoot.textContent+=learning.error ? ' · Local learning paused · '+learning.error :
    ' · Learned from '+learning.games+' ranked games · '+learning.reveals+' move reveals';
  effectRoot.replaceChildren();forecastRoot.replaceChildren();assumptionText.textContent='';
  if(!view){
    $('limits').textContent='Recommendations compare conditional Champions simulations. Unknown sets and missed effects can change the outcome.';
    if(modelReadiness){
      const learned=modelReadiness.opponent_model;
      const policies=modelReadiness.manual_policies;
      if(policies){
        assumptionText.textContent=policies.ready ?
          'M-D manual doubles · self-play ready\nPreview '+policies.preview_sha256.slice(0,12)+' · moves '+policies.actor_sha256.slice(0,12)+
          '\nLoad your exact six before preview. The first recommendation shows which model ran.' :
          'M-D self-play unavailable. '+policies.reason;
        return;
      }
      assumptionText.textContent='Mechanics: '+modelReadiness.backend+'\nSet data: '+(modelReadiness.meta?.month||'unavailable')+' Champions M-C\n'+
        'Replay model loaded: '+(modelReadiness.loaded_replay_model?'yes':'no')+'\n'+
        (learned?.test_actions?'Separate test games: '+learned.test_replays+'; executed actions: '+learned.test_actions+'\nTop-1 / top-3: '+
          (learned.metrics.model.top1*100).toFixed(1)+'% / '+(learned.metrics.model.top3*100).toFixed(1)+'%\nPublic ladder uploads; experimental move-choice baseline.':'');
      const tournament=modelReadiness.tournament_model;
      assumptionText.textContent+='\n\nTournament set model loaded: '+(modelReadiness.loaded_tournament_model?'yes':'no');
      if(tournament?.metrics)assumptionText.textContent+='\n'+tournament.train_events+' training events; '+tournament.test_events+' later test events; '+tournament.test_pokemon_sets+' test sets.\nFour-move set recall: '+(100*tournament.metrics.model_recall4).toFixed(1)+'%; baseline '+(100*tournament.metrics.baseline_recall4).toFixed(1)+'%.\nTeam sheets predict set contents. They do not label actions, targets or switches.';
    }
    return;
  }
  for(const side of ['own','opponent']){
    const rows=(view.active?.[side]||[]).map(row=>{
      const known=(view[side==='own'?'own_team':'opponent_team']||[]).find(mon=>mon.species===row.species);
      const battle=row.battle||{},parts=[];
      if(battle.status)parts.push(battle.status.toUpperCase());
      for(const [stat,stage] of Object.entries(battle.boosts||{}))if(stage)parts.push(stat+' '+(stage>0?'+':'')+stage);
      for(const name of Object.keys(battle.volatiles||{})){
        if(name==='itemlost'){
          if(known?.ability==='Unburden')parts.push('Unburden ×2');
        }else parts.push(name);
      }
      return {...row,item:battle.item_active===false?'Item spent':known?.item,types:[...(row.types||[]),...parts]};
    });
    roster(side+'-active',rows);
  }
  const ledger=view.battle_state||state.manual_match?.last_state;
  if(ledger){
    const field=Object.values(ledger.field||{}).filter(Boolean).map(effect=>{
      const [lo,hi]=effect.remaining||[];
      return effect.id+(lo==null?'':' ('+(lo===hi?lo:lo+'–'+hi)+(hi===1?' turn)':' turns)'));
    });
    for(const side of ['own','opponent'])for(const [name,effect] of Object.entries(ledger.sides?.[side]||{})){
      if(effect){
        const [lo,hi]=effect.remaining||[];
        field.push((side==='own'?'Your ':'Foe ')+(name==='tailwind'?'Tailwind':name)+
          (hi!=null?' ('+(lo===hi?hi:lo+'–'+hi)+(hi===1?' turn':' turns')+')':''));
      }
    }
    effectRoot.append(element('p',(ledger.turn?'Turn '+ledger.turn+' · ':'')+(field.length?field.join(' · '):'No field effect confirmed')+' · partial observations','status'));
    const four=view.brought||state.manual_match?.brought;
    if(four?.length===4){
      const roster=view.own_team||state.manual_match?.own_team||[];
      const labels=four.map(id=>{
        const mon=ledger.pokemon?.own?.[ledger.forms?.own?.[id]||id];
        return (roster.find(m=>m.species===id)?.name||id)+(mon?.fainted?' (out)':mon?.health?' '+mon.health:'');
      });
      effectRoot.append(element('p','Your four · '+labels.join(' / '),'status'));
    }
  }
  const reads=view.team_reads||view.analysis?.team_reads||[];
  if(view.team_modes?.length)effectRoot.append(element('p','Likely plans · '+view.team_modes.join(' / '),'notice'));
  if(reads.length){
    forecastRoot.append(element('h3','Likely builds'));
    for(const read of reads){
      const e=read.evidence;
      const parts=['item','ability'].filter(k=>read[k]).map(k=>read[k]+' ('+e[k+'_matches']+'/'+e.matches+')');
      const box=element('div',undefined,'notice');
      box.append(element('strong',[read.name,...parts].join(' · ')));
      if(read.mega)box.append(element('div','If '+read.mega+' · '+read.mega_ability+' · base Speed '+read.base_speed));
      if(read.signals?.length)box.append(element('div','Watch for '+read.signals.join(' · ')));
      const peers=e.partners===5?'Same six':e.partners?'At least '+e.partners+' matching teammates':'All compatible sets';
      box.append(element('div',peers+' · '+e.events+' events · '+e.top_eight+' top-eight finishes','limits'));
      forecastRoot.append(box);
    }
    forecastRoot.append(element('p','Inferred from M-D registrations. Multiple stones can be held. Only one Mega Evolution is available.','limits'));
  }
  if(view.opponent_options?.length){
    forecastRoot.append(element('h3','Opposing options'));
    forecastRoot.append(element('p','Percentages describe moves on source sets, not the chance of the next action.','limits'));
    for(const foe of view.opponent_options){
      const box=element('div',undefined,'notice');box.append(element('strong',foe.name));
      if(foe.action_model)box.append(element('p',view.analysis?.regulation==='M-D'?'M-D opponent move forecast':'Replay-ranked options · experimental move-choice model','limits'));
      if(foe.set_model)box.append(element('p',foe.registrations!=null?
        'M-D · '+foe.registrations+' registrations across all builds':'Compatible tournament sets · hidden-set hypotheses','limits'));
      for(const move of foe.moves||[]){
        box.append(element('div',move.move+' · '+(move.revealed?'revealed':move.set_frequency!=null?Math.round(move.set_frequency*100)+'% of source sets':'unconfirmed')+(move.category==='Status'?' · '+move.effect:'')));
      }
      const items=(foe.items||[]).map(row=>row.name+' '+Math.round(row.set_frequency*100)+'%').join(', ');
      const abilities=(foe.abilities||[]).map(row=>row.name+' '+Math.round(row.set_frequency*100)+'%').join(', ');
      if(items)box.append(element('p','Unconfirmed items: '+items,'limits'));
      if(foe.item_hypotheses?.length)box.append(element('p','Possible items by set weight · '+
        foe.item_hypotheses.map(r=>r.name+' '+Math.round(r.weight*100)+'%').join(', '),'limits'));
      if(abilities)box.append(element('p','Unconfirmed abilities: '+abilities,'limits'));
      forecastRoot.append(box);
    }
    if(view.meta?.month)forecastRoot.append(element('p','Source: '+view.meta.month+' Champions M-C · '+Number(view.meta.battles).toLocaleString()+' Showdown battles · '+view.meta.rating+' rating weighting.','limits'));
  }
  const model=view.analysis||{};
  const policy=view.preview_engine?.policy||model.policy;
  assumptionText.textContent=[model.backend||(policy?.kind==='preview'?'Pokémon Showdown Champions':'Analysis unavailable'),model.status||'',
    policy?.active ? 'M-D self-play '+policy.kind+' · '+policy.id.slice(0,12)+' · '+policy.candidates+' candidates' : '',
    model.model_id ? 'M-D opponent forecast '+model.model_id.slice(0,12) : '',
    model.search?.policy_rollouts ? 'Longer self-play branches · '+model.search.policy_rollouts.finished+
      ' finished · '+model.search.policy_rollouts.abstained+' unresolved. Opposing reserves may be hypothetical.' : '',
    model.search?.requested_turns ? 'Search compared '+model.search.second_turn_positions+' second-turn positions and '+
      model.search.continuation_nodes+' follow-up pairs. Endgame rollouts played '+(model.search.endgame_nodes||0)+' additional turns across branches.' : '',
    ...(model.assumptions||[]),...(model.limits||[]),
    ...((view.speed_estimates||[]).map(row=>(row.conditional_mega?'If '+row.conditional_mega+' · '+row.ability:row.actor)+
      ' · sampled Speed '+row.min+(row.max===row.min?'':'–'+row.max))),
    ...(model.coverage||[]).map(row=>'Joint actions sampled: '+row.screened.join(' × ')+' of '+row.legal.join(' × ')),
    ledger?.turn_source||''].join('\n');
  const learned=view.opponent_model;
  const tournament=model.tournament_model;
  if(tournament?.metrics)assumptionText.textContent+='\n\nTournament set model: '+tournament.train_events+' training / '+tournament.test_events+' later test events; set recall '+(100*tournament.metrics.model_recall4).toFixed(1)+'%.\nTraining and test events exclude overlapping players and identical teams. Action accuracy is evaluated separately.';
  if(learned?.test_actions){
    const scores=learned.metrics;
    assumptionText.textContent+='\n\nReplay experiment: '+learned.training_replays+' training games / '+learned.test_replays+' separate test games.\n'+
      'Next executed move: '+(scores.model.top1*100).toFixed(1)+'% top-1; baseline '+(scores.set_frequency_baseline.top1*100).toFixed(1)+'%.\n'+
      'Used in live advice: '+(modelReadiness?.loaded_replay_model?'yes':'no')+'. '+learned.gate;
  }
};
const correctionDetails=$('configuration').parentElement;
const correctionHelp=correctionDetails.querySelector('p');
correctionHelp.textContent='Paste a full Showdown team export, or JSON corrections. Champions uses 0–32 stat points per stat and 66 total (evs), plus nature and ability. JSON also accepts observed status (slp/brn/par/psn/tox/frz or null) and boosts per Pokémon.';
$('save').onclick=()=>{
  try{
    const text=$('configuration').value.trim();
    action('/api/live/configure',text.startsWith('{')?JSON.parse(text):{own_team_text:text});
  }catch(error){$('error').textContent=error.message}
};
