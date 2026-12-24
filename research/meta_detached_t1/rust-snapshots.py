"""Actual Rust SeatView cross-backend T1 only. Exact authorized pair scope.
No selected tactical action submitted, no future play or outcome labels.
The provider receives only each single detached owner frame; evaluator metadata
(seed, pair hashes, preview commands) stays outside it.
"""
import gzip,hashlib,json,os,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
W=HERE.parents[2]
ADAPTER=Path(os.environ.get('KIRLIA_RUST_ADAPTER', W/'v2-ranked-source-survey/research/simulator_throughput/teacher_adapter'))
sys.path.insert(0,str(ADAPTER))
sys.path.insert(0,str(ADAPTER/'roster_qualification'))
from adapter import verify_extension
from retry import RetryWorker,SubmissionBudget
from scope import qualified_start
SHA='f2f00e30219ef5836de263b5177e9b644fb3d861ac5e7072d3ce1c79c31e4ce5'
EXPORT_SHA='ac0c68e5c06f73972e7b19c40c7a81f725f5c9901cce8aeb370da95b1af89812'
def main():
    src=ADAPTER/'roster_qualification/summary.json';raw=src.read_bytes();assert hashlib.sha256(raw).hexdigest()==SHA
    lock=json.loads(raw);assert lock['all_controls_passed'] and lock['qualified_ordered_pairs']==64
    exports=HERE.parent/'meta_regret_early/team-exports.json';b=exports.read_bytes();assert hashlib.sha256(b).hexdigest()==EXPORT_SHA
    p=json.loads(b);lookup={}
    for g in p['groups']:
        if g['split']=='feasibility':
            for t in g['teams']:
                for v in t['variants']:lookup[v['sha256']]=v
    pika=verify_extension();native=RetryWorker(os.environ['KIRLIA_7AA']);rust=RetryWorker(os.environ['KIRLIA_7AA'])
    def refuse(_):raise RuntimeError('Unexpected unavailable at fixed preview')
    count=0
    try:
        with gzip.GzipFile(sys.argv[1],'xb',mtime=0) as out:
            for j,r in enumerate(lock['qualified_pairs']):
                pair=r['team_hashes'];vs=[lookup[h] for h in pair];teams=[v['paste'] for v in vs]
                assert all(hashlib.sha256(t.encode()).hexdigest()==h for t,h in zip(teams,pair))
                # Prospective mechanical-only seed and bring orders, deterministic
                # by ordered pair index, not outcome or hidden ability. 
                seed=[1313,25403+j,4919,(19317+j*137)&65535]
                preview=['team 1234','team 3412'] if j%2 else ['team 3412','team 1234']
                meta={'case':j,'group':r['group'],'pair':pair,'seed':seed,'preview':preview}
                try:
                    a=qualified_start(native,teams,seed,r['group'],src,SHA,opt_in_rust=False)
                    z=qualified_start(rust,teams,seed,r['group'],src,SHA,opt_in_rust=True,pikapro=pika)
                    assert a.mode=='native' and z.mode=='rust'
                    bs=[SubmissionBudget(480,30),SubmissionBudget(480,30)]
                    av=a.prepare_with_budget(bs[0]);zv=z.prepare_with_budget(bs[1]);assert [v.fingerprint() for v in av]==[v.fingerprint() for v in zv]
                    ar=a.apply_with_retry(preview,refuse,bs[0]);zr=z.apply_with_retry(preview,refuse,bs[1]);assert ar==zr
                    av=a.prepare_with_budget(bs[0]);zv=z.prepare_with_budget(bs[1]);assert [v.fingerprint() for v in av]==[v.fingerprint() for v in zv]
                    assert all(v.turn==1 and v.request.get('active') for v in zv)
                    for i,v in enumerate(zv):
                        frame={'seat':i,'turn':v.turn,'publicPrefix':list(v.prefix),'ownRequest':v.request,'ownRegistration':vs[i]['team']}
                        q={'meta':meta,'ok':True,'seat':i,'source':'actual Rust SeatView matched JS snapshot','frame':frame,'menu':list(v.menu)}
                        out.write((json.dumps(q,separators=(',',':'))+'\n').encode());count+=1
                except Exception as e:
                    out.write((json.dumps({'meta':meta,'ok':False,'reason':str(e)})+'\n').encode())
    finally:native.close();rust.close()
    print('actual Rust/JS matched T1 seat views:',count)
if __name__=='__main__':main()
