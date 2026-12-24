'use strict';
const {generate}=require('../backline_audit/panel.cjs'),s=require('../backline_audit/other-sixes.json'),prev=require('../backline_audit/panel.json');
const panel=generate(s,{salt:'outer-reserve-native-89c',tags:['rain','snow','sand','commander','room','tailwind','defensive','terrain'],exclude:prev.rows.map(r=>r.six)});
module.exports=panel;if(require.main===module)console.log(JSON.stringify(panel,null,2));
