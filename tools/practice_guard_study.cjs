'use strict';
// Fixed-case diagnostic: paired frozen-policy continuations on common
// outcome seeds, disjoint from the seeds used to nominate/confirm a change.
const {cases}=require('./practice_guard_cases.cjs');
const {audit}=require('./practice_winpath_positions.cjs');
const {nominees,runPolicy}=require('./practice_guard_terminal.cjs');
for(const f of cases)for(const role of [1,2]){
 const r=audit(f,role,runPolicy,nominees);console.log(JSON.stringify(r));
}
