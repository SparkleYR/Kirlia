"""Matched same-policy synthetic controller batch. No competitive claim.
Run separate native and Rust processes, exact sealed input manifest.
"""
import gzip,hashlib,json,resource,sys,time
from pathlib import Path
from adapter import Controller,NativeWorker,verify_extension,team_key,VERSION
from policy import select,POLICY_VERSION

def prepare(manifest_path,native_archive):
    records=[json.loads(l) for l in gzip.open(native_archive,'rt',encoding='utf-8')]
    allowed=sorted({team_key(t) for c in records for t in c['teams']})
    # Six synthetic pairings drawn deterministically from each second archetype,
    # two player roles and two fresh seeds. Prior trajectories supply roster text
    # only; no move/outcome access used to select inputs.
    cases=[]
    for g in range(0,12,2):
        templates=[next(c for c in records if c['group']==g and c['seat']==seat) for seat in (0,1)]
        for j,t in enumerate(templates):
            for num in (37139,59377):
                cases.append({"group":g,"seat":j,"seed":[923,num,127,(num*7+g*13)%65536],"salt":(g*853+num+127)%100000,"teams":t["teams"]})
    Path(manifest_path).write_text(json.dumps({"version":VERSION,"policy":POLICY_VERSION,"approved_exact_team_keys":allowed,"cases":cases},indent=2)+'\n')

def main(root,manifest,backend):
    m=json.load(open(manifest,encoding='utf-8'));assert m["version"]==VERSION and m["policy"]==POLICY_VERSION
    rust=backend=="rust";pika=verify_extension() if rust else None
    worker=NativeWorker(root);before=worker.invoke("stats");rows=[]
    try:
        for c in m["cases"]:
            t=time.perf_counter();phase_times=[];policy_s=0;prep_s=0;apply_s=0;clone_s=0
            ctl=Controller(worker,c["teams"],c["seed"],set(m["approved_exact_team_keys"]),rust,pika)
            try:
                for k in range(220):
                    if ctl.data["over"]:break
                    phase_start=time.perf_counter()
                    t1=time.perf_counter();views=ctl.prepare();prep_s+=time.perf_counter()-t1
                    t1=time.perf_counter()
                    # A policy only sees its own SeatView. Neither actual battle
                    # seed nor opposing pending selection enters the callback.
                    cmds=[select(v,c["salt"]+j*19) if v else None for j,v in enumerate(views)]
                    policy_s+=time.perf_counter()-t1
                    # Same single isolated clone probe per ordinary decision phase;
                    # counts adapter overhead without extra strategic changes.
                    if any(v and "active" in v.request for v in views):
                        t1=time.perf_counter();ctl.clone_probe();clone_s+=time.perf_counter()-t1
                    t1=time.perf_counter();ctl.apply(cmds);apply_s+=time.perf_counter()-t1
                    phase_times.append((time.perf_counter()-phase_start)*1000)
                result=ctl.outcome();result["status"]="complete"
            except Exception as e:
                result={"status":"failed","error":repr(e),"mode":ctl.mode,"fallbacks":ctl.fallbacks}
            result.update(group=c["group"],seat=c["seat"],seed=c["seed"],mode=ctl.mode,phase_ms=phase_times,wall_s=time.perf_counter()-t,policy_s=policy_s,prep_s=prep_s,apply_s=apply_s,clone_s=clone_s)
            rows.append(result)
        after=worker.invoke("stats")
        report={"backend":backend,"cases":rows,"native_stats":{k:after[k]-before[k] for k in ("submitted","replayed","validations","clone_calls")},"worker_rss_bytes_final":after["rss"],"python_max_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"rpc_calls":worker.calls,"rpc_s":worker.rpc_seconds,"rpc_sent_bytes":worker.sent_bytes,"rpc_received_bytes":worker.recv_bytes}
        print(json.dumps(report,indent=2))
    finally:worker.close()

if sys.argv[1]=="prepare":prepare(sys.argv[2],sys.argv[3])
else:main(sys.argv[1],sys.argv[2],sys.argv[3])
