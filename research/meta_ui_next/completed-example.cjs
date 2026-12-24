'use strict';
// No replay reader. This producer starts its OWN match, runs inference on each
// present public prefix and only emits a playback after a verified native finish.
const {createHash}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {run,options,atomic}=require('./arena.cjs'),{head,mainBody,policy}=require('./page.cjs');
const script=`'use strict';{const frames=Array.from(document.querySelectorAll('main'));let step=0;function show(){frames.forEach((f,i)=>f.hidden=i!==step);window.scrollTo(0,0);if(step<frames.length-1){const d=step===0?7000:frames[step].dataset.phase==='move'?17000:7000;step++;setTimeout(show,d);}}if(!matchMedia('(prefers-reduced-motion: reduce)').matches)show();}`;
function playback(frames){
 if(!Array.isArray(frames)||frames.at(-1)?.phase!=='complete'||!frames.at(-1).exported)throw Error('Only a verified, complete native match can be exported.');
 const sha=createHash('sha256').update(script).digest('base64');
 return head('Kirlia · Recorded M-D practice',policy+"; script-src 'sha256-"+sha+"'")+"<aside style='padding:6px 16px;text-align:center;font:13px system-ui;color:#aabbb5'>Completed practice recording · automatically advances. With reduced motion or scripts off, scroll to read each phase.</aside>"+frames.filter(f=>f.phase!=='initializing'&&!f.pending).map(f=>mainBody({...f,playback:true})).join('')+'<script>'+script+'</script></body></html>';
}
async function produce(){
 if(process.argv.slice(2).length)throw Error('This example accepts no external source or options.');
 const frames=[];const r=await run(options(['--seed','121','--commander-example','--experimental-actor','--pace-ms','0']),{onPage:s=>frames.push(s)});
 if(!r.complete||r.unavailable)throw Error('Complete, independently replayed local game and all assessments required.');
 const file=path.join(path.dirname(r.page),'Corrected Commander actor practice.html');await atomic(file,playback(frames));
 console.log(file);return {file,result:r,logHash:JSON.parse(fs.readFileSync(r.log)).public_transcript_sha256};
}
module.exports={playback,produce};if(require.main===module)produce().catch(e=>{console.error(e.message);process.exitCode=1;});
