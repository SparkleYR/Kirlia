"""Prospective mechanical T2 own-history snapshots, no continuation outcome.
Qualified exact ordered pair only. T1 choices via fixed own-request policy
to create public histories, not evaluation of that tactic.
"""
import gzip,hashlib,json,os,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent;W=HERE.parents[2]
ADAPTER=Path(os.environ.get('KIRLIA_RUST_ADAPTER',W/'v2-ranked-source-survey/research/simulator_throughput/teacher_adapter'))
sys.path.insert(0,str(ADAPTER));sys.path.insert(0,str(ADAPTER/'roster_qualification'))
from adapter import verify_extension
from retry import RetryWorker,SubmissionBudget
from scope import qualified_start
SHA='f2f00e30219ef5836de263b5177e9b644fb3d861ac5e7072d3ce1c79c31e4ce5'
EXPORT_SHA='ac0c68e5c06f73972e7b19c40c7a81f725f5c9901cce8aeb370da95b1af89812'
GUARD={'protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','obstruct','burningbulwark'}
CONTROL={'tailwind','trickroom','reflect','lightscreen','auroraveil','wideguard','helpinghand','followme','ragepowder','encore','imprison','taunt','substitute','calmmind','swordsdance','nastyplot','dragondance','quiverdance','irondefense','haze','spore','thunderwave','glare'}
def choose(v,style):
    if v.request.get('forceSwitch'):return v.menu[0]
    def score(cmd):
        q=0
        for i,t in enumerate(cmd.split(', ')):
            x=t.split()
            if x[0]=='pass':continue
            if x[0]=='switch':q-=100;continue
            m=v.request['active'][i]['moves'][int(x[1])-1];mv=m['id']
            if style=='guard':q+=10 if mv in GUARD else 7 if mv in CONTROL else 1
            else:q+=5 if mv not in GUARD|CONTROL else 0
            if any(y in ('mega','megax','megay') for y in x):q+=.25
            if any(y in ('1','2') for y in x[2:]):q+=.1
            if any(y in ('-1','-2') for y in x[2:]) and m['target'] not in ('adjacentAlly','adjacentAllyOrSelf'):q-=2
        return q
    return min(v.menu,key=lambda c:(-score(c),c))
def main():
    src=ADAPTER/'roster_qualification/summary.json';raw=src.read_bytes();assert hashlib.sha256(raw).hexdigest()==SHA
    lock=json.loads(raw);assert lock['all_controls_passed'] and lock['qualified_ordered_pairs']==64
    b=(HERE.parent/'meta_regret_early/team-exports.json').read_bytes();assert hashlib.sha256(b).hexdigest()==EXPORT_SHA
    p=json.loads(b);lookup={v['sha256']:v for g in p['groups'] if g['split']=='feasibility' for t in g['teams'] for v in t['variants']}
    pika=verify_extension();native=RetryWorker(os.environ['KIRLIA_7AA']);rust=RetryWorker(os.environ['KIRLIA_7AA']);count=0
    try:
        with gzip.GzipFile(sys.argv[1],'xb',mtime=0) as out:
            for j,r in enumerate(lock['qualified_pairs']):
                pair=r['team_hashes'];vs=[lookup[h] for h in pair];teams=[v['paste'] for v in vs];assert all(hashlib.sha256(t.encode()).hexdigest()==h for t,h in zip(teams,pair))
                seed=[2111,28191+j,617, (34937+j*53)&65535]
                preview=['team 1234','team 3412'] if j%2 else ['team 3412','team 1234']
                style='guard' if j%2==0 else 'attack'
                meta={'case':j,'group':r['group'],'pair':pair,'seed':seed,'preview':preview,'prefixStyle':style,'attempts':[]}
                try:
                    a=qualified_start(native,teams,seed,r['group'],src,SHA,opt_in_rust=False);z=qualified_start(rust,teams,seed,r['group'],src,SHA,opt_in_rust=True,pikapro=pika);assert a.mode=='native' and z.mode=='rust'
                    bs=[SubmissionBudget(480,30),SubmissionBudget(480,30)]
                    def prep():
                        av=a.prepare_with_budget(bs[0]);zv=z.prepare_with_budget(bs[1]);assert [v.fingerprint() if v else None for v in av]==[v.fingerprint() if v else None for v in zv];return av,zv
                    def advance(cmds,views):
                        used=[list(views[0]),list(views[1])]
                        def again(j):
                            def f(v):
                                used[j][v.seat]=v;return choose(v,style)
                            return f
                        ar=a.apply_with_retry(cmds,again(0),bs[0]);zr=z.apply_with_retry(cmds,again(1),bs[1]);assert ar==zr and [v.fingerprint() if v else None for v in used[0]]==[v.fingerprint() if v else None for v in used[1]]
                        meta['attempts'].append(ar['attempts']);return used[1],ar['final']
                    previewViews=prep();advance(preview,previewViews)
                    t1=prep();assert all(v and v.turn==1 and v.request.get('active') for v in t1[1]);cmd=[choose(v,style) for v in t1[1]]
                    observed,accepted=advance(cmd,t1)
                    histories=[{'turn':1,'publicPrefix':list(v.prefix),'ownRequest':v.request,'acceptedCommand':accepted[i]} for i,v in enumerate(observed)]
                    for k in range(5):
                        if a.data['over'] or z.data['over']:raise RuntimeError('terminal before T2 ordinary request; no outcome consumed')
                        av,zv=prep()
                        if all(v and v.turn==2 and v.request.get('active') for v in zv):break
                        if not all(v is None or v.request.get('forceSwitch') for v in zv):raise RuntimeError('nonreplacement pre-T2 phase')
                        advance([choose(v,style) if v else None for v in zv],(av,zv))
                    else:raise RuntimeError('censored before T2')
                    for i,v in enumerate(zv):
                        frame={'seat':i,'turn':v.turn,'publicPrefix':list(v.prefix),'ownRequest':v.request,'ownRegistration':vs[i]['team'],'history':[histories[i]]}
                        q={'meta':meta,'ok':True,'seat':i,'source':'actual Rust SeatView and player-known prior own acknowledgment matched JS snapshot','frame':frame,'menu':list(v.menu)}
                        out.write((json.dumps(q,separators=(',',':'))+'\n').encode());count+=1
                except Exception as e:out.write((json.dumps({'meta':meta,'ok':False,'reason':str(e)})+'\n').encode())
    finally:native.close();rust.close()
    print('actual Rust/JS matched T2 own views:',count)
if __name__=='__main__':main()
