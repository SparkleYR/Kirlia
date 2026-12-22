'use strict';
const {progressRecord}=require('./bench_clock_games.cjs');
const reasons=new Set(['clock:projection','clock:adapter','nonjoint gate','adapter error','adapter invalid_input','adapter unavailable','adapter timeout','timeout','deadline_already_elapsed','worker_error','worker_send_error','worker_start_error','policy_error','no_legal_incumbent','closed','complete','no legal incumbent']);
const rejection=new Set(['received_at_or_after_deadline','mapped_at_or_after_deadline','no_actions','mapping_error','not_legal']);
function telemetry(r,{adapterRetirement,workerRetirement,returnAt,retiredAt}){
 const row=progressRecord(r,'offline');
 delete row.decision_id;delete row.node_snapshot_at;
 const time=t=>Number.isFinite(t)?t:null;
 const start=Number.isFinite(r.decision_started_at)?r.decision_started_at:r.finished_at-r.total_ms;
 const relative=t=>Number.isFinite(t)&&Number.isFinite(start)?t-start:null;
 const trace=r.phase_snapshot??null;
 return {...row,phase_trace:trace,reason:reasons.has(r.reason)?r.reason:'other',
   public_log_end_ms:time(r.public_log_ms),legal_end_ms:r.public_log_ms+r.legality_ms,
   projection_end_ms:r.view_ms==null?null:r.public_log_ms+r.legality_ms+r.view_ms,
   worker_submit_ms:relative(r.watchdog_started_at),dispatch_ms:time(r.dispatch_ms),cutoff_ms:relative(r.deadline_at),
   return_ms:relative(returnAt),retirement_end_ms:relative(retiredAt),
   adapter_retirement_ms:time(adapterRetirement),worker_retirement_ms:time(workerRetirement?.retirement_wait_ms),
   events:(r.events||[]).map(e=>({kind:e.kind==='candidate'?'candidate':e.kind==='complete'?'complete':e.kind==='late_message'?'late_message':'other',
    stage:['actor','screened','refined','stock-search','independent','defensive'].includes(e.stage)?e.stage:null,
    parent_received_ms:time(e.parent_received_ms),worker_elapsed_ms:time(e.worker_elapsed_ms),mapping_ms:time(e.mapping_ms),
    mapped_ms:time(e.mapped_ms),accepted:!!e.accepted,reason:rejection.has(e.reason)?e.reason:null})),events_truncated:r.events_truncated??0};
}
module.exports={telemetry};
