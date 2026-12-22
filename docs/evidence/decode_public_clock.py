"""Decode compact public clock CSV into the exact-report-equivalent JSONL."""
import csv,json,math,sys
from pathlib import Path
STAGE_KEYS=('actor','defensive','independent','refined','screened','stock-search')
STAGES=set(STAGE_KEYS)
FALLBACK={'timeout','no_legal_incumbent','adapter invalid_input','deadline_already_elapsed','clock:projection','clock:adapter','nonjoint gate','adapter error','adapter unavailable','adapter timeout','worker_error','worker_start_error','worker_send_error','policy_error','closed','complete','no legal incumbent'}
STATUS={'scenarios_only','public-view-defender','adapter_error','invalid_input','unavailable','waiting'}
REASON=FALLBACK|{'budget','stale_state','deadline','adapter-clock'}
NODE_MODE={'engine_not_invoked','shared_choose_counter_at_parent_cutoff','defender_last_reported_incumbent','unobserved_counter_last_incumbent'}
SIDES=('practice','reference')
WARM=('forecast_ms','policy_ms','reference_ms','final_cleanup_ms')
GAME={'score':'n','censored':'b','error':'b','turn':'i','wall_ms':'n'}
DECISION={**dict.fromkeys('turn accepted received late rejected parent_rejected completed_stage_count worker_restarts nodes expansions last_incumbent_nodes nodes_observed_at_cutoff production_worlds requested_engine_worlds depth'.split(),'i'),
          **dict.fromkeys('total_ms public_log_ms legality_ms view_ms adapter_ms python_preparation_ms python_construction_ms engine_ms mapping_ms worker_start_ms worker_ready_ms first_valid_ms last_valid_ms publication_ms forecast_cleanup_ms policy_cleanup_ms deadline_overrun_ms node_snapshot_lag_ms'.split(),'n'),
          **dict.fromkeys('verified_model joint returned_after_deadline timed_out clock_expired stale node_count_lower_bound nodes_lower_bound fallback_used error'.split(),'b'),
          'fallback':FALLBACK,'fallback_policy':{'first-legal'},'stage':STAGES,'status':STATUS,'reason':REASON,'nodes_cost_semantics':NODE_MODE}
GAME_COLS=['game','roster','archetype','arm','seed','seat','lead']+list(GAME)+list(WARM)+['replacements_'+s for s in SIDES]
DECISION_COLS=['game','side','decision_index','incumbent_offset_ms','incumbent_stage']+list(DECISION)+['stage_ms_'+s for s in STAGE_KEYS]
def parse(v,kind):
    if v=='~':return None
    if kind=='b':
        if v not in ('0','1'):raise ValueError('Bad bool')
        return v=='1'
    if kind=='i':return int(v)
    if kind=='n':
        try:return int(v)
        except ValueError:
            z=float(v)
            if not math.isfinite(z):raise ValueError('Nonfinite')
            return z
    if v not in kind:raise ValueError('Bad enum')
    return v
def extract(row,fields):return {k:parse(row[k],kind) for k,kind in fields.items() if row[k]!=''}
def records(file,columns):
    with file.open(newline='',encoding='utf8') as f:
        rdr=csv.DictReader(f)
        if rdr.fieldnames!=columns:raise ValueError('Unexpected CSV schema')
        yield from rdr
def load(folder):
    folder=Path(folder);ident=json.loads((folder/'identity.json').read_text())
    games={}
    for row in records(folder/'games.csv',GAME_COLS):
        k=int(row['game'])
        if k in games:raise ValueError('Duplicate game index')
        g={**ident,**{k:row[k] for k in ('roster','archetype','arm','lead')},
           'seed':int(row['seed']),'seat':int(row['seat']),'swap':row['seat']=='2',
           **extract(row,GAME),'warmup':extract(row,dict.fromkeys(WARM,'n')),
           'replacements':{s:parse(row['replacements_'+s],'i') for s in SIDES if row['replacements_'+s]!=''},
           'decisions':[],'referenceDecisions':[]}
        games[k]=g
    for f in sorted(folder.glob('decisions-*.csv')):
        for row in records(f,DECISION_COLS):
            g=games[int(row['game'])];side=row['side']
            if side not in SIDES:raise ValueError('Unknown side')
            t=int(row['decision_index']);s=g['seat']-1 if side=='practice' else 2-g['seat']
            d=extract(row,DECISION)
            d['decision_id']=f"{g['roster']}:{g['arm']}:{g['seed']}:{g['seat']}:{t}:{s}"
            offset=parse(row['incumbent_offset_ms'],'n');stage=parse(row['incumbent_stage'],STAGES)
            if offset is not None or stage is not None:
                d['incumbent']={'accepted_at':offset,'stage':stage}
                if offset is not None:d['deadline_at']=0
            d['stage_timings']={s:parse(row['stage_ms_'+s],'n') for s in STAGE_KEYS if row['stage_ms_'+s]!=''}
            g['decisions' if side=='practice' else 'referenceDecisions'].append(d)
    return list(games.values())
if __name__=='__main__':
    for row in load(Path(sys.argv[1])):print(json.dumps(row,allow_nan=False))
