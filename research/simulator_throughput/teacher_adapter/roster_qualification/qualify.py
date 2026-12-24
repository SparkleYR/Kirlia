"""Mechanics-only exact-paste feasibility qualification (matched raw protocol).

Policy reads detached own views only. Full trajectory and paired-fork checks
are for simulator compatibility, never competitive labels. All failures,
legitimate unavailable attempts and exact raw command aliases stay archived.
"""
import collections,copy,gzip,hashlib,json,os,subprocess,sys,time,traceback
from pathlib import Path
HERE=Path(__file__).resolve().parent;PARENT=HERE.parent
sys.path.insert(0,str(PARENT))
from adapter import team_key,verify_extension,private_views,public_prefix,RustBattle
from retry import RetryController,RetryWorker,SubmissionBudget,DiscardedBranch
from policy import select
from public_view import snapshot

class AuditWorker(RetryWorker):
    def __init__(self,root):
        self.proc=subprocess.Popen(['node',str(HERE/'qualification_worker.cjs'),str(root)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,bufsize=1)
        self.calls=0;self.rpc_seconds=0;self.sent_bytes=0;self.recv_bytes=0

class Difference(RuntimeError):pass
class UnavailableRoot(RuntimeError):pass

def sha(s):return hashlib.sha256(s.encode()).hexdigest()
def fingerprints(views):return [v.fingerprint() if v is not None else None for v in views]
def hashes(views):return [sha(v.fingerprint()) if v is not None else None for v in views]
def sig(ctl):return [ctl.data['turn'],ctl.data['over'],ctl.data['winner'],public_prefix(ctl.data['public']),fingerprints(private_views(ctl.data))]
def diff(a,b,msg,rec):
    if a!=b:
        rec['difference']={'kind':msg,'native':a,'rust':b};raise Difference(msg)
def outcome_pair(a,b,rec):
    aa=a.outcome();bb=b.outcome()
    keep=('winner','turn','public','history','attempt_history','visible_rejections')
    diff({k:aa[k] for k in keep},{k:bb[k] for k in keep},'TERMINAL',rec)
    rec.update(terminal={k:aa[k] for k in ('winner','turn','public')},history=aa['history'],attempt_history=aa['attempt_history'],fallbacks=[aa['fallbacks'],bb['fallbacks']])
    if bb['fallbacks'] or b.mode!='rust':raise Difference('Rust path used fallback; scope not qualified')

def call_both(a,b,commands,callback,budgets,rec):
    results=[];errs=[];retake=[[],[]]
    def cb(backend):
        def rerate(v):
            # Receives ONLY updated own SeatView. Capture hash for verifier.
            retake[backend].append({'seat':v.seat,'view':sha(v.fingerprint()),'menu':len(v.menu)})
            ans=callback(v);retake[backend][-1]['choice']=ans;return ans
        return rerate
    for i,c in enumerate((a,b)):
        try:results.append(c.apply_with_retry(commands,cb(i),budgets[i]));errs.append(None)
        except Exception as e:
            errs.append({'type':type(e).__name__,'error':str(e),'attempts':copy.deepcopy(c.discarded),'poisoned':c.poisoned});results.append(None)
    rec.update(initial=commands,results=results,errors=errs,rerate=retake,calls=[x.used for x in budgets])
    diff(retake[0],retake[1],'UPDATED OWN VIEW/CHOICE',rec)
    if errs[0] or errs[1]:
        # Do not equate backend deadline/cap asymmetry with rules parity.
        if all(errs) and errs[0]==errs[1] and errs[0]['type']=='UnavailableRoot':
            rec['matching_root_discard']=True;return False
        raise Difference('Raw submit/visible-update failure: '+str(errs))
    # exclude consumed native restore calls from phase local comparison only;
    # actual submission sequence and every visible delta must exactly match.
    diff(results[0],results[1],'ACTUAL ATTEMPT LEDGER',rec)
    diff(sig(a),sig(b),'AFTER RAW SUBMIT',rec)
    return True

def phase(a,b,budgets,salt,rec,commands=None,preview=None,unavailable_root=False):
    diff(sig(a),sig(b),'DETAILED BEFORE',rec)
    va,vb=a.prepare_with_budget(budgets[0]),b.prepare_with_budget(budgets[1]);diff(fingerprints(va),fingerprints(vb),'DETACHED OWN VIEW',rec)
    rec.update(turn=a.data['turn'],view_hash=hashes(va),menu_sizes=[len(v.menu) if v else 0 for v in va],phase=['preview' if v and v.request.get('teamPreview') else 'forced' if v and v.request.get('forceSwitch') else 'move' if v else 'wait' for v in va])
    raw_policy=lambda v:select(v,salt+19*v.seat)
    def choose(vs):return [raw_policy(v) if v else None for v in vs]
    if commands is None:
        c1=preview if preview is not None else choose(va)
        c2=preview if preview is not None else choose(vb)
        diff(c1,c2,'INDEPENDENT OWN VIEW POLICY',rec);commands=c1
    assert all((v is None)==(x is None) and (v is None or x in v.menu) for v,x in zip(va,commands))
    # Verification-only authority AFTER both commands frozen. Never part of
    # a SeatView or a callback, never used for alternative selection/repair.
    au=a.worker.invoke('authority')
    diff(fingerprints(private_views(au)),fingerprints(va),'REFERENCE AUDIT MUTATED VIEW',rec)
    extras=[];missing=[]
    for i,v in enumerate(va):
        actual=set(au['authority'][i]);ours=set(v.menu) if v else set()
        extras.append(sorted(actual-ours));missing.append(sorted(ours-actual))
    rec.update(authority_only=extras,own_offer_only=missing)
    # Existing canonical grammar retains visible offers even when hidden
    # trap/Imprison makes a choice actually unavailable. Record, don't screen.
    if any(extras):raise Difference('Native authority returned command absent from own grammar')
    def reject(v):raise UnavailableRoot('proposed paired root action unavailable')
    ok=call_both(a,b,commands,reject if unavailable_root else raw_policy,budgets,rec)
    return ok

def do_forks(a,b,workers,budgets,case,record,cap,seconds,limit):
    before=[sig(a),sig(b)];diff(before[0],before[1],'FORK ROOT',record)
    va,vb=private_views(a.data),private_views(b.data);diff(fingerprints(va),fingerprints(vb),'FORK OWN VIEWS',record)
    salt=case['policy_salt'];focus=case['focus'];normal=[select(v,salt+19*v.seat) for v in va]
    # Before simulator work, select first distinct raw offer mechanically.
    alt=next(x for x in va[focus].menu if x!=normal[focus]);other=normal.copy();other[focus]=alt
    record.update(turn=a.data['turn'],view_hash=hashes(va),root_pairs=[normal,other],paired_seed=case['branch_seed'],branches=[])
    block_budgets=[SubmissionBudget(cap,seconds),SubmissionBudget(cap,seconds)]
    for k,pair in enumerate((normal,other)):
        r={'candidate':k,'status':'started','phases':[]};record['branches'].append(r)
        try:
            aa=a.fork(workers[2],case['branch_seed'],block_budgets[0]);bb=b.fork(workers[3],case['branch_seed'],block_budgets[1]);diff(sig(aa),sig(bb),'FRESH FORK',r)
            diff(sig(aa),before[0],'FORK ROOT ALTERED VIEW',r)
            row={};r['phases'].append(row)
            if not phase(aa,bb,block_budgets,salt,row,commands=pair,unavailable_root=True):
                r['status']='matching unavailable root discard';record['status']='matching unavailable root discard';break
            for j in range(limit):
                if aa.data['over'] or bb.data['over']:break
                row={};r['phases'].append(row);phase(aa,bb,block_budgets,salt,row)
            outcome_pair(aa,bb,r);r['status']='complete'
        except Exception as e:
            r.update(status='failed',error=repr(e));record.update(status='failed',error=repr(e));break
    if len(record['branches'])==2 and all(r['status']=='complete' for r in record['branches']):record['status']='complete'
    record['calls']=[x.used for x in block_budgets]
    diff([sig(a),sig(b)],before,'PARENT MUTATED BY FORK',record)
    record['parent_unchanged']=True
    # Store no training/payoff values for qualification, including failed blocks.


def main(root,manifest,out):
    m=json.load(open(manifest));assert m['schema']=='md-teacher-exact-feasibility-mechanics-v1'
    for f,d in m['files'].items():assert hashlib.sha256((PARENT/f).read_bytes()).hexdigest()==d,(f,'unsealed file')
    assert len(m['cases'])==128 and len(m['teams'])==32
    lookup={t['hash']:t for t in m['teams']};pika=verify_extension();workers=[AuditWorker(root),RetryWorker(root),AuditWorker(root),RetryWorker(root)];rows=[]
    start=time.perf_counter()
    try:
        for c in m['cases']:
            row={'case':c['id'],'group':c['group'],'order':c['order'],'variants':c['variants'],'team_hashes':c['team_hashes'],'seed':c['seed'],'status':'started','phases':[],'fork':{'status':'no qualifying root'}}
            t0=time.perf_counter();rows.append(row)
            try:
                teams=[lookup[h]['paste'] for h in c['team_hashes']];keys={team_key(t) for t in teams}
                assert all(lookup[h]['group']==c['group'] for h in c['team_hashes'])
                a=RetryController(workers[0],teams,c['seed'],keys,False);b=RetryController(workers[1],teams,c['seed'],keys,True,pika)
                bds=[SubmissionBudget(m['submission_cap'],m['mechanics_seconds']),SubmissionBudget(m['submission_cap'],m['mechanics_seconds'])]
                for j in range(m['phase_limit']):
                    if a.data['over'] or b.data['over']:break
                    if row['fork']['status']=='no qualifying root' and a.data['turn']>=c['branch_turn'] and all(r and 'active' in r for r in a.data['requests']):
                        do_forks(a,b,workers,bds,c,row['fork'],m['submission_cap'],m['mechanics_seconds'],m['phase_limit'])
                    z={};row['phases'].append(z);phase(a,b,bds,c['policy_salt'],z,preview=c['preview'] if j==0 else None)
                outcome_pair(a,b,row);row.update(status='complete',calls=[x.used for x in bds])
            except Exception as e:
                row.update(status='failed',error=repr(e),traceback=traceback.format_exc(limit=4))
            row['wall_s']=time.perf_counter()-t0
            print(c['id'],row['status'],row['fork']['status'],len(row['phases']),f"{row['wall_s']:.2f}s",file=sys.stderr,flush=True)
        report={'manifest_sha256':hashlib.sha256(Path(manifest).read_bytes()).hexdigest(),'rows':rows,'wall_s':time.perf_counter()-start,'stats':[w.invoke('stats') for w in workers]}
        # Keep a sealed first-attempt file; refuse overwrite.
        with open(out,'xb') as f:
            with gzip.GzipFile(fileobj=f,mode='wb',mtime=0) as zz:zz.write((json.dumps(report,ensure_ascii=False,separators=(',',':'))+'\n').encode())
    finally:
        for w in workers:w.close()

if __name__=='__main__':main(*sys.argv[1:])
