"""Summarize all first-attempt matches, rejecting an incomplete or altered campaign."""
import hashlib,itertools,json,pathlib,random,statistics as st,sys,math,gzip
root=pathlib.Path(__file__).resolve().parents[2]
D=pathlib.Path(sys.argv[1]); H=pathlib.Path(__file__).resolve().parent
read=lambda f:json.loads(f.read_bytes())
sha=lambda b:hashlib.sha256(b).hexdigest()
def check(test,msg):
 if not test:raise ValueError(msg)
archive=json.loads(gzip.decompress(D.read_bytes())) if D.is_file() else None
if archive is not None:check(sha(D.read_bytes())=='63c2d41b80d5e03b5b74eaebc3dcd288cd3bcad3b8d6055fec7260d17c9d4f85' and len(archive['marks'])==len(archive['matches'])==256,'Not the finalized first-attempt archive')
header=archive['freeze'] if archive is not None else read(D/'freeze.json')
for f,d in header['files'].items():check(sha((root/f).read_bytes())==d,'Frozen source '+f)
grid=archive['grid'] if archive is not None else read(D/'grid.json');panel=read(H/'panel.json')['rosters'];arms=['actor','empirical','robust','generous'];gkey=lambda c:(c['id'],c['seed'],c['seat'],c['ref'],c['arm'])
check(len(grid)==256 and len({gkey(c) for c in grid})==256,'Missing/duplicate grid');check(len(set(r['event'] for r in panel))==6,'Events')
teams={r['id']:r for r in panel};events=sorted({r['event'] for r in panel})
rows=[]
for idx,c in enumerate(grid):
 if archive is not None:
  v=archive['marks'][idx];r=archive['matches'][idx];check(v['verified'] and v['i']==idx,'Missing verification mark')
 else:
  p=D/f'{idx:03d}';start=read(p/'start.json');check(start['c']==c and start['attempt']==1,'First attempt');check(not (p/'failure.json').exists(),'Failed cell: '+str(idx));v=read(p/'verification.json');b=(p/'match.json').read_bytes();check(v['verified'] and v['match_sha256']==sha(b),'Native verification');r=json.loads(b)
 check(r['c']==c and len(r['steps']) and r['terminal']['winner'] in ['Practice','Reference','draw'],'Wrong cell'); check(len(r['reference'])>0,'Missing reference'); i=c['seat']-1; revs=[k for k,s in enumerate(r['steps']) if s['phase'][i]=='move']; check(revs==[d['rev'] for d in r['decisions']],'Wrong decision set')
 for d in r['decisions']:
  check(d['actual']==r['steps'][d['rev']]['cmds'][i],'Wrong command');check(d['oracle']['native_calls']>=0 and d['actor_calls']+d['oracle']['native_calls']==d['native_calls']<= (2880 if c['arm']=='generous' else 480),'Wrong quota');check((d['first_ms'] is None)==bool(d['generic_fallback']),'No first valid action'); check(d['actual']==d['actor'] or (not d['generic_fallback'] and not d['oracle']['censored'] and d['oracle'].get('completed_blocks',0)>=2 and d['oracle']['choice']==d['actual']),'Late or unconfirmed upgrade')
 r['score']={'Practice':1,'Reference':0,'draw':.5}[r['terminal']['winner']];rows.append(r)
def groups(vals,keys,fn):
 return {str(k):fn([v for v in vals if keys(v)==k]) for k in sorted({keys(v) for v in vals})}
def outcome(rs):
 return {a:{'w':sum(r['score']==1 for r in rs if r['c']['arm']==a),'d':sum(r['score']==.5 for r in rs if r['c']['arm']==a),'l':sum(r['score']==0 for r in rs if r['c']['arm']==a),'n':sum(r['c']['arm']==a for r in rs)} for a in arms}
def pct(v,p):
 if not v:return None
 return sorted(v)[max(0,math.ceil(len(v)*p)-1)]
