"""Fresh exact-pair native/Rust mechanical histories through FIRST T4 ordinary
request. No actual tactical labels, no winner or complete strategic outcome.
Capture every ordinary/forced own request, acknowledged raw choice + public
prefix. Current policy receives only its own prior history and spectator."""
import copy,gzip,hashlib,json,os,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent;W=HERE.parents[2]
sys.path.insert(0,str(HERE.parent/'meta_detached_history'))
import importlib.util
spec=importlib.util.spec_from_file_location('mechanical_t2_prefix',HERE.parent/'meta_detached_history/t2-snapshots.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
ADAPTER=m.ADAPTER;SHA=m.SHA;EXPORT_SHA=m.EXPORT_SHA;choose=m.choose
from adapter import verify_extension
from retry import RetryWorker,SubmissionBudget
from scope import qualified_start
def main():
    src=ADAPTER/'roster_qualification/summary.json';raw=src.read_bytes();assert hashlib.sha256(raw).hexdigest()==SHA
    lock=json.loads(raw);assert lock['all_controls_passed'] and lock['qualified_ordered_pairs']==64
    b=(HERE.parent/'meta_regret_early/team-exports.json').read_bytes();assert hashlib.sha256(b).hexdigest()==EXPORT_SHA
    p=json.loads(b);lookup={v['sha256']:v for g in p['groups'] if g['split']=='feasibility' for t in g['teams'] for v in t['variants']}
    pika=verify_extension();native=RetryWorker(os.environ['KIRLIA_7AA']);rust=RetryWorker(os.environ['KIRLIA_7AA']);frames=0
    try:
        with gzip.GzipFile(sys.argv[1],'xb',mtime=0) as out:
            def save(r):out.write((json.dumps(r,separators=(',',':'))+'\n').encode())
            for j,r in enumerate(lock['qualified_pairs']):
                pair=r['team_hashes'];vs=[lookup[h] for h in pair];teams=[v['paste'] for v in vs];assert all(hashlib.sha256(t.encode()).hexdigest()==h for t,h in zip(teams,pair))
                seed=[3149,31019+j,1949,(49333+j*113)&65535]
                preview=['team 2134','team 4312'] if j%2 else ['team 4312','team 2134']
                meta={'case':j,'group':r['group'],'pair':pair,'seed':seed,'preview':preview,'attempts':[]}
                histories=[[],[]];phase_index=0
                try:
                    a=qualified_start(native,teams,seed,r['group'],src,SHA,opt_in_rust=False);z=qualified_start(rust,teams,seed,r['group'],src,SHA,opt_in_rust=True,pikapro=pika);assert a.mode=='native' and z.mode=='rust'
                    bs=[SubmissionBudget(480,60),SubmissionBudget(480,60)]
                    def prep():
                        av=a.prepare_with_budget(bs[0]);zv=z.prepare_with_budget(bs[1]);assert [v.fingerprint() if v else None for v in av]==[v.fingerprint() if v else None for v in zv];return av,zv
                    def advance(cmds,views,style):
                        used=[list(views[0]),list(views[1])]
                        def again(j):
                            def f(v):
                                used[j][v.seat]=v;return choose(v,style)
                            return f
                        ar=a.apply_with_retry(cmds,again(0),bs[0]);zr=z.apply_with_retry(cmds,again(1),bs[1]);assert ar==zr and [v.fingerprint() if v else None for v in used[0]]==[v.fingerprint() if v else None for v in used[1]]
                        meta['attempts'].append(ar['attempts']);return used[1],ar['final']
                    advance(preview,prep(),'guard')
                    stop=None
                    for phase_index in range(14):
                        if a.data['over'] or z.data['over']:
                            stop='terminal before planned checkpoint (winner not inspected)';break
                        av,zv=prep()
                        ordinary=all(v and v.request.get('active') for v in zv)
                        forced=all(v is None or v.request.get('forceSwitch') for v in zv)
                        if not (ordinary or forced):raise RuntimeError('unsupported unexpected phase')
                        turns=[v.turn for v in zv if v];turn=max(turns)
                        if turn>4:raise RuntimeError('passed planned T4')
                        kind='move' if ordinary else 'forced'
                        for i,v in enumerate(zv):
                            if v is None:continue
                            f={'seat':i,'turn':v.turn,'publicPrefix':list(v.prefix),'ownRequest':v.request,'ownRegistration':vs[i]['team'],'history':copy.deepcopy(histories[i])}
                            save({'kind':'frame','meta':{**meta,'phaseIndex':phase_index,'phase':kind,'turn':turn},'seat':i,'frame':f,'menu':list(v.menu)});frames+=1
                        if ordinary and turn==4:
                            stop='first T4 ordinary request, no T4 choice executed';break
                        style='guard' if (j+turn)%2==0 else 'attack'
                        used,accepted=advance([choose(v,style) if v else None for v in zv],(av,zv),style)
                        for i,v in enumerate(used):
                            if v is not None:histories[i].append({'turn':v.turn,'publicPrefix':list(v.prefix),'ownRequest':v.request,'acceptedCommand':accepted[i]})
                    if stop is None:stop='phase cap before checkpoint'
                    save({'kind':'stop','meta':{'case':j,'group':r['group'],'phaseIndex':phase_index},'reason':stop})
                except Exception as e:save({'kind':'stop','meta':{'case':j,'group':r['group'],'phaseIndex':phase_index},'reason':'mechanical error: '+str(e)})
    finally:native.close();rust.close()
    print('actual matched Rust/JS own request frames:',frames)
if __name__=='__main__':main()
