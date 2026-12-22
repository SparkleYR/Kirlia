// Run against the local M-D service. No phone, profile writes or live decisions.
import { chromium } from '../../vgc/node_modules/playwright-core/index.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
const views=JSON.parse(execFileSync('python',['tests/python/test_manual_policy.py'],{
  env:{...process.env,PYTHONPATH:'src/python'},encoding:'utf8'
}))
const browser=await chromium.launch({channel:'chrome',headless:true})
try {
  for(const width of [1360,390]){
    const p=await browser.newPage({viewport:{width,height:840}})
    p.setDefaultTimeout(6500)
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    const mode={active:false,state:'idle',message:'Ready'}
    let state={status:'disconnected',autoplay:mode,loaded_six:views.preview.own_team.map(m=>m.name)}
    await p.route('**/api/live',route=>route.fulfill({json:{...state,captured_at:new Date().toISOString()}}))
    await p.route('**/api/player*',route=>route.fulfill({json:{}}))
    await p.goto('http://127.0.0.1:8765/')
    const logName='manual-20261221T080002Z-000002.jsonl';
    const logBody='{"kind":"match_end","status":"completed_manual"}\n';
    let logAvailable=false;
    await p.route('**/api/live/log/latest',route=>logAvailable
      ? route.fulfill({body:logBody,headers:{'Content-Type':'application/x-ndjson','Content-Disposition':`attachment; filename="${logName}"`}})
      : route.fulfill({status:404,json:{error:'No completed battle log is available yet.'}}));
    const logButton=p.getByRole('button',{name:'Download log',exact:true});
    await logButton.click();
    await p.getByRole('status').filter({hasText:'No completed battle log is available yet.'}).waitFor();
    logAvailable=true;
    const [download]=await Promise.all([p.waitForEvent('download'),logButton.click()]);
    assert.equal(download.suggestedFilename(),logName);
    const chunks=[];
    for await(const chunk of await download.createReadStream())chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString(),logBody);
    assert.equal(await p.locator('#download-log-status').isHidden(),true);
    const {manual_policies}=await (await p.request.get('http://127.0.0.1:8765/api/live/model')).json()
    assert.equal(manual_policies.ready,true)
    assert.equal(manual_policies.preview_sha256,views.preview.preview_engine.policy.id)
    assert.equal(manual_policies.actor_sha256,views.moves.analysis.policy.id)
    const grid=p.locator('#team-builder .target-grid article')
    await grid.first().waitFor()
    assert.equal(await grid.count(),6)
    assert.match(await grid.first().innerText(),/Aerilate/)
    assert.match(await grid.last().innerText(),/White Herb/)
    await p.locator('#autoplay-team-status').filter({hasText:/Loaded in Kirlia · Salamence.*Sneasler/}).waitFor()
    const member={name:'Sneasler',ability:'Unburden',nature:'Jolly',moves:['Fake Out'],evs:{spe:32}}
    const lock={mode:'Casual Doubles',id:1,own_team:[member],playing:true}
    state={status:'live',connected:true,autoplay:mode,manual_match:lock,observation:{phase:'preview'}}
    await p.getByText(/match locked/).waitFor()
    await p.locator('#own-team').getByText('Unburden · Jolly').waitFor()
    assert.ok(await p.locator('#team-builder').isHidden())
    const advice=p.locator('#suggestions article').first()
    state.observation=views.preview
    await advice.getByText(/Self-play preview/).waitFor()
    assert.ok((await advice.innerText()).includes(views.preview.suggestions[0].title))
    state.observation=views.moves
    await advice.getByText(/Self-play moves/).waitFor()
    assert.equal(await p.locator('#suggestions article').count(),1)
    assert.equal(views.moves.suggestions.length,1)
    assert.ok(views.moves.analysis.alternatives.length)
    assert.equal(views.preview.suggestions.length,1)
    await advice.getByText('Score breakdown').click()
    await advice.getByText(/self-play bonus/).waitFor()
    const originalCard=await advice.elementHandle()
    await p.waitForTimeout(1150)
    assert.equal(await originalCard.evaluate(el=>el.isConnected),true)
    state.observation=views.target
    await p.getByText(/menu reference/).waitFor()
    assert.equal(await p.locator('#suggestions article').count(),1)
    assert.ok((await advice.innerText()).includes(views.moves.suggestions[0].title))
    lock.brought=['salamence','rillaboom','heatran','primarina']
    lock.own_team=views.preview.own_team
    lock.last_state={turn:3,sides:{own:{tailwind:{remaining:[3,3]}}},pokemon:{own:{rillaboom:{fainted:true},heatran:{health:'187/187'}}}}
    state.observation={phase:'switch_selection',suggestions:[{title:'Replace Rillaboom with Heatran',
      why:'Select Heatran and choose Switch in.',basis:'Forced replacement',plan_kind:'replacement'}]}
    await advice.getByText(/Replace Rillaboom/).waitFor()
    await p.getByText(/Your Tailwind \(3 turns\)/).waitFor()
    await p.getByText(/Your four.*Rillaboom \(out\).*Heatran 187/).waitFor()
    state.observation={phase:'outside_match'}
    await p.getByText('Battle · reading screen').waitFor()
    assert.ok(await p.locator('#team-builder').isHidden())
    const row={title:'Paired action',why:'Reason',basis:'Simulation',first_turn_mean:.3,first_turn_worst:-.2,score:.4,score_gap:0}
    for(const phase of ['move_selection','target_selection']){
      state.observation={phase,decision_reference:[row],reference_context:{opponent_options:[{name:'Heatran',moves:[]}]}}
      await p.locator('#phase').getByText(phase.replace('_',' ')).waitFor()
      await p.getByText(/menu reference/).waitFor()
      await p.getByText('Paired action').waitFor()
      if(phase==='move_selection')await p.getByText('Score breakdown').click()
      await p.getByText(/First-turn position change/).waitFor()
      await p.locator('#opponent-options').getByText('Heatran').waitFor()
    }
    state.status='paused'
    await p.getByText('Paired action').waitFor({state:'hidden'})
    assert.ok(await p.locator('#team-builder').isHidden())
    state={status:'live',autoplay:mode,observation:{phase:'result'}}
    await grid.first().waitFor()
    assert.ok(await p.getByText(/match locked/).isHidden())
    assert.deepEqual(errors,[])
    await p.close()
    console.log('Manual dashboard PASS',width)
  }
} finally {await browser.close()}