def triples(v):return {'n':len(v),'p50':round(st.median(v),3) if v else None,'p95':round(pct(v,.95),3) if v else None,'sum':round(sum(v),3)}
def stats(rs):
 ds=[d for r in rs for d in r['decisions']];rr=[d for r in rs for d in r['reference']]; n=len(ds)
 return {'games':len(rs),'decisions':n,'generic_fallback':sum(d['generic_fallback'] for d in ds),'first_past_deadline':sum(d['first_ms'] is not None and d['first_ms']>=3000 for d in ds),'raw_deadline_overrun':sum(d['delivery_overrun'] for d in ds),'oracle_hard_cutoff':sum(d['oracle']['censored'] for d in ds),'changed':sum(d['actual']!=d['actor'] for d in ds),'certified_comparison':sum(d['oracle'].get('stage')=='completed terminal blocks' and not d['oracle'].get('censored') for d in ds),'generic_fallback_zero_native':sum(d['generic_fallback'] and d['native_calls']==0 for d in ds),'total_complete_blocks':sum(d['oracle'].get('completed_blocks',0) for d in ds),'all_terminal_rollouts':sum(d['oracle'].get('terminal_rollouts',0) for d in ds),'unpaired_terminal_rollouts':sum(d['oracle'].get('unpaired_terminal_rollouts',0) for d in ds),'oracle_reasons':groups(ds,lambda d:d['oracle']['reason'],len),'first_ms_valid':triples([d['first_ms'] for d in ds if d['first_ms'] is not None]),'final_actual_ms':triples([d['elapsed_ms'] for d in ds]),'actor_return_ms':triples([d['actor_return_ms'] for d in ds]),'native_calls':triples([d['native_calls'] for d in ds]),'cost_is_lower_bound':sum(bool(d['oracle'].get('lower_bound')) for d in ds),'native_oracle_calls_total':sum(d['oracle']['native_calls'] for d in ds),'cpu_ms_per_game':triples([r['cpu_ms'] for r in rs]),'wall_ms_per_game':triples([r['game_ms'] for r in rs]),'setup_ms':triples([r['setup_ms'] for r in rs]),'reference_decisions':len(rr),'reference_fallback':sum(d['fallback'] for d in rr),'reference_native_calls':sum(d['native_calls'] for d in rr)}
def bootstrap(vals):
 g=random.Random(158338);draw=sorted(sum(g.choices(vals,k=len(vals)))/len(vals) for _ in range(20000));return [round(100*pct(draw,q),3) for q in [.025,.975]]
def pair_summary(a):
 base={gkey(r['c'])[:-1]:r for r in rows if r['c']['arm']=='actor'};sub={gkey(r['c'])[:-1]:r for r in rows if r['c']['arm']==a};check(base.keys()==sub.keys() and len(base)==64,'Not paired')
 d={k:sub[k]['score']-base[k]['score'] for k in base}
 by_roster={k:st.mean(v for x,v in d.items() if x[0]==k) for k in teams}
 ev={e:st.mean(v for k,v in by_roster.items() if teams[k]['event']==e) for e in events}
 leave=[st.mean(v for k,v in by_roster.items() if teams[k]['event']!=e) for e in events];elo=st.mean(by_roster.values());inter=bootstrap(list(by_roster.values()));evint=bootstrap(list(ev.values()));signed=sum(v>0 for v in d.values());rev=sum(v<0 for v in d.values())
 return {'delta_roster_pp':round(elo*100,3),'ci_roster_pp':inter,'delta_equal_event_pp':round(100*st.mean(ev.values()),3),'ci_event_pp':evint,'leave_one_event_out_roster_pp':[round(100*min(leave),3),round(100*max(leave),3)],'wins_improved':signed,'wins_reversed':rev,'unchanged_scores':len(d)-signed-rev,'same_full_transcript':sum(sub[k]['terminal']['sha']==r['terminal']['sha'] for k,r in base.items()),'opening_command_changed':sum(sub[k]['decisions'][0]['actual']!=r['decisions'][0]['actual'] for k,r in base.items()),'roster_delta_pp':{k:round(v*100,3) for k,v in by_roster.items()},'event_delta_pp':{k:round(v*100,3) for k,v in ev.items()},'outcome_gate_pass':elo>=.1 and inter[0]>0 and evint[0]>0}
met={a:stats([r for r in rows if r['c']['arm']==a]) for a in arms};paired={a:pair_summary(a) for a in arms[1:]}
for a in arms[1:]:
 paired[a]['practical_gate_applicable']=a=='robust'
 if a=='robust':
  s,b=met[a],met['actor']; paired[a]['practical_gate_pass']=paired[a]['outcome_gate_pass'] and s['generic_fallback']/s['decisions']<=b['generic_fallback']/b['decisions'] and s['first_ms_valid']['p95']<=b['first_ms_valid']['p95']+250
report={'schema':1,'committed_grid_cells':len(grid),'completed':len(rows),'independently_replayed':len(rows),'outcomes':outcome(rows),'by_registration':groups(rows,lambda r:r['c']['id'],outcome),'by_archetype_overlaps':{t:outcome([r for r in rows if t in teams[r['c']['id']]['tags']]) for t in sorted({t for s in panel for t in s['tags']})},'by_reference':groups(rows,lambda r:r['c']['ref'],outcome),'by_seat':groups(rows,lambda r:r['c']['seat'],outcome),'by_seed_bring':groups(rows,lambda r:r['c']['seed'],outcome),'by_event':groups(rows,lambda r:teams[r['c']['id']]['event'],outcome),'paired':paired,'metrics':met}
if len(sys.argv)>2:pathlib.Path(sys.argv[2]).write_text(json.dumps(report,indent=2)+'\n')
else:print(json.dumps(report,indent=2))
